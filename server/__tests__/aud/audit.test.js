// Pachetul AUD: tranzacție, cronologie, acces și imutabilitate.
import { jest } from '@jest/globals';
import { sequelize } from '../../src/db.js';
import { AuditEvent, Decision, Request } from '../../src/models/index.js';
import { recordAudit } from '../../src/services/audit.js';
import {
  REASON, assign, atFinalStage, createDraft, decideAs, inReview, setupWorld,
} from '../../test-support/world.js';

let world;
beforeAll(async () => { world = await setupWorld(); });
afterAll(() => sequelize.close());
afterEach(() => jest.restoreAllMocks());

// Recitim direct din SQLite (SQL brut parametrizat), nu din obiectele din memorie.
async function snapshot(id) {
  const [[row]] = await sequelize.query('SELECT status, currentStage, decidedAt FROM requests WHERE id = ?', { replacements: [id] });
  const [[{ decisions }]] = await sequelize.query('SELECT COUNT(*) AS decisions FROM decisions WHERE requestId = ?', { replacements: [id] });
  const [[{ events }]] = await sequelize.query('SELECT COUNT(*) AS events FROM audit_events WHERE entityId = ?', { replacements: [id] });
  return { ...row, decisions, events };
}

describe('auditul în aceeași tranzacție cu schimbarea de stare', () => {
  test('dacă scrierea în jurnal eșuează, starea și decizia NU rămân salvate', async () => {
    const id = await atFinalStage(world);
    const before = await snapshot(id);
    expect(before).toMatchObject({ status: 'IN_EVALUARE', currentStage: 'DECIZIE_FINALA', decisions: 1 });

    // Simulăm doar în test o eroare la INSERT în audit_events (de ex. disc plin).
    const spy = jest.spyOn(AuditEvent, 'create').mockRejectedValueOnce(new Error('disc plin (simulat)'));
    const res = await decideAs(world, 'reviewer2', id, 'DECIZIE_FINALA');

    expect(spy).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL', message: 'A apărut o eroare pe server.' } });
    // ROLLBACK: UPDATE requests și INSERT decisions au fost anulate împreună cu auditul.
    expect(await snapshot(id)).toEqual(before);

    // Operația se poate reîncerca, iar acum totul se scrie împreună.
    await decideAs(world, 'reviewer2', id, 'DECIZIE_FINALA').expect(201);
    const after = await snapshot(id);
    expect(after).toMatchObject({ status: 'APROBATA', decisions: 2, events: before.events + 1 });
  });

  test('același eșec la repartizare anulează și repartizarea', async () => {
    const id = await inReview(world);
    await decideAs(world, 'reviewer1', id, 'DOCUMENTE').expect(201);
    const before = await snapshot(id);
    jest.spyOn(AuditEvent, 'create').mockRejectedValueOnce(new Error('eroare simulată'));
    await assign(world, id, 'DECIZIE_FINALA', 'reviewer2').expect(500);
    expect(await snapshot(id)).toEqual(before);
    const [[{ n }]] = await sequelize.query('SELECT COUNT(*) AS n FROM assignments WHERE requestId = ? AND stage = ?', { replacements: [id, 'DECIZIE_FINALA'] });
    expect(n).toBe(0);
  });

  test('experiment ADR: fără tranzacție comună, starea rămâne schimbată fără urmă în jurnal', async () => {
    // Varianta B (respinsă): două scrieri independente. O reproducem aici doar pentru comparație.
    const id = await createDraft(world);
    const request = await Request.findByPk(id);
    const eventsBefore = await AuditEvent.count({ where: { entityId: id } });
    jest.spyOn(AuditEvent, 'create').mockRejectedValueOnce(new Error('eroare simulată'));

    await request.update({ status: 'DEPUSA', currentStage: 'DOCUMENTE' }); // scrierea 1 reușește
    await expect(recordAudit({ actor: world.users.applicantA, requestId: id, action: 'CERERE_DEPUSA' }))
      .rejects.toThrow('eroare simulată'); // scrierea 2 eșuează

    expect((await snapshot(id)).status).toBe('DEPUSA');
    expect(await AuditEvent.count({ where: { entityId: id } })).toBe(eventsBefore); // nicio urmă
  });
});

