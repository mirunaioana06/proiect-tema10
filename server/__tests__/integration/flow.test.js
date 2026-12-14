import { sequelize } from '../../src/db.js';
import { AuditEvent, Decision, Request } from '../../src/models/index.js';
import {
  REASON, assign, attachPdf, createDraft, decideAs, setupWorld,
} from '../../test-support/world.js';

let world;
beforeAll(async () => { world = await setupWorld(); });
afterAll(() => sequelize.close());

describe('fluxul complet: depunere → … → aprobare finală', () => {
  let id;
  let clarificationId;
  const a = () => world.agents.applicantA;

  test('solicitantul creează o ciornă', async () => {
    id = await createDraft(world);
    const res = await a().get(`/api/requests/${id}`).expect(200);
    expect(res.body).toMatchObject({ status: 'CIORNA', currentStage: null });
  });

  test('nu poate depune fără atașament', async () => {
    const res = await a().post(`/api/requests/${id}/submission`).expect(422);
    expect(res.body.error.code).toBe('INCOMPLETE');
    expect((await Request.findByPk(id)).status).toBe('CIORNA');
  });

  test('atașează un PDF și depune: Ciornă → Depusă, etapa DOCUMENTE', async () => {
    await attachPdf(world, id).expect(201);
    const res = await a().post(`/api/requests/${id}/submission`).expect(200);
    expect(res.body).toMatchObject({ status: 'DEPUSA', currentStage: 'DOCUMENTE' });
    expect(res.body.submittedAt).not.toBeNull();
  });

  test('administratorul repartizează evaluatorul 1: Depusă → În evaluare', async () => {
    const res = await assign(world, id, 'DOCUMENTE', 'reviewer1').expect(201);
    expect(res.body.status).toBe('IN_EVALUARE');
    expect(res.body.assignments).toHaveLength(1);
  });

  test('evaluatorul 1 cere clarificări', async () => {
    const res = await world.agents.reviewer1.post(`/api/requests/${id}/clarifications`)
      .send({ stage: 'DOCUMENTE', question: 'Carnetul nu are viza pe anul curent.' }).expect(201);
    expect(res.body.status).toBe('CLARIFICARI_SOLICITATE');
    clarificationId = res.body.clarifications[0].id;
  });

  test('solicitantul răspunde: revine În evaluare la ACEEAȘI etapă, cu același evaluator', async () => {
    const res = await a().put(`/api/requests/${id}/clarifications/${clarificationId}`)
      .send({ answer: 'Am atașat carnetul vizat.' }).expect(200);
    expect(res.body).toMatchObject({ status: 'IN_EVALUARE', currentStage: 'DOCUMENTE' });
    expect(res.body.assignments.map((x) => x.reviewer.id)).toEqual([world.users.reviewer1.id]);
  });

  test('aprobarea etapei 1 duce la etapa finală, starea Depusă (așteaptă repartizare)', async () => {
    const res = await decideAs(world, 'reviewer1', id, 'DOCUMENTE').expect(201);
    expect(res.body).toMatchObject({ status: 'DEPUSA', currentStage: 'DECIZIE_FINALA' });
  });

  test('vechiul evaluator nu poate decide etapa finală', async () => {
    // Vechea repartizare (etapa DOCUMENTE) nu dă drept de decizie pe DECIZIE_FINALA.
    const res = await decideAs(world, 'reviewer1', id, 'DECIZIE_FINALA').expect(403);
    expect(res.body.error.code).toBe('NOT_ASSIGNED');
  });

  test('repartizare pentru etapa 2 și aprobare finală', async () => {
    await assign(world, id, 'DECIZIE_FINALA', 'reviewer2').expect(201);
    await decideAs(world, 'reviewer1', id, 'DECIZIE_FINALA').expect(403); // vechea repartizare nu dă drept
    const res = await decideAs(world, 'reviewer2', id, 'DECIZIE_FINALA', 'APROBAT',
      'Toate condițiile sunt îndeplinite.').expect(201);
    expect(res.body.status).toBe('APROBATA');
    expect(res.body.decidedAt).not.toBeNull();
  });

  test('solicitantul vede decizia motivată pe ambele etape', async () => {
    const res = await a().get(`/api/requests/${id}`).expect(200);
    expect(res.body.decisions.map((d) => [d.stage, d.outcome, d.reason])).toEqual([
      ['DOCUMENTE', 'APROBAT', REASON],
      ['DECIZIE_FINALA', 'APROBAT', 'Toate condițiile sunt îndeplinite.'],
    ]);
  });

  test('starea finală blochează editarea și noi decizii', async () => {
    await a().put(`/api/requests/${id}`).send({ title: 'Titlu schimbat după aprobare', purpose: 'BURSA' })
      .expect(409);
    await decideAs(world, 'reviewer2', id, 'DECIZIE_FINALA', 'RESPINS').expect(409);
    expect(await Decision.count({ where: { requestId: id } })).toBe(2);
  });

  test('istoricul conține fiecare pas, în ordine, cu stări înainte/după', async () => {
    const res = await world.agents.admin.get(`/api/requests/${id}/audit`).expect(200);
    const success = res.body.events.filter((e) => e.outcome === 'SUCCES');
    expect(success.map((e) => [e.action, e.stage, e.fromStatus, e.toStatus])).toEqual([
      ['CERERE_CREATA', null, null, 'CIORNA'],
      ['ATASAMENT_ADAUGAT', null, 'CIORNA', 'CIORNA'],
      ['CERERE_DEPUSA', 'DOCUMENTE', 'CIORNA', 'DEPUSA'],
      ['EVALUATOR_REPARTIZAT', 'DOCUMENTE', 'DEPUSA', 'IN_EVALUARE'],
      ['CLARIFICARE_SOLICITATA', 'DOCUMENTE', 'IN_EVALUARE', 'CLARIFICARI_SOLICITATE'],
      ['CLARIFICARE_RASPUNSA', 'DOCUMENTE', 'CLARIFICARI_SOLICITATE', 'IN_EVALUARE'],
      ['ETAPA_APROBATA', 'DOCUMENTE', 'IN_EVALUARE', 'DEPUSA'],
      ['EVALUATOR_REPARTIZAT', 'DECIZIE_FINALA', 'DEPUSA', 'IN_EVALUARE'],
      ['CERERE_APROBATA', 'DECIZIE_FINALA', 'IN_EVALUARE', 'APROBATA'],
    ]);
    // Refuzurile (vechiul evaluator, editare/decizie după final) apar ca REFUZAT, fără schimbare de stare.
    const refused = res.body.events.filter((e) => e.outcome === 'REFUZAT');
    expect(refused.length).toBeGreaterThanOrEqual(3);
    expect(refused.every((e) => e.toStatus === null)).toBe(true);
  });
});

