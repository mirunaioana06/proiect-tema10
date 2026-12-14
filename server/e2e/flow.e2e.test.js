// E2E prin browser: SPA-ul construit (client/dist) servit de Express, pe o bază de TEST separată.
// Rulare: npm --prefix client run build; npm --prefix server run e2e
import { existsSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { sequelize } from '../src/db.js';
import { initDb, User } from '../src/models/index.js';
import { hashPassword } from '../src/security/passwords.js';

const PASSWORD = 'Parola-E2E-123';
const BROWSERS = [
  process.env.CHROME_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);
const PEOPLE = {
  applicant: ['e2e.solicitant', 'Solicitant E2E', 'APPLICANT'],
  reviewerA: ['e2e.evaluator.a', 'Evaluator A', 'REVIEWER'],
  reviewerB: ['e2e.evaluator.b', 'Evaluator B', 'REVIEWER'],
  admin: ['e2e.admin', 'Admin E2E', 'ADMIN'],
};

let server;
let base;
let browser;
const users = {};
const pdfPath = path.join(os.tmpdir(), `adeverinta-sintetica-${process.pid}.pdf`);

beforeAll(async () => {
  if (!existsSync(config.clientDist)) throw new Error('Lipsește client/dist: rulați „npm --prefix client run build”.');
  const executablePath = BROWSERS.find((p) => existsSync(p));
  if (!executablePath) throw new Error('Nu am găsit Edge/Chrome; setați CHROME_PATH.');
  await initDb({ reset: true });
  const passwordHash = await hashPassword(PASSWORD);
  for (const [key, [name, displayName, role]] of Object.entries(PEOPLE)) {
    users[key] = await User.create({ email: `${name}@exemplu.test`, displayName, role, passwordHash });
  }
  writeFileSync(pdfPath, '%PDF-1.4\n% document sintetic pentru E2E\n%%EOF\n');
  await new Promise((resolve) => { server = createApp().listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await puppeteer.launch({ executablePath, headless: true });
});

afterAll(async () => {
  await browser?.close();
  await new Promise((resolve) => server?.close(resolve));
  await sequelize.close();
});

// Fiecare utilizator are un context de browser separat (cookie-uri separate), ca o fereastră incognito.
async function openAs(key) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.on('dialog', (dialog) => dialog.accept()); // confirmările window.confirm
  await page.goto(`${base}/autentificare`);
  await page.locator('#email').fill(`${PEOPLE[key][0]}@exemplu.test`);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForSelector('nav[aria-label="Meniu principal"]');
  return page;
}

const waitForText = (page, text) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 10000 }, text);
const bodyText = (page) => page.evaluate(() => document.body.innerText);
const clickText = (page, text) => page.locator(`button::-p-text(${text})`).click();

async function openRequest(page, id) {
  await page.goto(`${base}/cereri/${id}`);
  await page.waitForSelector('article.detail');
}

async function createAndSubmit(title) {
  const page = await openAs('applicant');
  await page.goto(`${base}/cereri/noua`);
  await page.locator('#title').fill(title);
  await page.select('#purpose', 'ANGAJARE');
  await page.locator('#details').fill('Solicit adeverință de student pentru angajare (date sintetice E2E).');
  await clickText(page, 'Salvează ciorna');
  await waitForText(page, 'Ciorna a fost creată');
  const id = Number(page.url().split('/').pop());

  const input = await page.$('#file');
  await input.uploadFile(pdfPath);
  await clickText(page, 'Încarcă documentul');
  await waitForText(page, 'a fost atașat');
  await clickText(page, 'Depune cererea');
  await waitForText(page, 'Cererea a fost depusă');
  return { page, id };
}

async function assignAs(adminPage, id, reviewerKey) {
  await openRequest(adminPage, id);
  await adminPage.waitForSelector(`#reviewer option[value="${users[reviewerKey].id}"]`);
  await adminPage.select('#reviewer', String(users[reviewerKey].id));
  await clickText(adminPage, 'Repartizează');
  await waitForText(adminPage, 'a fost repartizat');
}

async function statusText(page) {
  return page.$eval('.page-title .badge', (el) => el.textContent);
}