describe('cronologia unei cereri', () => {
  let id;
  beforeAll(async () => {
    id = await inReview(world);
    const r1 = world.agents.reviewer1;
    const res = await r1.post(`/api/requests/${id}/clarifications`).send({ stage: 'DOCUMENTE', question: 'Lipsește viza.' }).expect(201);
    await world.agents.applicantA.put(`/api/requests/${id}/clarifications/${res.body.clarifications[0].id}`)
      .send({ answer: 'Am adăugat viza.' }).expect(200);
    await decideAs(world, 'reviewer1', id, 'DOCUMENTE').expect(201);
    await assign(world, id, 'DECIZIE_FINALA', 'reviewer2').expect(201);
    await decideAs(world, 'reviewer2', id, 'DECIZIE_FINALA', 'RESPINS', 'Scopul nu justifică adeverința.').expect(201);
  });

  test('evenimentele sunt în ordine stabilă, iar stările se înlănțuie (după = înainte la pasul următor)', async () => {
    const { body } = await world.agents.admin.get(`/api/requests/${id}/audit`).expect(200);
    const ids = body.events.map((e) => e.id);
    expect(ids).toEqual([...ids].sort((x, y) => x - y));
    const changes = body.events.filter((e) => e.outcome === 'SUCCES');
    for (let i = 1; i < changes.length; i += 1) {
      expect(changes[i].fromStatus).toBe(changes[i - 1].toStatus);
    }
    expect(changes.map((e) => e.action)).toEqual([
      'CERERE_CREATA', 'ATASAMENT_ADAUGAT', 'CERERE_DEPUSA', 'EVALUATOR_REPARTIZAT', 'CLARIFICARE_SOLICITATA',
      'CLARIFICARE_RASPUNSA', 'ETAPA_APROBATA', 'EVALUATOR_REPARTIZAT', 'CERERE_RESPINSA',
    ]);
  });

  test('fiecare eveniment are actor, moment, obiect, acțiune și rezultat; fără date sensibile', async () => {
    const { body } = await world.agents.admin.get(`/api/requests/${id}/audit`).expect(200);
    for (const e of body.events) {
      expect(e.actor).toMatchObject({ id: expect.any(Number), displayName: expect.any(String), role: expect.any(String) });
      expect(new Date(e.at).toString()).not.toBe('Invalid Date');
      expect(e.action).toEqual(expect.any(String));
      expect(['SUCCES', 'REFUZAT']).toContain(e.outcome);
    }
    expect(body.requestId).toBe(id);
    expect(JSON.stringify(body)).not.toMatch(/passwordHash|scrypt|storedName|@exemplu\.test/);
  });

  test('doar administratorul citește jurnalul', async () => {
    for (const who of ['applicantA', 'reviewer1', 'reviewer2']) {
      const res = await world.agents[who].get(`/api/requests/${id}/audit`).expect(403);
      expect(res.body.error.code).toBe('ROLE_FORBIDDEN');
    }
    await world.anonymous.get(`/api/requests/${id}/audit`).expect(401);
    await world.agents.admin.get('/api/requests/999999/audit').expect(404);
  });
});

describe('imutabilitatea jurnalului și a deciziilor', () => {
  test('nu există rute de modificare sau ștergere a jurnalului', async () => {
    const id = await createDraft(world);
    for (const method of ['put', 'patch', 'delete']) {
      await world.agents.admin[method](`/api/requests/${id}/audit`).expect(404);
      await world.agents.admin[method](`/api/requests/${id}/audit/1`).expect(404);
    }
  });

  test('modelul refuză update și destroy pe audit și decizii', async () => {
    const event = await AuditEvent.findOne();
    await expect(event.update({ action: 'FALS' })).rejects.toThrow(/nu poate fi modificat/);
    await expect(event.destroy()).rejects.toThrow(/nu poate fi modificat/);
    await expect(AuditEvent.destroy({ where: {} })).rejects.toThrow(/nu poate fi modificat/);
    const decision = await Decision.findOne();
    await expect(decision.update({ reason: 'altă motivare' })).rejects.toThrow(/nu poate fi modificat/);
  });

  test('chiar și SQL direct este refuzat de triggerele SQLite', async () => {
    const eventsBefore = await AuditEvent.count();
    // Sequelize înlocuiește mesajul cu „Validation error”; mesajul SQLite e în err.original.
    for (const sql of ["UPDATE audit_events SET action = 'FALS'", 'DELETE FROM audit_events', "UPDATE decisions SET reason = 'x'"]) {
      await expect(sequelize.query(sql)).rejects.toHaveProperty('original.message', expect.stringMatching(/doar pentru adăugare/));
    }
    expect(await AuditEvent.count()).toBe(eventsBefore);
  });

  test('editarea cererii în clarificări nu șterge decizia și motivarea etapei anterioare', async () => {
    const id = await atFinalStage(world);
    const res = await world.agents.reviewer2.post(`/api/requests/${id}/clarifications`)
      .send({ stage: 'DECIZIE_FINALA', question: 'Precizați instituția.' }).expect(201);
    expect(res.body.status).toBe('CLARIFICARI_SOLICITATE');

    await world.agents.applicantA.put(`/api/requests/${id}`)
      .send({ title: 'Titlu actualizat în clarificări', purpose: 'ANGAJARE', details: 'Detalii noi, completate.' })
      .expect(200);

    const decisions = await Decision.findAll({ where: { requestId: id } });
    expect(decisions.map((d) => [d.stage, d.outcome, d.reason])).toEqual([['DOCUMENTE', 'APROBAT', REASON]]);
    const stored = await Request.findByPk(id);
    expect(stored).toMatchObject({ title: 'Titlu actualizat în clarificări', status: 'CLARIFICARI_SOLICITATE' });
  });
});
