// Seed-ul: volum, roluri, stări, istorice coerente și reproductibilitate.
import { sequelize } from '../../src/db.js';
import { AuditEvent, Decision, initDb, Request, User } from '../../src/models/index.js';
import { runSeed } from '../../src/seed/seedData.js';

async function seedSummary() {
  const requests = await Request.findAll({ order: [['id', 'ASC']], raw: true });
  return requests.map((r) => [r.title, r.status, r.currentStage, r.applicantId]);
}

let first;
beforeAll(async () => {
  await initDb({ reset: true });
  await runSeed({ count: 240 });
  first = await seedSummary();
}, 60000);
afterAll(() => sequelize.close());

test('≥200 cereri, cele trei roluri, ≥4 stări', async () => {
  expect(first.length).toBeGreaterThanOrEqual(200);
  const roles = (await User.findAll({ raw: true })).map((u) => u.role).sort();
  expect(roles).toEqual(['ADMIN', 'APPLICANT', 'APPLICANT', 'REVIEWER', 'REVIEWER']);
  expect(new Set(first.map((r) => r[1])).size).toBeGreaterThanOrEqual(4);
});

test('exemplele [DEMO] sunt în starea anunțată', async () => {
  const demo = Object.fromEntries(first.filter((r) => r[0].startsWith('[DEMO]')).map((r) => [r[0], r[1]]));
  expect(demo).toEqual({
    '[DEMO] Ciornă nedepusă': 'CIORNA',
    '[DEMO] Cerere depusă, fără evaluator': 'DEPUSA',
    '[DEMO] Cerere repartizată, în evaluare': 'IN_EVALUARE',
    '[DEMO] Cerere cu clarificări solicitate': 'CLARIFICARI_SOLICITATE',
    '[DEMO] Etapa finală, așteaptă repartizare': 'DEPUSA',
    '[DEMO] Cerere aprobată, cu clarificare': 'APROBATA',
    '[DEMO] Cerere respinsă la decizia finală': 'RESPINSA',
  });
});

test('istoricul fiecărei cereri este coerent cu starea ei curentă', async () => {
  const requests = await Request.findAll();
  for (const request of requests) {
    const events = await AuditEvent.findAll({ where: { entityId: request.id, outcome: 'SUCCES' }, order: [['id', 'ASC']] });
    expect(events[0].action).toBe('CERERE_CREATA');
    for (let i = 1; i < events.length; i += 1) expect(events[i].fromStatus).toBe(events[i - 1].toStatus);
    expect(events.at(-1).toStatus).toBe(request.status);
    const decisions = await Decision.count({ where: { requestId: request.id } });
    if (request.status === 'APROBATA') expect(decisions).toBe(2);
    if (request.status === 'CIORNA') expect(decisions).toBe(0);
  }
});

test('aceeași sămânță produce aceleași date', async () => {
  await initDb({ reset: true });
  await runSeed({ count: 240 });
  expect(await seedSummary()).toEqual(first);
}, 60000);
