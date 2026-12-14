import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize } from '../src/db.js';

const app = createApp();

afterAll(async () => {
  await sequelize.close();
});

describe('GET /api/health', () => {
  test('confirmă conexiunea la SQLite', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toMatchObject({ connected: true, engine: 'SQLite' });
    expect(res.body.database.version).toMatch(/^3\./);
  });

  test('testele folosesc o bază separată, nu data/app.sqlite', () => {
    expect(sequelize.options.storage).toMatch(/aprobari-test-\d+\.sqlite$/);
    expect(sequelize.options.storage).not.toMatch(/data[\\/]app\.sqlite/);
  });
});

describe('antete de securitate', () => {
  test('sunt prezente pe API, fără X-Powered-By', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['content-security-policy']).toMatch(/default-src 'self'/);
    expect(res.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('rute inexistente', () => {
  test('răspund cu eroare JSON consecventă', async () => {
    const res = await request(app).get('/api/nu-exista');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Resursa nu există.' } });
  });

  test('JSON invalid primește 400, nu 500', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{nu e json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_JSON');
  });
});
