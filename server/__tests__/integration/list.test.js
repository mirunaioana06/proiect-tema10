// Filtrare, sortare, paginare, totaluri și rapoarte, pe datele seed-ului (240 de cereri).
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { sequelize } from '../../src/db.js';
import { initDb, Request } from '../../src/models/index.js';
import { DEFAULT_DEMO_PASSWORD, runSeed } from '../../src/seed/seedData.js';

let app;
const agents = {};

beforeAll(async () => {
  await initDb({ reset: true });
  await runSeed({ count: 240 });
  app = createApp();
  for (const name of ['solicitant1', 'solicitant2', 'evaluator1', 'admin']) {
    agents[name] = request.agent(app);
    await agents[name].post('/api/auth/login').send({ email: `${name}@exemplu.test`, password: DEFAULT_DEMO_PASSWORD }).expect(200);
  }
}, 60000);
afterAll(() => sequelize.close());

const list = (who, query = '') => agents[who].get(`/api/requests${query}`);

describe('paginare', () => {
  test('implicit: limit 20, offset 0, total în corp și în X-Total-Count', async () => {
    const res = await list('admin').expect(200);
    expect(res.body).toMatchObject({ limit: 20, offset: 0, total: 240 });
    expect(res.body.items).toHaveLength(20);
    expect(res.headers['x-total-count']).toBe('240');
  });

  test('paginile consecutive nu se suprapun și acoperă toată colecția', async () => {
    const seen = new Set();
    for (let offset = 0; offset < 240; offset += 100) {
      const res = await list('admin', `?limit=100&offset=${offset}&sort=createdAt`).expect(200);
      res.body.items.forEach((r) => seen.add(r.id));
    }
    expect(seen.size).toBe(240);
  });

  test('după ultima pagină: listă goală, total neschimbat', async () => {
    const res = await list('admin', '?offset=1000').expect(200);
    expect(res.body).toMatchObject({ items: [], total: 240 });
  });
});

describe('filtrare și sortare', () => {
  test('filtrul după stare întoarce doar acea stare, cu total corect', async () => {
    const res = await list('admin', '?status=APROBATA&limit=100').expect(200);
    expect(res.body.items.every((r) => r.status === 'APROBATA')).toBe(true);
    expect(res.body.total).toBe(await Request.count({ where: { status: 'APROBATA' } }));
  });

  test.each(['createdAt', '-createdAt', 'submittedAt', '-submittedAt'])('sortare %s, cu id ca departajare', async (sort) => {
    const res = await list('admin', `?sort=${sort}&limit=100`).expect(200);
    const field = sort.replace('-', '');
    const dir = sort.startsWith('-') ? -1 : 1;
    // SQLite pune NULL (ciornele nedepuse) primele la ASC și ultimele la DESC.
    const key = (r) => (r[field] ? new Date(r[field]).getTime() : -Infinity);
    for (let i = 1; i < res.body.items.length; i += 1) {
      const [a, b] = [res.body.items[i - 1], res.body.items[i]];
      if (key(a) === key(b)) expect((b.id - a.id) * dir).toBeGreaterThan(0);
      else expect((key(b) > key(a) ? 1 : -1) * dir).toBe(1);
    }
  });

  test('filtru + sortare + paginare combinate pentru un solicitant', async () => {
    const res = await list('solicitant2', '?status=RESPINSA&sort=-createdAt&limit=5&offset=0').expect(200);
    expect(res.body.items.length).toBeLessThanOrEqual(5);
    expect(res.body.items.every((r) => r.status === 'RESPINSA' && r.applicant.displayName === 'Solicitant Doi')).toBe(true);
  });
});

describe('totalurile respectă drepturile', () => {
  test('suma totalurilor celor doi solicitanți = totalul administratorului', async () => {
    const t1 = (await list('solicitant1')).body.total;
    const t2 = (await list('solicitant2')).body.total;
    expect(t1 + t2).toBe(240);
    expect(t1).toBeGreaterThan(0);
  });

  test('evaluatorul vede mai puțin decât totalul, și doar cereri depuse', async () => {
    const res = await list('evaluator1', '?limit=100').expect(200);
    expect(res.body.total).toBeLessThan(240);
    expect(res.body.items.some((r) => r.status === 'CIORNA')).toBe(false);
  });
});

describe('parametri invalizi → 400', () => {
  test.each([
    '?limit=0', '?limit=101', '?limit=abc', '?offset=-1', '?status=X', '?sort=passwordHash', '?sort=id',
    '?nume=1', "?status=APROBATA' OR 1=1--",
  ])('%s', async (query) => {
    const res = await list('admin', query).expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });
});

describe('raport și evaluatori', () => {
  test('raportul pe stări: toate stările, suma = total', async () => {
    const res = await agents.admin.get('/api/reports/status-counts').expect(200);
    const values = Object.values(res.body.counts);
    expect(Object.keys(res.body.counts)).toHaveLength(6);
    expect(values.reduce((s, n) => s + n, 0)).toBe(res.body.total);
    expect(res.body.total).toBe(240);
  });

  test('lista evaluatorilor: doar id și nume', async () => {
    const res = await agents.admin.get('/api/users?role=REVIEWER').expect(200);
    expect(res.body.items).toEqual([
      { id: expect.any(Number), displayName: 'Evaluator Doi' },
      { id: expect.any(Number), displayName: 'Evaluator Unu' },
    ]);
    await agents.admin.get('/api/users?role=ADMIN').expect(400);
  });
});
