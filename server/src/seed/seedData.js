// Date sintetice reproductibile: aceeași sămânță → aceleași cereri, stări și istorice.
// Seed-ul folosește serviciile aplicației, deci trece prin aceleași reguli și scrie același audit.
import { Clarification, User } from '../models/index.js';
import { hashPassword } from '../security/passwords.js';
import * as wf from '../services/workflowService.js';

export const DEMO_ACCOUNTS = [
  { key: 'solicitant1', email: 'solicitant1@exemplu.test', displayName: 'Solicitant Unu', role: 'APPLICANT' },
  { key: 'solicitant2', email: 'solicitant2@exemplu.test', displayName: 'Solicitant Doi', role: 'APPLICANT' },
  { key: 'evaluator1', email: 'evaluator1@exemplu.test', displayName: 'Evaluator Unu', role: 'REVIEWER' },
  { key: 'evaluator2', email: 'evaluator2@exemplu.test', displayName: 'Evaluator Doi', role: 'REVIEWER' },
  { key: 'admin', email: 'admin@exemplu.test', displayName: 'Administrator', role: 'ADMIN' },
];

// Parolă comună doar pentru demonstrația locală; se poate schimba cu SEED_PASSWORD.
export const DEFAULT_DEMO_PASSWORD = 'Demo-Local-2026!';

const PDF = Buffer.from('%PDF-1.4\n% document sintetic generat de seed\n%%EOF\n');
const PURPOSES = { BURSA: 'bursă', ANGAJARE: 'angajare', TRANSPORT: 'abonament transport', ALTUL: 'alte scopuri' };
const HOUR = 60 * 60 * 1000;

// Generator pseudo-aleator cu sămânță (mulberry32): rezultatul nu depinde de ziua rulării.
function createRandom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ținta fiecărei cereri: până unde avansează în flux.
const TARGETS = ['CIORNA', 'DEPUSA_1', 'IN_EVALUARE_1', 'CLARIFICARI_1', 'DEPUSA_2',
  'IN_EVALUARE_2', 'CLARIFICARI_2', 'APROBATA', 'APROBATA', 'RESPINSA_1', 'RESPINSA_2'];

const SHOWCASE = [
  { title: '[DEMO] Ciornă nedepusă', target: 'CIORNA' },
  { title: '[DEMO] Cerere depusă, fără evaluator', target: 'DEPUSA_1' },
  { title: '[DEMO] Cerere repartizată, în evaluare', target: 'IN_EVALUARE_1' },
  { title: '[DEMO] Cerere cu clarificări solicitate', target: 'CLARIFICARI_1' },
  { title: '[DEMO] Etapa finală, așteaptă repartizare', target: 'DEPUSA_2' },
  { title: '[DEMO] Cerere aprobată, cu clarificare', target: 'APROBATA', clarify: 1 },
  { title: '[DEMO] Cerere respinsă la decizia finală', target: 'RESPINSA_2' },
];

const ORDER = ['CIORNA', 'DEPUSA_1', 'IN_EVALUARE_1', 'DEPUSA_2', 'IN_EVALUARE_2', 'FINAL'];
const reaches = (target, step) => {
  const normalized = { CLARIFICARI_1: 'IN_EVALUARE_1', RESPINSA_1: 'IN_EVALUARE_1', CLARIFICARI_2: 'IN_EVALUARE_2', RESPINSA_2: 'FINAL', APROBATA: 'FINAL' }[target] || target;
  return ORDER.indexOf(normalized) >= ORDER.indexOf(step);
};

async function createUsers(password) {
  const passwordHash = await hashPassword(password);
  const users = {};
  for (const account of DEMO_ACCOUNTS) {
    const { key, ...fields } = account;
    const user = await User.create({ ...fields, passwordHash });
    users[key] = { id: user.id, role: user.role };
  }
  return users;
}

