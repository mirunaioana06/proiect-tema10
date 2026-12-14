// Date sintetice comune pentru testele de integrare. Fiecare fișier de test are baza lui în memorie.
import request from 'supertest';
import { createApp } from '../src/app.js';
import { initDb, User } from '../src/models/index.js';
import { hashPassword } from '../src/security/passwords.js';

export const PASSWORD = 'Parola-Test-123';
export const PDF = Buffer.from('%PDF-1.4\n% document sintetic de test\n%%EOF\n');
export const REASON = 'Documentele sunt complete și corecte.';

const PEOPLE = {
  applicantA: ['solicitant.a', 'APPLICANT'],
  applicantB: ['solicitant.b', 'APPLICANT'],
  reviewer1: ['evaluator.1', 'REVIEWER'],
  reviewer2: ['evaluator.2', 'REVIEWER'],
  reviewer3: ['evaluator.3', 'REVIEWER'], // nu va fi repartizat nicăieri
  admin: ['admin', 'ADMIN'],
};

/** Bază nouă, șase utilizatori și câte un „browser” autentificat (agent supertest) pentru fiecare. */
export async function setupWorld() {
  await initDb({ reset: true });
  const passwordHash = await hashPassword(PASSWORD);
  const app = createApp();
  const users = {};
  const agents = {};
  for (const [key, [name, role]] of Object.entries(PEOPLE)) {
    const email = `${name}@exemplu.test`;
    users[key] = await User.create({ email, displayName: name, role, passwordHash });
    agents[key] = request.agent(app);
    await agents[key].post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  }
  return { app, users, agents, anonymous: request(app) };
}

export async function createDraft(world, who = 'applicantA', fields = {}) {
  const res = await world.agents[who].post('/api/requests').send({
    title: 'Adeverință de student pentru bursă',
    purpose: 'BURSA',
    details: 'Am nevoie de adeverință pentru dosarul de bursă.',
    ...fields,
  }).expect(201);
  return res.body.id;
}

// Fără async: întoarcem cererea supertest, ca testul să poată scrie .expect(...).
export function attachPdf(world, id, who = 'applicantA', name = 'carnet.pdf') {
  return world.agents[who].post(`/api/requests/${id}/attachments`).attach('file', PDF, {
    filename: name, contentType: 'application/pdf',
  });
}

export async function submitted(world, who = 'applicantA') {
  const id = await createDraft(world, who);
  await attachPdf(world, id, who).expect(201);
  await world.agents[who].post(`/api/requests/${id}/submission`).expect(200);
  return id;
}

export function assign(world, id, stage, reviewerKey) {
  return world.agents.admin.post(`/api/requests/${id}/assignments`)
    .send({ stage, reviewerId: world.users[reviewerKey].id });
}

export function decideAs(world, reviewerKey, id, stage, outcome = 'APROBAT', reason = REASON) {
  return world.agents[reviewerKey].post(`/api/requests/${id}/decisions`).send({ stage, outcome, reason });
}

/** Cerere în evaluare la etapa 1, cu reviewer1 desemnat. */
export async function inReview(world, who = 'applicantA') {
  const id = await submitted(world, who);
  await assign(world, id, 'DOCUMENTE', 'reviewer1').expect(201);
  return id;
}

/** Cerere în evaluare la etapa finală: reviewer1 a aprobat etapa 1, reviewer2 e desemnat pe etapa 2. */
export async function atFinalStage(world, who = 'applicantA') {
  const id = await inReview(world, who);
  await decideAs(world, 'reviewer1', id, 'DOCUMENTE').expect(201);
  await assign(world, id, 'DECIZIE_FINALA', 'reviewer2').expect(201);
  return id;
}
