// Integrarea externă testată cu un SIMULATOR local (fără rețea): succes, 500, timeout, JSON invalid.
import express from 'express';
import { config } from '../../src/config.js';
import { sequelize } from '../../src/db.js';
import { Request } from '../../src/models/index.js';
import {
  clearHolidayCache, fetchHolidays, firstWorkingDayAfter, romanianDate, suggestPickupDate,
} from '../../src/services/holidays.js';
import { atFinalStage, decideAs, setupWorld } from '../../test-support/world.js';

// Răspuns în formatul real Nager.Date (câmpuri verificate pe serviciul real, vezi docs/architecture.md).
const sample = (year) => [
  { date: `${year}-01-01`, localName: 'Anul Nou', name: "New Year's Day", countryCode: 'RO', global: true, types: ['Public'] },
  { date: `${year}-01-02`, localName: 'Anul Nou', name: "New Year's Day", countryCode: 'RO', global: true, types: ['Public'] },
  { date: `${year}-01-06`, localName: 'Bobotează', name: 'Epiphany', countryCode: 'RO', global: true, types: ['Public'] },
  { date: `${year}-12-25`, localName: 'Crăciunul', name: 'Christmas Day', countryCode: 'RO', global: true, types: ['Public'] },
  { date: `${year}-12-26`, localName: 'Crăciunul', name: 'Christmas Day', countryCode: 'RO', global: true, types: ['Public'] },
];

let simulator;
let base;
const requestsSeen = [];

beforeAll(async () => {
  const sim = express();
  sim.use((req, res, next) => { requestsSeen.push(req.originalUrl); next(); });
  sim.get('/ok/PublicHolidays/:year/RO', (req, res) => res.json(sample(req.params.year)));
  sim.get('/fail/PublicHolidays/:year/RO', (req, res) => res.status(500).json({ error: 'down' }));
  sim.get('/slow/PublicHolidays/:year/RO', (req, res) => setTimeout(() => res.json([]), 4000));
  sim.get('/bad/PublicHolidays/:year/RO', (req, res) => res.type('json').send('{nu e json'));
  await new Promise((resolve) => { simulator = sim.listen(0, resolve); });
  base = `http://127.0.0.1:${simulator.address().port}`;
});
afterAll(async () => {
  config.holidaysApiUrl = null;
  simulator.closeAllConnections?.();
  await new Promise((resolve) => simulator.close(resolve));
});
beforeEach(() => clearHolidayCache());

describe('calculul zilei lucrătoare (funcție pură)', () => {
  const fixed = (year) => Promise.resolve(new Set(sample(year).map((h) => h.date)));

  test.each([
    ['2027-03-03', '2027-03-04'], // miercuri → joi
    ['2027-03-05', '2027-03-08'], // vineri → luni (sare weekendul)
    ['2027-12-24', '2027-12-27'], // vineri, apoi weekend + Crăciun (25–26) → luni 27
    ['2026-12-31', '2027-01-04'], // trecerea dintre ani: 1–2 ian. sărbători, 2–3 weekend
    ['2027-01-05', '2027-01-07'], // 6 ianuarie sărbătoare
  ])('după %s → %s', async (from, expected) => {
    expect(await firstWorkingDayAfter(from, fixed)).toBe(expected);
  });

  test('la trecerea dintre ani se cer ambii ani', async () => {
    const years = [];
    await firstWorkingDayAfter('2026-12-31', (y) => { years.push(y); return fixed(y); });
    expect(new Set(years)).toEqual(new Set([2027]));
    years.length = 0;
    // Vineri 29.12.2028 → 30–31 weekend (2028), 1–2 ian. sărbători (2029) → miercuri 3 ian. 2029.
    expect(await firstWorkingDayAfter('2028-12-29', (y) => { years.push(y); return fixed(y); })).toBe('2029-01-03');
    expect(new Set(years)).toEqual(new Set([2028, 2029]));
  });

  test('data se calculează în fusul orar al României', () => {
    expect(romanianDate(new Date('2027-03-05T22:30:00Z'))).toBe('2027-03-06'); // 00:30 la București
  });
});

describe('clientul HTTP față de simulator', () => {
  test('succes: trimite doar anul și „RO” în URL', async () => {
    requestsSeen.length = 0;
    const dates = await fetchHolidays(2027, `${base}/ok`);
    expect(dates.has('2027-01-06')).toBe(true);
    expect(requestsSeen).toEqual(['/ok/PublicHolidays/2027/RO']);
  });

  test.each(['fail', 'bad'])('serviciul %s → eroare la fetch, null la sugestie', async (mode) => {
    await expect(fetchHolidays(2027, `${base}/${mode}`)).rejects.toThrow();
    config.holidaysApiUrl = `${base}/${mode}`;
    expect(await suggestPickupDate(new Date('2027-03-03T10:00:00Z'))).toBeNull();
  });

  test('timeout după 3 s → null, fără să blocheze', async () => {
    config.holidaysApiUrl = `${base}/slow`;
    const start = Date.now();
    expect(await suggestPickupDate(new Date('2027-03-03T10:00:00Z'))).toBeNull();
    expect(Date.now() - start).toBeLessThan(3800);
  }, 10000);

  test('fără URL configurat nu se face niciun apel', async () => {
    config.holidaysApiUrl = null;
    requestsSeen.length = 0;
    expect(await suggestPickupDate(new Date())).toBeNull();
    expect(requestsSeen).toEqual([]);
  });
});

describe('aprobarea finală prin API', () => {
  let world;
  beforeAll(async () => { world = await setupWorld(); });
  afterAll(() => sequelize.close());

  test('serviciul răspunde: data sugerată este salvată și vizibilă solicitantului', async () => {
    config.holidaysApiUrl = `${base}/ok`;
    const id = await atFinalStage(world);
    await decideAs(world, 'reviewer2', id, 'DECIZIE_FINALA').expect(201);
    const res = await world.agents.applicantA.get(`/api/requests/${id}`).expect(200);
    expect(res.body.status).toBe('APROBATA');
    expect(res.body.suggestedPickupDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const day = new Date(`${res.body.suggestedPickupDate}T12:00:00Z`).getUTCDay();
    expect([0, 6]).not.toContain(day);
  });

  test('serviciul e căzut: aprobarea rămâne, data lipsește', async () => {
    config.holidaysApiUrl = `${base}/fail`;
    const id = await atFinalStage(world);
    const res = await decideAs(world, 'reviewer2', id, 'DECIZIE_FINALA').expect(201);
    expect(res.body).toMatchObject({ status: 'APROBATA', suggestedPickupDate: null });
    expect((await Request.findByPk(id)).status).toBe('APROBATA');
  });

  test('datele cererii nu ajung la serviciul extern', async () => {
    config.holidaysApiUrl = `${base}/ok`;
    requestsSeen.length = 0;
    const id = await atFinalStage(world);
    await decideAs(world, 'reviewer2', id, 'DECIZIE_FINALA').expect(201);
    expect(requestsSeen.every((url) => /^\/ok\/PublicHolidays\/\d{4}\/RO$/.test(url))).toBe(true);
  });
});