describe('validarea la creare și depunere', () => {
  test.each([
    [{ title: 'abc', purpose: 'BURSA' }, 'title'],
    [{ title: 'Titlu suficient de lung', purpose: 'VACANTA' }, 'purpose'],
    [{ title: 'Titlu suficient de lung', purpose: 'BURSA', details: 42 }, 'details'],
  ])('%o → 422 pe câmpul %s', async (body, field) => {
    const res = await world.agents.applicantA.post('/api/requests').send(body).expect(422);
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });

  test('depunerea cu detalii prea scurte și fără atașament → 422 cu ambele probleme', async () => {
    const id = await createDraft(world, 'applicantA', { details: 'scurt' });
    const res = await world.agents.applicantA.post(`/api/requests/${id}/submission`).expect(422);
    expect(res.body.error.details.map((d) => d.field)).toEqual(['details', 'attachments']);
  });

  test('corpul acțiunilor acceptă doar câmpurile cunoscute', async () => {
    const id = await createDraft(world);
    await world.agents.applicantA.post(`/api/requests/${id}/submission`).send({ status: 'DEPUSA' }).expect(422);
  });
});

describe('respingerea', () => {
  test('respingere motivată la etapa 1 → Respinsă, vizibilă solicitantului', async () => {
    const id = await createDraft(world, 'applicantB');
    await attachPdf(world, id, 'applicantB').expect(201);
    await world.agents.applicantB.post(`/api/requests/${id}/submission`).expect(200);
    await assign(world, id, 'DOCUMENTE', 'reviewer1').expect(201);
    await decideAs(world, 'reviewer1', id, 'DOCUMENTE', 'RESPINS', 'Lipsește dovada înmatriculării.').expect(201);

    const res = await world.agents.applicantB.get(`/api/requests/${id}`).expect(200);
    expect(res.body.status).toBe('RESPINSA');
    expect(res.body.decisions[0]).toMatchObject({ outcome: 'RESPINS', reason: 'Lipsește dovada înmatriculării.' });

    const stored = await AuditEvent.findOne({ where: { entityId: id, action: 'CERERE_RESPINSA' } });
    expect(stored).toMatchObject({ fromStatus: 'IN_EVALUARE', toStatus: 'RESPINSA', stage: 'DOCUMENTE' });
  });
});