/** Duce o cerere de la creare până la starea țintă, cu un ceas care avansează la fiecare pas. */
async function buildRequest(users, spec, random, startTime) {
  let time = startTime;
  const tick = () => { time += (1 + Math.floor(random() * 24)) * HOUR; return { now: new Date(time) }; };
  const pick = (list) => list[Math.floor(random() * list.length)];
  const applicant = users[spec.applicant];
  const [first, second] = random() < 0.5 ? ['evaluator1', 'evaluator2'] : ['evaluator2', 'evaluator1'];

  const request = await wf.createRequest(applicant, {
    title: spec.title,
    purpose: spec.purpose,
    details: `Solicit eliberarea unei adeverințe de student pentru ${PURPOSES[spec.purpose]}. Date sintetice.`,
  }, { now: new Date(time) });
  const id = request.id;
  if (!reaches(spec.target, 'DEPUSA_1')) return;

  await wf.addAttachment(applicant, id, { originalName: 'carnet-sintetic.pdf', mimeType: 'application/pdf', buffer: PDF }, tick());
  await wf.submitRequest(applicant, id, tick());
  if (!reaches(spec.target, 'IN_EVALUARE_1')) return;

  async function stage(stageName, reviewerKey, stopAtClarification, clarify) {
    await wf.assignReviewer(users.admin, id, { stage: stageName, reviewerId: users[reviewerKey].id }, tick());
    if (clarify || stopAtClarification) {
      await wf.requestClarification(users[reviewerKey], id, {
        stage: stageName, question: 'Vă rugăm să atașați carnetul vizat pe anul curent.',
      }, tick());
      if (stopAtClarification) return false;
      const open = await Clarification.findOne({ where: { requestId: id, answer: null } });
      await wf.answerClarification(applicant, id, open.id, { answer: 'Am verificat și confirm datele.' }, tick());
    }
    return true;
  }

  if (!(await stage('DOCUMENTE', first, spec.target === 'CLARIFICARI_1', spec.clarify === 1))) return;
  if (spec.target === 'IN_EVALUARE_1') return;
  if (spec.target === 'RESPINSA_1') {
    await wf.decide(users[first], id, { stage: 'DOCUMENTE', outcome: 'RESPINS', reason: 'Lipsește dovada înmatriculării în anul curent.' }, tick());
    return;
  }
  await wf.decide(users[first], id, { stage: 'DOCUMENTE', outcome: 'APROBAT', reason: 'Documentele sunt complete și valide.' }, tick());
  if (!reaches(spec.target, 'IN_EVALUARE_2')) return;

  if (!(await stage('DECIZIE_FINALA', second, spec.target === 'CLARIFICARI_2', spec.clarify === 2))) return;
  if (spec.target === 'IN_EVALUARE_2') return;
  const reject = spec.target === 'RESPINSA_2';
  await wf.decide(users[second], id, {
    stage: 'DECIZIE_FINALA',
    outcome: reject ? 'RESPINS' : 'APROBAT',
    reason: reject ? 'Scopul declarat nu justifică emiterea adeverinței.' : pick(['Se aprobă eliberarea adeverinței.', 'Cerere conformă, se aprobă.']),
  }, tick());
}

/**
 * Populează o bază goală. count = numărul total de cereri (inclusiv cele [DEMO]).
 * @returns {{ users, requests: number }}
 */
export async function runSeed({ count = 240, password = DEFAULT_DEMO_PASSWORD, seed = 2026 } = {}) {
  const random = createRandom(seed);
  const users = await createUsers(password);
  const start = Date.UTC(2026, 8, 1, 8); // 1 septembrie 2026
  const purposes = Object.keys(PURPOSES);

  for (let i = 0; i < count; i += 1) {
    const showcase = SHOWCASE[i];
    const spec = showcase
      ? { ...showcase, applicant: 'solicitant1', purpose: 'BURSA' }
      : {
        title: `Adeverință pentru ${PURPOSES[purposes[i % 4]]} – cererea ${i + 1}`,
        target: TARGETS[Math.floor(random() * TARGETS.length)],
        applicant: random() < 0.5 ? 'solicitant1' : 'solicitant2',
        purpose: purposes[i % 4],
        clarify: random() < 0.25 ? 1 + Math.floor(random() * 2) : 0,
      };
    await buildRequest(users, spec, random, start + i * 8 * HOUR);
  }
  return { users, requests: count };
}
