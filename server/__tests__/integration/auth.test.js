import request from 'supertest';
import { sequelize } from '../../src/db.js';
import { User } from '../../src/models/index.js';
import { hashPassword, verifyPassword } from '../../src/security/passwords.js';
import { PASSWORD, setupWorld } from '../../test-support/world.js';

let world;
beforeAll(async () => { world = await setupWorld(); });
afterAll(() => sequelize.close());

describe('parole', () => {
  test('hash-ul conține sare aleatoare și se verifică', async () => {
    const h1 = await hashPassword('ceva-secret');
    const h2 = await hashPassword('ceva-secret');
    expect(h1).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(h1).not.toBe(h2);
    expect(await verifyPassword('ceva-secret', h1)).toBe(true);
    expect(await verifyPassword('altceva', h1)).toBe(false);
    expect(await verifyPassword('ceva', 'format-gresit')).toBe(false);
  });

  test('în baza de date nu există parole în clar', async () => {
    const users = await User.scope('withHash').findAll();
    expect(users.every((u) => u.passwordHash.startsWith('scrypt$') && !u.passwordHash.includes(PASSWORD))).toBe(true);
  });
});

describe('autentificare, utilizator curent, deconectare', () => {
  test('login corect: cookie httpOnly, utilizator fără hash', async () => {
    const res = await request(world.app).post('/api/auth/login')
      .send({ email: 'SOLICITANT.A@exemplu.test', password: PASSWORD }).expect(200);
    expect(res.body.user).toEqual({
      id: world.users.applicantA.id, email: 'solicitant.a@exemplu.test', displayName: 'solicitant.a', role: 'APPLICANT',
    });
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/^sid=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  test.each([
    ['parolă greșită', { email: 'solicitant.a@exemplu.test', password: 'gresita' }],
    ['e-mail inexistent', { email: 'nimeni@exemplu.test', password: PASSWORD }],
  ])('%s → 401 cu același mesaj generic', async (_name, body) => {
    const res = await request(world.app).post('/api/auth/login').send(body).expect(401);
    expect(res.body.error).toEqual({ code: 'INVALID_CREDENTIALS', message: 'E-mail sau parolă greșită.' });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  test.each([[{}], [{ email: 'a@b.c' }], [{ email: 5, password: 6 }]])('date lipsă %o → 400', async (body) => {
    await request(world.app).post('/api/auth/login').send(body).expect(400);
  });

  // Regresie ZAP (2026-12-15): un octet NUL în e-mail tăia interogarea SQLite → 500 SQLITE_ERROR.
  test.each([
    ['NUL în e-mail', { email: 'a\u0000x@exemplu.test', password: PASSWORD }],
    ['apostrof + NUL în e-mail', { email: "a'\u0000", password: PASSWORD }],
    ['caracter de control în e-mail', { email: 'solicitant.a@exemplu.test\u0007', password: PASSWORD }],
    ['e-mail mai lung de 254 de caractere', { email: `${'a'.repeat(250)}@exemplu.test`, password: PASSWORD }],
    ['parolă mai lungă de 200 de caractere', { email: 'solicitant.a@exemplu.test', password: 'p'.repeat(201) }],
  ])('%s → 400, nu 500, fără sesiune', async (_name, body) => {
    const res = await request(world.app).post('/api/auth/login').send(body).expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  test("injecție SQL clasică în e-mail (' OR '1'='1) → 401, ca orice e-mail inexistent", async () => {
    const res = await request(world.app).post('/api/auth/login')
      .send({ email: "x' OR '1'='1", password: 'oricare' }).expect(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  test('/me întoarce utilizatorul sesiunii, iar deconectarea invalidează sesiunea', async () => {
    const agent = request.agent(world.app);
    await agent.post('/api/auth/login').send({ email: 'evaluator.1@exemplu.test', password: PASSWORD }).expect(200);
    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user.role).toBe('REVIEWER');
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
    await agent.post('/api/auth/logout').expect(401);
  });

  test('sesiunea unui utilizator șters din baza de date nu mai este acceptată', async () => {
    const user = await User.create({
      email: 'temporar@exemplu.test', displayName: 'temporar', role: 'APPLICANT', passwordHash: await hashPassword(PASSWORD),
    });
    const agent = request.agent(world.app);
    await agent.post('/api/auth/login').send({ email: 'temporar@exemplu.test', password: PASSWORD }).expect(200);
    await user.destroy();
    await agent.get('/api/auth/me').expect(401);
  });
});

describe('erori JSON consecvente', () => {
  test('JSON invalid → 400 BAD_JSON', async () => {
    const res = await world.agents.applicantA.post('/api/requests')
      .set('Content-Type', 'application/json').send('{"title":').expect(400);
    expect(res.body.error.code).toBe('BAD_JSON');
  });

  test('corp prea mare → 413', async () => {
    const res = await world.agents.applicantA.post('/api/requests')
      .send({ title: 'x'.repeat(200 * 1024), purpose: 'BURSA' }).expect(413);
    expect(res.body.error.code).toBe('BODY_TOO_LARGE');
  });

  test('id invalid → 400 INVALID_ID', async () => {
    for (const bad of ['abc', '0', '-1', '1.5', '01']) {
      const res = await world.agents.applicantA.get(`/api/requests/${bad}`).expect(400);
      expect(res.body.error.code).toBe('INVALID_ID');
    }
  });

  test('cheile străine sunt active: cerere cu proprietar inexistent respinsă de SQLite', async () => {
    const { Request } = await import('../../src/models/index.js');
    await expect(Request.create({ applicantId: 999999, title: 'Proprietar inexistent', purpose: 'BURSA' }))
      .rejects.toMatchObject({ name: 'SequelizeForeignKeyConstraintError' });
  });

  test('e-mail duplicat respins de constrângerea UNIQUE', async () => {
    await expect(User.create({
      email: 'solicitant.a@exemplu.test', displayName: 'dublură', role: 'APPLICANT', passwordHash: 'x',
    })).rejects.toMatchObject({ name: 'SequelizeUniqueConstraintError' });
  });
});
