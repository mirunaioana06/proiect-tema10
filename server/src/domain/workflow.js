// Regulile fluxului de aprobare, într-un singur loc.
// Funcție pură: primește datele, întoarce verdictul. Nu citește și nu scrie în baza de date.

export const ROLES = ['APPLICANT', 'REVIEWER', 'ADMIN'];

export const STATUSES = [
  'CIORNA',
  'DEPUSA',
  'IN_EVALUARE',
  'CLARIFICARI_SOLICITATE',
  'APROBATA',
  'RESPINSA',
];

// Etapa este separată de stare: spune CINE trebuie să decidă, starea spune CE se întâmplă.
export const STAGES = ['DOCUMENTE', 'DECIZIE_FINALA'];

export const PURPOSES = ['BURSA', 'ANGAJARE', 'TRANSPORT', 'ALTUL'];
export const OUTCOMES = ['APROBAT', 'RESPINS'];

export const FINAL_STATUSES = ['APROBATA', 'RESPINSA'];
export const EDITABLE_STATUSES = ['CIORNA', 'CLARIFICARI_SOLICITATE'];

export const MIN_REASON_LENGTH = 10;
export const MIN_TEXT_LENGTH = 5;

// role: cine are voie; who: ce legătură trebuie să aibă cu cererea; from: stările de pornire;
// checkStage: clientul trebuie să trimită etapa pe care crede că o modifică (protecție la retrimitere).
const RULES = {
  EDIT: { role: 'APPLICANT', who: 'owner', from: EDITABLE_STATUSES },
  ADD_ATTACHMENT: { role: 'APPLICANT', who: 'owner', from: EDITABLE_STATUSES },
  SUBMIT: { role: 'APPLICANT', who: 'owner', from: ['CIORNA'] },
  ASSIGN: { role: 'ADMIN', who: 'anyone', from: ['DEPUSA'], checkStage: true },
  REQUEST_CLARIFICATION: {
    role: 'REVIEWER', who: 'assignedReviewer', from: ['IN_EVALUARE'], checkStage: true,
  },
  ANSWER_CLARIFICATION: { role: 'APPLICANT', who: 'owner', from: ['CLARIFICARI_SOLICITATE'] },
  DECIDE: { role: 'REVIEWER', who: 'assignedReviewer', from: ['IN_EVALUARE'], checkStage: true },
};

export const ACTIONS = Object.keys(RULES);

function refuse(httpStatus, code, message) {
  return { ok: false, httpStatus, code, message };
}

function isRelated(who, actor, request, assignment) {
  if (who === 'owner') return request.applicantId === actor.id;
  if (who === 'assignedReviewer') return Boolean(assignment) && assignment.reviewerId === actor.id;
  return true;
}

function textTooShort(value, min) {
  return typeof value !== 'string' || value.trim().length < min;
}

function checkInput(action, input) {
  if (action === 'DECIDE') {
    if (!OUTCOMES.includes(input.outcome)) {
      return refuse(422, 'INVALID_OUTCOME', 'Decizia trebuie să fie APROBAT sau RESPINS.');
    }
    if (textTooShort(input.reason, MIN_REASON_LENGTH)) {
      return refuse(422, 'REASON_REQUIRED', `Motivarea trebuie să aibă cel puțin ${MIN_REASON_LENGTH} caractere.`);
    }
  }
  if (action === 'REQUEST_CLARIFICATION' && textTooShort(input.question, MIN_TEXT_LENGTH)) {
    return refuse(422, 'QUESTION_REQUIRED', 'Întrebarea este obligatorie.');
  }
  if (action === 'ANSWER_CLARIFICATION' && textTooShort(input.answer, MIN_TEXT_LENGTH)) {
    return refuse(422, 'ANSWER_REQUIRED', 'Răspunsul este obligatoriu.');
  }
  return null;
}

// Calculează starea și etapa următoare. Serverul o decide; clientul nu trimite niciodată starea.
function nextState(action, request, input) {
  const stage = request.currentStage;
  switch (action) {
    case 'SUBMIT':
      return { status: 'DEPUSA', stage: 'DOCUMENTE', auditAction: 'CERERE_DEPUSA' };
    case 'ASSIGN':
      return { status: 'IN_EVALUARE', stage, auditAction: 'EVALUATOR_REPARTIZAT' };
    case 'REQUEST_CLARIFICATION':
      return { status: 'CLARIFICARI_SOLICITATE', stage, auditAction: 'CLARIFICARE_SOLICITATA' };
    case 'ANSWER_CLARIFICATION':
      return { status: 'IN_EVALUARE', stage, auditAction: 'CLARIFICARE_RASPUNSA' };
    case 'DECIDE':
      if (input.outcome === 'RESPINS') {
        return { status: 'RESPINSA', stage, auditAction: 'CERERE_RESPINSA' };
      }
      if (stage === 'DOCUMENTE') {
        // Etapa finală cere o repartizare nouă: vechiul evaluator nu primește drept de decizie.
        return { status: 'DEPUSA', stage: 'DECIZIE_FINALA', auditAction: 'ETAPA_APROBATA' };
      }
      return { status: 'APROBATA', stage, auditAction: 'CERERE_APROBATA' };
    case 'ADD_ATTACHMENT':
      return { status: request.status, stage, auditAction: 'ATASAMENT_ADAUGAT' };
    default: // EDIT
      return { status: request.status, stage, auditAction: 'CERERE_EDITATA' };
  }
}

/**
 * @param {string} action una dintre ACTIONS
 * @param {{ actor: {id, role}, request: {applicantId, status, currentStage},
 *           assignment?: {reviewerId} | null, input?: object }} ctx
 *        assignment = repartizarea pentru ETAPA CURENTĂ (sau null)
 * @returns {{ok: true, status, stage, auditAction} | {ok: false, httpStatus, code, message}}
 */
export function checkTransition(action, { actor, request, assignment = null, input = {} }) {
  const rule = RULES[action];
  if (!rule) return refuse(400, 'UNKNOWN_ACTION', 'Acțiune necunoscută.');

  if (actor.role !== rule.role) {
    return refuse(403, 'ROLE_FORBIDDEN', 'Rolul dumneavoastră nu permite această operație.');
  }
  if (FINAL_STATUSES.includes(request.status)) {
    return refuse(409, 'FINAL_STATE', 'Cererea are o decizie finală și nu mai poate fi modificată.');
  }
  // Înaintea verificării repartizării: o retrimitere pentru o etapă deja încheiată este un conflict.
  if (rule.checkStage && input.stage !== request.currentStage) {
    return refuse(409, 'STAGE_MISMATCH', 'Etapa indicată nu mai este etapa curentă a cererii.');
  }
  if (!isRelated(rule.who, actor, request, assignment)) {
    const message = rule.who === 'owner'
      ? 'Cererea nu vă aparține.'
      : 'Nu sunteți evaluatorul desemnat pentru etapa curentă.';
    return refuse(403, rule.who === 'owner' ? 'NOT_OWNER' : 'NOT_ASSIGNED', message);
  }
  if (!rule.from.includes(request.status)) {
    return refuse(409, 'INVALID_STATE', `Operația nu este permisă în starea ${request.status}.`);
  }
  const inputError = checkInput(action, input);
  if (inputError) return inputError;

  return { ok: true, ...nextState(action, request, input) };
}
