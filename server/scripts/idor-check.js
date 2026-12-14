// Verificare IDOR pe o instanță PORNITĂ, cu conturile demo din seed.
// Compară răspunsurile HTTP și conținutul SQLite înainte/după (citire directă a fișierului bazei).
// Rulare: npm run check:idor   (serverul pornit, seed rulat)
import { createHash } from 'node:crypto';
import sqlite3 from 'sqlite3';
import { config } from '../src/config.js';

const BASE = process.env.API_URL || 'http://localhost:3000';
const PASSWORD = process.env.SEED_PASSWORD || 'Demo-Local-2026!';

function client() {
  let cookie = '';
  return async (method, path, body) => {
    const headers = cookie ? { cookie } : {};
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(`${BASE}/api${path}`, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    return { status: res.status, text, json: () => JSON.parse(text) };
  };
}

// „Amprenta” tabelelor de business: dacă un refuz ar modifica ceva, hash-ul s-ar schimba.
function fingerprint() {
  const db = new sqlite3.Database(config.dbStorage, sqlite3.OPEN_READONLY);
  const tables = ['requests', 'attachments', 'assignments', 'clarifications', 'decisions'];
  return Promise.all(tables.map((t) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM ${t} ORDER BY id`, (err, rows) => (err ? reject(err) : resolve(JSON.stringify(rows))));
  }))).then((parts) => { db.close(); return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 16); });
}

const as = {};
for (const name of ['solicitant1', 'solicitant2', 'evaluator1', 'evaluator2', 'admin']) {
  as[name] = client();
  const r = await as[name]('POST', '/auth/login', { email: `${name}@exemplu.test`, password: PASSWORD });
  if (r.status !== 200) { console.error(`Login ${name} eșuat (${r.status}). Serverul e pornit și seed-ul rulat?`); process.exit(1); }
}

// Pregătire: alegem din seed o cerere a lui solicitant2 cu atașament și una în evaluare la evaluator2.
const listB = (await as.solicitant2('GET', '/requests?limit=100&sort=createdAt')).json().items;
const targetB = listB.find((r) => r.status !== 'CIORNA');
const detailB = (await as.solicitant2('GET', `/requests/${targetB.id}`)).json();
const attB = detailB.attachments[0];
const ownA = (await as.solicitant1('GET', '/requests?limit=1')).json().items[0];
const inReview = (await as.admin('GET', '/requests?status=IN_EVALUARE&limit=100')).json().items;
let foreignForE1;
for (const r of inReview) {
  const d = (await as.admin('GET', `/requests/${r.id}`)).json();
  if (!d.assignments.some((x) => x.reviewer.displayName === 'Evaluator Unu')) { foreignForE1 = d; break; }
}

const before = await fingerprint();
const checks = [
  ['S1 solicitant1 citește cererea lui solicitant2', () => as.solicitant1('GET', `/requests/${targetB.id}`), 404],
  ['S2 solicitant1 descarcă fișierul lui solicitant2', () => as.solicitant1('GET', `/requests/${targetB.id}/attachments/${attB.id}`), 404],
  ['S3 fișierul lui solicitant2 prin cererea lui solicitant1', () => as.solicitant1('GET', `/requests/${ownA.id}/attachments/${attB.id}`), 404],
  ['S4 solicitant1 editează cererea lui solicitant2', () => as.solicitant1('PUT', `/requests/${targetB.id}`, { title: 'Modificat ilegal', purpose: 'ALTUL' }), 404],
  ['S6 evaluator1 decide o cerere a altui evaluator', () => as.evaluator1('POST', `/requests/${foreignForE1.id}/decisions`, { stage: foreignForE1.currentStage, outcome: 'APROBAT', reason: 'Încercare neautorizată.' }), 404],
  ['S8 admin decide', () => as.admin('POST', `/requests/${foreignForE1.id}/decisions`, { stage: foreignForE1.currentStage, outcome: 'APROBAT', reason: 'Admin nu decide.' }), 403],
  ['S9 solicitant1 creează cu status APROBATA', () => as.solicitant1('POST', '/requests', { title: 'Cerere cu status fals', purpose: 'BURSA', status: 'APROBATA' }), 422],
  ['S10 solicitant1 citește jurnalul', () => as.solicitant1('GET', `/requests/${ownA.id}/audit`), 403],
  ['evaluator1 citește jurnalul', () => as.evaluator1('GET', `/requests/${ownA.id}/audit`), 403],
  ['DELETE pe jurnal (admin)', () => as.admin('DELETE', `/requests/${ownA.id}/audit`), 404],
];

let failed = 0;
for (const [name, call, expected] of checks) {
  const res = await call();
  const leak = /passwordHash|storedName|%PDF/.test(res.text);
  const ok = res.status === expected && !leak;
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: HTTP ${res.status} (așteptat ${expected})${leak ? ' + date scurse!' : ''}`);
}
const after = await fingerprint();
console.log(`Amprenta SQLite înainte: ${before}, după: ${after} → ${before === after ? 'neschimbată' : 'MODIFICATĂ!'}`);
process.exit(failed || before !== after ? 1 : 0);
