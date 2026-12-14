// Pachetul SEC: scenariile IDOR S1–S10 din docs/packages/SEC.md și regresii de autorizare.
// După fiecare refuz verificăm și că datele din baza de date au rămas neschimbate.
import { sequelize } from '../../src/db.js';
import { Assignment, Decision, Request } from '../../src/models/index.js';
import {
  PDF, assign, atFinalStage, attachPdf, createDraft, decideAs, inReview, setupWorld, submitted,
} from '../../test-support/world.js';

let world;
let requestA; // cererea solicitantului A, în evaluare la etapa 1 (reviewer1)
let requestB; // cererea solicitantului B, ciornă cu atașament
let attachmentB;

beforeAll(async () => {
  world = await setupWorld();
  requestA = await inReview(world, 'applicantA');
  requestB = await createDraft(world, 'applicantB', { title: 'Cererea secretă a lui B' });
  const res = await attachPdf(world, requestB, 'applicantB', 'documentul-lui-B.pdf').expect(201);
  attachmentB = res.body.attachments[0].id;
});
afterAll(() => sequelize.close());

const rowOf = async (id) => (await Request.findByPk(id)).get({ plain: true });

describe('fără autentificare', () => {
  test.each([
    ['get', '/api/requests'],
    ['get', '/api/requests/1'],
    ['post', '/api/requests'],
    ['post', '/api/requests/1/decisions'],
    ['get', '/api/reports/status-counts'],
    ['get', '/api/users?role=REVIEWER'],
    ['get', '/api/auth/me'],
  ])('%s %s → 401', async (method, url) => {
    const res = await world.anonymous[method](url).send({});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('acces între solicitanți (IDOR)', () => {
  test('S1: A nu poate citi cererea lui B (404, nu 403)', async () => {
    const res = await world.agents.applicantA.get(`/api/requests/${requestB}`).expect(404);
    expect(JSON.stringify(res.body)).not.toMatch(/secretă/);
  });

  test('S2: A nu poate descărca atașamentul lui B', async () => {
    const res = await world.agents.applicantA.get(`/api/requests/${requestB}/attachments/${attachmentB}`).expect(404);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.text).not.toContain('%PDF');
  });

  test('S3: A nu poate lua atașamentul lui B prin propria cerere', async () => {
    await world.agents.applicantA.get(`/api/requests/${requestA}/attachments/${attachmentB}`).expect(404);
  });

  test('S4: A nu poate edita, atașa sau depune cererea lui B; datele lui B rămân intacte', async () => {
    const before = await rowOf(requestB);
    const a = world.agents.applicantA;
    await a.put(`/api/requests/${requestB}`).send({ title: 'Modificat de A!!', purpose: 'ALTUL' }).expect(404);
    await a.post(`/api/requests/${requestB}/attachments`).attach('file', PDF, { filename: 'x.pdf', contentType: 'application/pdf' }).expect(404);
    await a.post(`/api/requests/${requestB}/submission`).expect(404);
    expect(await rowOf(requestB)).toEqual(before);
  });

  test('S5: lista și totalul lui A conțin doar cererile lui A', async () => {
    const res = await world.agents.applicantA.get('/api/requests?limit=100').expect(200);
    expect(res.body.items.every((r) => r.applicant.id === world.users.applicantA.id)).toBe(true);
    expect(res.body.total).toBe(await Request.count({ where: { applicantId: world.users.applicantA.id } }));
    expect(res.body.items.map((r) => r.id)).not.toContain(requestB);
  });

  test('B poate descărca propriul atașament, cu antete sigure', async () => {
    const res = await world.agents.applicantB.get(`/api/requests/${requestB}/attachments/${attachmentB}`).expect(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="?documentul-lui-B\.pdf"?$/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('evaluatori', () => {
  test('S6: evaluatorul nerepartizat nu vede și nu poate decide (404), starea rămâne', async () => {
    const before = await rowOf(requestA);
    await world.agents.reviewer3.get(`/api/requests/${requestA}`).expect(404);
    await decideAs(world, 'reviewer3', requestA, 'DOCUMENTE').expect(404);
    await world.agents.reviewer3.post(`/api/requests/${requestA}/clarifications`)
      .send({ stage: 'DOCUMENTE', question: 'Întrebare neautorizată' }).expect(404);
    expect(await rowOf(requestA)).toEqual(before);
    expect(await Decision.count({ where: { requestId: requestA } })).toBe(0);
  });

  test('S7: evaluatorul etapei 2 nu poate decide etapa 1', async () => {
    const id = await atFinalStage(world);
    // reviewer2 e desemnat doar pe etapa finală; trimite stage=DOCUMENTE → etapă depășită.
    await decideAs(world, 'reviewer2', id, 'DOCUMENTE').expect(409);
    // reviewer1 (vechea repartizare) nu are drept pe etapa finală.
    const res = await decideAs(world, 'reviewer1', id, 'DECIZIE_FINALA').expect(403);
    expect(res.body.error.code).toBe('NOT_ASSIGNED');
    expect(await rowOf(id)).toMatchObject({ status: 'IN_EVALUARE', currentStage: 'DECIZIE_FINALA' });
    expect(await Decision.count({ where: { requestId: id } })).toBe(1);
  });

  test('evaluatorul vede în listă doar cererile la care e repartizat, iar totalul respectă asta', async () => {
    const res = await world.agents.reviewer1.get('/api/requests?limit=100').expect(200);
    const assigned = await Assignment.findAll({ where: { reviewerId: world.users.reviewer1.id } });
    const expected = new Set(assigned.map((a) => a.requestId));
    expect(res.body.total).toBe(expected.size);
    expect(res.body.items.every((r) => expected.has(r.id))).toBe(true);
    const empty = await world.agents.reviewer3.get('/api/requests').expect(200);
    expect(empty.body).toMatchObject({ items: [], total: 0 });
  });

  test('evaluatorul nu poate crea, edita sau repartiza', async () => {
    const r = world.agents.reviewer1;
    await r.post('/api/requests').send({ title: 'Cerere de evaluator', purpose: 'BURSA' }).expect(403);
    await r.put(`/api/requests/${requestA}`).send({ title: 'Schimbat de evaluator', purpose: 'BURSA' }).expect(403);
    await r.post(`/api/requests/${requestA}/assignments`).send({ stage: 'DOCUMENTE', reviewerId: world.users.reviewer1.id }).expect(403);
  });
});

describe('administratorul', () => {
  test('S8: administratorul nu poate decide și nici cere clarificări', async () => {
    const before = await rowOf(requestA);
    await decideAs(world, 'admin', requestA, 'DOCUMENTE').expect(403);
    await world.agents.admin.post(`/api/requests/${requestA}/clarifications`).send({ stage: 'DOCUMENTE', question: 'Întrebare admin' }).expect(403);
    expect(await rowOf(requestA)).toEqual(before);
  });

  test('administratorul nu poate edita sau depune cererea altcuiva', async () => {
    await world.agents.admin.put(`/api/requests/${requestB}`).send({ title: 'Editat de admin', purpose: 'BURSA' }).expect(403);
    await world.agents.admin.post(`/api/requests/${requestB}/submission`).expect(403);
  });

  test('nu poate repartiza un utilizator care nu e evaluator (422) și nici de două ori (409)', async () => {
    const id = await submitted(world);
    const res = await world.agents.admin.post(`/api/requests/${id}/assignments`)
      .send({ stage: 'DOCUMENTE', reviewerId: world.users.applicantB.id }).expect(422);
    expect(res.body.error.code).toBe('INVALID_REVIEWER');
    expect((await rowOf(id)).status).toBe('DEPUSA');
    await assign(world, id, 'DOCUMENTE', 'reviewer1').expect(201);
    await assign(world, id, 'DOCUMENTE', 'reviewer2').expect(409);
  });

  test('solicitantul nu poate face operații administrative', async () => {
    const a = world.agents.applicantA;
    await a.post(`/api/requests/${requestA}/assignments`).send({ stage: 'DOCUMENTE', reviewerId: world.users.reviewer2.id }).expect(403);
    await a.get('/api/reports/status-counts').expect(403);
    await a.get('/api/users?role=REVIEWER').expect(403);
    await a.get(`/api/requests/${requestA}/audit`).expect(403); // S10
  });
});

describe('clarificări: obiectul trebuie să aparțină cererii din URL', () => {
  const ask = (id, question = 'Atașați carnetul vizat.') => world.agents.reviewer1
    .post(`/api/requests/${id}/clarifications`).send({ stage: 'DOCUMENTE', question });

  test('răspunsul la clarificarea altei cereri → 404, nimic modificat', async () => {
    const mine = await inReview(world, 'applicantA');
    const other = await inReview(world, 'applicantA');
    await ask(mine).expect(201);
    const foreign = (await ask(other).expect(201)).body.clarifications[0].id;
    const res = await world.agents.applicantA.put(`/api/requests/${mine}/clarifications/${foreign}`)
      .send({ answer: 'Răspuns pus pe cererea greșită' }).expect(404);
    expect(res.body.error.message).toBe('Clarificarea nu există.');
    expect((await rowOf(mine)).status).toBe('CLARIFICARI_SOLICITATE');
    expect((await rowOf(other)).status).toBe('CLARIFICARI_SOLICITATE');
  });

  test('alt solicitant nu poate răspunde (404); o clarificare veche nu primește al doilea răspuns (409)', async () => {
    const id = await inReview(world, 'applicantA');
    const first = (await ask(id).expect(201)).body.clarifications[0].id;
    await world.agents.applicantB.put(`/api/requests/${id}/clarifications/${first}`).send({ answer: 'Nu e cererea mea' }).expect(404);
    await world.agents.applicantA.put(`/api/requests/${id}/clarifications/${first}`).send({ answer: 'Primul răspuns' }).expect(200);
    await ask(id, 'A doua întrebare, alta.').expect(201);
    const res = await world.agents.applicantA.put(`/api/requests/${id}/clarifications/${first}`)
      .send({ answer: 'Încerc să rescriu răspunsul vechi' }).expect(409);
    expect(res.body.error.code).toBe('ALREADY_ANSWERED');
  });
});

describe('S9: câmpuri interzise în formular', () => {
  test.each([
    [{ status: 'APROBATA' }],
    [{ applicantId: 999 }],
    [{ currentStage: 'DECIZIE_FINALA' }],
    [{ role: 'ADMIN' }],
    [{ id: 1 }],
  ])('crearea cu %o este refuzată (422)', async (extra) => {
    const res = await world.agents.applicantA.post('/api/requests')
      .send({ title: 'Cerere cu câmpuri ascunse', purpose: 'BURSA', ...extra }).expect(422);
    expect(res.body.error.details[0].message).toBe('câmp nepermis');
  });

  test('editarea cu status sau proprietar este refuzată și nu schimbă nimic', async () => {
    const id = await createDraft(world);
    const before = await rowOf(id);
    await world.agents.applicantA.put(`/api/requests/${id}`)
      .send({ title: 'Titlu nou valid', purpose: 'BURSA', status: 'APROBATA', applicantId: world.users.applicantB.id })
      .expect(422);
    expect(await rowOf(id)).toEqual(before);
  });

  test('rolul nu poate fi schimbat prin autentificare sau /me', async () => {
    const res = await world.agents.applicantA.post('/api/auth/login')
      .send({ email: 'solicitant.a@exemplu.test', password: 'Parola-Test-123', role: 'ADMIN' }).expect(200);
    expect(res.body.user.role).toBe('APPLICANT');
  });
});

describe('dublarea unei decizii', () => {
  test('retrimiterea secvențială: 409, o singură decizie', async () => {
    const id = await inReview(world);
    await decideAs(world, 'reviewer1', id, 'DOCUMENTE').expect(201);
    const res = await decideAs(world, 'reviewer1', id, 'DOCUMENTE').expect(409);
    expect(res.body.error.code).toBe('STAGE_MISMATCH');
    expect(await Decision.count({ where: { requestId: id } })).toBe(1);
  });

  test('cinci trimiteri simultane (dublu-clic): exact una reușește', async () => {
    const id = await inReview(world);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => decideAs(world, 'reviewer1', id, 'DOCUMENTE')),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(await Decision.count({ where: { requestId: id } })).toBe(1);
    expect((await rowOf(id)).currentStage).toBe('DECIZIE_FINALA');
  });

  test('constrângerea UNIQUE(requestId, stage) oprește direct în baza de date', async () => {
    const decision = await Decision.findOne();
    await expect(Decision.create({
      requestId: decision.requestId, stage: decision.stage, reviewerId: decision.reviewerId,
      outcome: 'RESPINS', reason: 'A doua decizie pe aceeași etapă',
    })).rejects.toMatchObject({ name: 'SequelizeUniqueConstraintError' });
  });
});

test('răspunsurile nu conțin hash-uri, nume interne de fișier sau căi', async () => {
  const res = await world.agents.applicantB.get(`/api/requests/${requestB}`).expect(200);
  const text = JSON.stringify(res.body);
  expect(text).not.toMatch(/passwordHash|scrypt\$|storedName|uploads|aprobari-test/);
});