test('flux complet: depunere → clarificare → etapa 1 → etapa finală → rezultat vizibil → cronologie', async () => {
  const title = `E2E adeverință ${Date.now()}`; // identificabilă unic
  // 1) Solicitantul creează, atașează și depune.
  const { page: applicant, id } = await createAndSubmit(title);
  expect(await statusText(applicant)).toBe('Depusă');

  // 2) Administratorul repartizează evaluatorul A pe etapa 1.
  const admin = await openAs('admin');
  await assignAs(admin, id, 'reviewerA');
  expect(await statusText(admin)).toBe('În evaluare');

  // 3) A cere clarificări, solicitantul răspunde.
  const reviewerA = await openAs('reviewerA');
  await openRequest(reviewerA, id);
  await reviewerA.locator('#question').fill('Vă rugăm să confirmați anul de studiu.');
  await clickText(reviewerA, 'Solicită clarificări');
  await waitForText(reviewerA, 'Clarificările au fost solicitate');

  await openRequest(applicant, id);
  expect(await statusText(applicant)).toBe('Clarificări solicitate');
  await applicant.locator('#answer').fill('Sunt în anul II de studiu.');
  await clickText(applicant, 'Trimite răspunsul');
  await waitForText(applicant, 'revine în evaluare la aceeași etapă');
  expect(await bodyText(applicant)).toContain('Etapa 1 – Verificarea documentelor');

  // 4) A aprobă etapa 1: cererea NU este încă aprobată final.
  await openRequest(reviewerA, id);
  await reviewerA.locator('#reason').fill('Documentele sunt complete și valide.');
  await clickText(reviewerA, 'Aprobă etapa 1');
  await waitForText(reviewerA, 'Etapa 1 a fost aprobată');
  expect(await statusText(reviewerA)).toBe('Depusă');
  expect(await bodyText(reviewerA)).toContain('Etapa 2 – Decizia finală');
  expect(await bodyText(reviewerA)).not.toContain('Aprobă final cererea'); // A nu are drept pe etapa 2

  // 5) Administratorul repartizează etapa finală evaluatorului B.
  await assignAs(admin, id, 'reviewerB');

  // 6) B aprobă motivat; solicitantul vede rezultatul, inclusiv după reîncărcare.
  const reviewerB = await openAs('reviewerB');
  await openRequest(reviewerB, id);
  await reviewerB.locator('#reason').fill('Se aprobă eliberarea adeverinței.');
  await clickText(reviewerB, 'Aprobă final cererea');
  await waitForText(reviewerB, 'Cererea a fost aprobată final');

  await openRequest(applicant, id);
  await applicant.reload();
  await applicant.waitForSelector('article.detail');
  expect(await statusText(applicant)).toBe('Aprobată');
  const seen = await bodyText(applicant);
  expect(seen).toContain('Se aprobă eliberarea adeverinței.');
  expect(seen).toContain('Documentele sunt complete și valide.');
  expect(seen).toContain('Estimarea datei de ridicare este momentan indisponibilă'); // în teste serviciul extern e oprit
  expect(seen).not.toContain('Jurnal de audit');

  // 7) Administratorul vede cronologia completă, în ordine.
  await openRequest(admin, id);
  await admin.waitForSelector('table.timeline tbody tr');
  const actions = await admin.$$eval('table.timeline tbody tr td[data-label="Acțiune"]', (cells) => cells.map((c) => c.textContent));
  expect(actions).toEqual([
    'Cerere creată', 'Atașament adăugat', 'Cerere depusă', 'Evaluator repartizat', 'Clarificări solicitate',
    'Răspuns la clarificări', 'Etapa 1 aprobată', 'Evaluator repartizat', 'Cerere aprobată final',
  ]);
});

test('respingere motivată și blocarea modificărilor ulterioare', async () => {
  const { page: applicant, id } = await createAndSubmit(`E2E respingere ${Date.now()}`);
  const admin = await openAs('admin');
  await assignAs(admin, id, 'reviewerA');

  const reviewerA = await openAs('reviewerA');
  await openRequest(reviewerA, id);
  // Fără motivare: serverul refuză, iar eroarea e afișată în pagină.
  await clickText(reviewerA, 'Respinge cererea');
  await waitForText(reviewerA, 'Motivarea trebuie să aibă cel puțin 10 caractere');
  expect(await statusText(reviewerA)).toBe('În evaluare');

  await reviewerA.locator('#reason').fill('Lipsește dovada înmatriculării în anul curent.');
  await clickText(reviewerA, 'Respinge cererea');
  await waitForText(reviewerA, 'Cererea a fost respinsă');

  await openRequest(applicant, id);
  expect(await statusText(applicant)).toBe('Respinsă');
  const text = await bodyText(applicant);
  expect(text).toContain('Lipsește dovada înmatriculării în anul curent.');
  expect(text).toContain('nu mai poate fi modificată');
  expect(text).not.toContain('Editează câmpurile cererii');
  // Chiar dacă cineva ocolește interfața, serverul refuză editarea.
  const status = await applicant.evaluate(async (requestId) => (await fetch(`/api/requests/${requestId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Încerc după respingere', purpose: 'BURSA' }),
  })).status, id);
  expect(status).toBe(409);
});

test('navigarea directă la o pagină internă după reîncărcare păstrează sesiunea', async () => {
  const page = await openAs('admin');
  await page.goto(`${base}/raport`);
  await page.reload();
  await waitForText(page, 'Raport: cereri pe stări');
  expect(await bodyText(page)).toContain('Total');
});
