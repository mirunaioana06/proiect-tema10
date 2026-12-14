import { ACTIONS, STATUSES, checkTransition } from '../../src/domain/workflow.js';

const applicant = { id: 1, role: 'APPLICANT' };
const otherApplicant = { id: 2, role: 'APPLICANT' };
const reviewer = { id: 10, role: 'REVIEWER' };
const otherReviewer = { id: 11, role: 'REVIEWER' };
const admin = { id: 20, role: 'ADMIN' };

const request = (status, currentStage = null) => ({ applicantId: 1, status, currentStage });
const assignedTo = (reviewerId) => ({ reviewerId });
const REASON = 'Documentele sunt complete și corecte.';

describe('tranziții valide (tabelul T1–T10)', () => {
  test.each([
    ['SUBMIT', applicant, request('CIORNA'), null, {}, 'DEPUSA', 'DOCUMENTE', 'CERERE_DEPUSA'],
    ['ASSIGN', admin, request('DEPUSA', 'DOCUMENTE'), null, { stage: 'DOCUMENTE' },
      'IN_EVALUARE', 'DOCUMENTE', 'EVALUATOR_REPARTIZAT'],
    ['REQUEST_CLARIFICATION', reviewer, request('IN_EVALUARE', 'DOCUMENTE'), assignedTo(10),
      { stage: 'DOCUMENTE', question: 'Lipsește pagina 2.' },
      'CLARIFICARI_SOLICITATE', 'DOCUMENTE', 'CLARIFICARE_SOLICITATA'],
    ['ANSWER_CLARIFICATION', applicant, request('CLARIFICARI_SOLICITATE', 'DOCUMENTE'), assignedTo(10),
      { answer: 'Am atașat pagina 2.' }, 'IN_EVALUARE', 'DOCUMENTE', 'CLARIFICARE_RASPUNSA'],
    ['DECIDE', reviewer, request('IN_EVALUARE', 'DOCUMENTE'), assignedTo(10),
      { stage: 'DOCUMENTE', outcome: 'APROBAT', reason: REASON }, 'DEPUSA', 'DECIZIE_FINALA', 'ETAPA_APROBATA'],
    ['DECIDE', reviewer, request('IN_EVALUARE', 'DECIZIE_FINALA'), assignedTo(10),
      { stage: 'DECIZIE_FINALA', outcome: 'APROBAT', reason: REASON }, 'APROBATA', 'DECIZIE_FINALA', 'CERERE_APROBATA'],
    ['DECIDE', reviewer, request('IN_EVALUARE', 'DOCUMENTE'), assignedTo(10),
      { stage: 'DOCUMENTE', outcome: 'RESPINS', reason: REASON }, 'RESPINSA', 'DOCUMENTE', 'CERERE_RESPINSA'],
    ['DECIDE', reviewer, request('IN_EVALUARE', 'DECIZIE_FINALA'), assignedTo(10),
      { stage: 'DECIZIE_FINALA', outcome: 'RESPINS', reason: REASON }, 'RESPINSA', 'DECIZIE_FINALA', 'CERERE_RESPINSA'],
    ['EDIT', applicant, request('CIORNA'), null, {}, 'CIORNA', null, 'CERERE_EDITATA'],
    ['EDIT', applicant, request('CLARIFICARI_SOLICITATE', 'DECIZIE_FINALA'), null, {},
      'CLARIFICARI_SOLICITATE', 'DECIZIE_FINALA', 'CERERE_EDITATA'],
    ['ADD_ATTACHMENT', applicant, request('CIORNA'), null, {}, 'CIORNA', null, 'ATASAMENT_ADAUGAT'],
  ])('%s de %s.role', (action, actor, req, assignment, input, status, stage, auditAction) => {
    expect(checkTransition(action, { actor, request: req, assignment, input }))
      .toEqual({ ok: true, status, stage, auditAction });
  });
});

describe('condiții de rol și de legătură cu cererea', () => {
  test.each([
    ['administratorul nu poate decide', 'DECIDE', admin, 'ROLE_FORBIDDEN'],
    ['administratorul nu poate cere clarificări', 'REQUEST_CLARIFICATION', admin, 'ROLE_FORBIDDEN'],
    ['solicitantul nu poate decide', 'DECIDE', applicant, 'ROLE_FORBIDDEN'],
    ['evaluatorul nu poate repartiza', 'ASSIGN', reviewer, 'ROLE_FORBIDDEN'],
    ['evaluatorul nerepartizat nu poate decide', 'DECIDE', otherReviewer, 'NOT_ASSIGNED'],
  ])('%s', (_name, action, actor, code) => {
    const result = checkTransition(action, {
      actor,
      request: request('IN_EVALUARE', 'DOCUMENTE'),
      assignment: assignedTo(10),
      input: { stage: 'DOCUMENTE', outcome: 'APROBAT', reason: REASON },
    });
    expect(result).toMatchObject({ ok: false, httpStatus: 403, code });
  });

  test('fără repartizare pe etapa curentă nimeni nu poate decide', () => {
    const result = checkTransition('DECIDE', {
      actor: reviewer, request: request('IN_EVALUARE', 'DOCUMENTE'), assignment: null,
      input: { stage: 'DOCUMENTE', outcome: 'APROBAT', reason: REASON },
    });
    expect(result.code).toBe('NOT_ASSIGNED');
  });

  test('alt solicitant nu poate edita, depune sau răspunde', () => {
    for (const action of ['EDIT', 'SUBMIT', 'ADD_ATTACHMENT']) {
      expect(checkTransition(action, { actor: otherApplicant, request: request('CIORNA') }).code)
        .toBe('NOT_OWNER');
    }
  });
});

describe('tranziții invalide', () => {
  // Pentru fiecare acțiune, încercăm toate stările din care NU este permisă.
  const allowedFrom = {
    EDIT: ['CIORNA', 'CLARIFICARI_SOLICITATE'],
    ADD_ATTACHMENT: ['CIORNA', 'CLARIFICARI_SOLICITATE'],
    SUBMIT: ['CIORNA'],
    ASSIGN: ['DEPUSA'],
    REQUEST_CLARIFICATION: ['IN_EVALUARE'],
    ANSWER_CLARIFICATION: ['CLARIFICARI_SOLICITATE'],
    DECIDE: ['IN_EVALUARE'],
  };
  const actorFor = { APPLICANT: applicant, REVIEWER: reviewer, ADMIN: admin };
  const roleFor = {
    EDIT: 'APPLICANT', ADD_ATTACHMENT: 'APPLICANT', SUBMIT: 'APPLICANT', ANSWER_CLARIFICATION: 'APPLICANT',
    ASSIGN: 'ADMIN', REQUEST_CLARIFICATION: 'REVIEWER', DECIDE: 'REVIEWER',
  };
  const cases = ACTIONS.flatMap((action) => STATUSES
    .filter((status) => !allowedFrom[action].includes(status))
    .map((status) => [action, status]));

  test.each(cases)('%s din %s este refuzată cu 409', (action, status) => {
    const result = checkTransition(action, {
      actor: actorFor[roleFor[action]],
      request: request(status, 'DOCUMENTE'),
      assignment: assignedTo(10),
      input: { stage: 'DOCUMENTE', outcome: 'APROBAT', reason: REASON, question: 'Întrebare?', answer: 'Răspuns.' },
    });
    expect(result.ok).toBe(false);
    expect(result.httpStatus).toBe(409);
    expect(['INVALID_STATE', 'FINAL_STATE']).toContain(result.code);
  });

  test('stările finale blochează orice operație, inclusiv pentru evaluatorul desemnat', () => {
    for (const status of ['APROBATA', 'RESPINSA']) {
      const result = checkTransition('DECIDE', {
        actor: reviewer, request: request(status, 'DECIZIE_FINALA'), assignment: assignedTo(10),
        input: { stage: 'DECIZIE_FINALA', outcome: 'RESPINS', reason: REASON },
      });
      expect(result.code).toBe('FINAL_STATE');
    }
  });

  test('acțiune necunoscută', () => {
    expect(checkTransition('DELETE', { actor: admin, request: request('CIORNA') }).httpStatus).toBe(400);
  });
});

describe('cereri repetate (retrimitere)', () => {
  test('aprobarea etapei 1 retrimisă după trecerea la etapa 2 este conflict', () => {
    // Același evaluator e repartizat și pe etapa 2, dar trimite din nou stage=DOCUMENTE.
    const result = checkTransition('DECIDE', {
      actor: reviewer, request: request('IN_EVALUARE', 'DECIZIE_FINALA'), assignment: assignedTo(10),
      input: { stage: 'DOCUMENTE', outcome: 'APROBAT', reason: REASON },
    });
    expect(result).toMatchObject({ httpStatus: 409, code: 'STAGE_MISMATCH' });
  });

  test('a doua depunere este conflict', () => {
    expect(checkTransition('SUBMIT', { actor: applicant, request: request('DEPUSA', 'DOCUMENTE') }).code)
      .toBe('INVALID_STATE');
  });

  test('repartizarea cu altă etapă decât cea curentă este conflict', () => {
    const result = checkTransition('ASSIGN', {
      actor: admin, request: request('DEPUSA', 'DECIZIE_FINALA'), input: { stage: 'DOCUMENTE' },
    });
    expect(result.code).toBe('STAGE_MISMATCH');
  });
});

describe('date de intrare', () => {
  const ctx = (input) => ({
    actor: reviewer, request: request('IN_EVALUARE', 'DOCUMENTE'), assignment: assignedTo(10),
    input: { stage: 'DOCUMENTE', ...input },
  });

  test.each([
    [{ outcome: 'APROBAT' }, 'REASON_REQUIRED'],
    [{ outcome: 'APROBAT', reason: '   scurt   ' }, 'REASON_REQUIRED'],
    [{ outcome: 'POATE', reason: REASON }, 'INVALID_OUTCOME'],
  ])('decizie %o → %s', (input, code) => {
    expect(checkTransition('DECIDE', ctx(input))).toMatchObject({ httpStatus: 422, code });
  });

  test('clarificare fără întrebare', () => {
    expect(checkTransition('REQUEST_CLARIFICATION', ctx({ question: '' })).code).toBe('QUESTION_REQUIRED');
  });

  test('răspuns gol', () => {
    const result = checkTransition('ANSWER_CLARIFICATION', {
      actor: applicant, request: request('CLARIFICARI_SOLICITATE', 'DOCUMENTE'), input: { answer: ' ' },
    });
    expect(result.code).toBe('ANSWER_REQUIRED');
  });
});
