// Test de încărcare local, reproductibil, fără dependențe: Node + fetch.
// 1) creează o bază SEPARATĂ (data/load.sqlite) cu seed-ul de 240 de cereri;
// 2) pornește serverul în mod producție pe portul 3100, cu serviciul extern OPRIT;
// 3) rulează nivelurile 1, 5, 10 utilizatori (10 s încălzire + 60 s măsurați fiecare);
// 4) scrie rezultatele în load/results/.
// Rulare: npm --prefix server run load      (durează ~4,5 minute)
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3100;
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'Demo-Local-2026!';
const WARMUP_S = Number(process.env.LOAD_WARMUP_S || 10);
const MEASURE_S = Number(process.env.LOAD_MEASURE_S || 60);
const THINK_MS = 1000; // pauza unui utilizator între operații (profilul M1)
const LEVELS = [
  { users: 1, thinkMs: THINK_MS },
  { users: 5, thinkMs: THINK_MS },
  { users: 10, thinkMs: THINK_MS },
  // Nivel exploratoriu, FĂRĂ pauză: aproximează capacitatea maximă a serverului (nu e cerut de profil).
  { users: 10, thinkMs: 0, exploratory: true },
];
// Obiective stabilite ÎNAINTE de rulare (ipoteze de proiect, docs/capacity.md).
const OBJECTIVES = { readP95Ms: 500, writeP95Ms: 1000, maxErrorRate: 0.01 };

const env = {
  ...process.env,
  NODE_ENV: 'production',
  PORT: String(PORT),
  DB_FILE: 'data/load.sqlite',
  UPLOAD_DIR: 'data/uploads-load',
  SESSION_SECRET: randomBytes(32).toString('hex'),
  HOLIDAYS_API_URL: 'off',
  SEED_PASSWORD: PASSWORD,
};

// Generator cu sămânță: același șir de operații la fiecare rulare.
function createRandom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function prepareDatabase() {
  for (const f of ['data/load.sqlite', 'data/load.sqlite-wal', 'data/load.sqlite-shm']) rmSync(path.join(serverDir, f), { force: true });
  rmSync(path.join(serverDir, 'data/uploads-load'), { recursive: true, force: true });
  execFileSync(process.execPath, ['scripts/seed.js'], { cwd: serverDir, env, stdio: 'ignore' });
}

async function startServer() {
  const child = spawn(process.execPath, ['src/server.js'], { cwd: serverDir, env, stdio: 'ignore' });
  for (let i = 0; i < 50; i += 1) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return child; } catch { /* încă pornește */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  child.kill();
  throw new Error('Serverul nu a pornit.');
}

// Resurse observabile ale procesului server (Windows: Get-Process).
function sampleProcess(pid) {
  const out = execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}) | ForEach-Object { "$($_.CPU);$($_.WorkingSet64)" }`]).toString().trim();
  const [cpu, ws] = out.split(';');
  return { cpuSeconds: Number(cpu.replace(',', '.')), workingSetMb: Number(ws) / 1024 / 1024 };
}

async function login(email) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`login ${email}: ${res.status}`);
  return res.headers.get('set-cookie').split(';')[0];
}

const STATUSES = ['', 'CIORNA', 'DEPUSA', 'IN_EVALUARE', 'APROBATA', 'RESPINSA'];
let draftCounter = 0;

/** Un utilizator virtual: 70% listări, 20% consultări, 10% ciorne noi (distincte). */
async function virtualUser(index, level, deadline, record, random) {
  const cookie = await login(`solicitant${(index % 2) + 1}@exemplu.test`);
  const headers = { cookie };
  const own = await (await fetch(`${BASE}/api/requests?limit=100`, { headers })).json();
  const ids = own.items.map((r) => r.id);
  while (Date.now() < deadline) {
    const r = random();
    let kind;
    let call;
    if (r < 0.7) {
      kind = 'listare';
      const status = STATUSES[Math.floor(random() * STATUSES.length)];
      const offset = Math.floor(random() * 3) * 10;
      call = () => fetch(`${BASE}/api/requests?limit=10&offset=${offset}&sort=-createdAt${status ? `&status=${status}` : ''}`, { headers });
    } else if (r < 0.9) {
      kind = 'consultare';
      call = () => fetch(`${BASE}/api/requests/${ids[Math.floor(random() * ids.length)]}`, { headers });
    } else {
      kind = 'ciornă nouă';
      draftCounter += 1;
      const body = JSON.stringify({ title: `Ciornă de încărcare ${level}-${index}-${draftCounter}`, purpose: 'ALTUL', details: 'Date sintetice pentru testul de încărcare.' });
      call = () => fetch(`${BASE}/api/requests`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body });
    }
    const start = performance.now();
    let ok = false;
    try {
      const res = await call();
      await res.arrayBuffer();
      ok = res.ok;
    } catch { ok = false; }
    record({ kind, ms: performance.now() - start, ok, at: Date.now() });
    if (level.thinkMs) await new Promise((res) => setTimeout(res, level.thinkMs));
  }
}

const percentile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : 0);
const round = (n) => Math.round(n * 10) / 10;

function summarize(samples, seconds) {
  const lat = samples.map((s) => s.ms).sort((a, b) => a - b);
  const reads = samples.filter((s) => s.kind !== 'ciornă nouă').map((s) => s.ms).sort((a, b) => a - b);
  const writes = samples.filter((s) => s.kind === 'ciornă nouă').map((s) => s.ms).sort((a, b) => a - b);
  const errors = samples.filter((s) => !s.ok).length;
  return {
    requests: samples.length,
    rps: round(samples.length / seconds),
    p50: round(percentile(lat, 50)),
    p95: round(percentile(lat, 95)),
    readP95: round(percentile(reads, 95)),
    writeP95: round(percentile(writes, 95)),
    errorRate: samples.length ? errors / samples.length : 0,
    mix: Object.fromEntries(['listare', 'consultare', 'ciornă nouă'].map((k) => [k, samples.filter((s) => s.kind === k).length])),
  };
}

async function runLevel(level, pid, seed) {
  const random = createRandom(seed);
  const samples = [];
  const warmupEnd = Date.now() + WARMUP_S * 1000;
  const end = warmupEnd + MEASURE_S * 1000;
  let before;
  setTimeout(() => { before = sampleProcess(pid); }, WARMUP_S * 1000);
  await Promise.all(Array.from({ length: level.users }, (_, i) => virtualUser(i, level, end, (s) => {
    if (s.at >= warmupEnd) samples.push(s); // încălzirea nu se măsoară
  }, random)));
  const after = sampleProcess(pid);
  const result = summarize(samples, MEASURE_S);
  result.cpuPercent = round(((after.cpuSeconds - before.cpuSeconds) / MEASURE_S) * 100);
  result.workingSetMb = round(after.workingSetMb);
  result.meetsObjectives = result.readP95 < OBJECTIVES.readP95Ms
    && result.writeP95 < OBJECTIVES.writeP95Ms && result.errorRate <= OBJECTIVES.maxErrorRate;
  return { ...level, ...result };
}

console.log('Pregătesc baza separată data/load.sqlite (seed 240 cereri)…');
prepareDatabase();
const server = await startServer();
console.log(`Server de producție pornit (PID ${server.pid}), serviciul extern oprit.`);
const results = [];
try {
  for (const [i, level] of LEVELS.entries()) {
    console.log(`Nivel ${level.users} utilizatori${level.thinkMs ? '' : ' fără pauză (exploratoriu)'}: ${WARMUP_S}s încălzire + ${MEASURE_S}s măsurare…`);
    const r = await runLevel(level, server.pid, 1000 + i);
    results.push(r);
    console.log(`  ${r.rps} cereri/s, p50 ${r.p50} ms, p95 ${r.p95} ms, erori ${(r.errorRate * 100).toFixed(2)}%, CPU ${r.cpuPercent}%, RAM ${r.workingSetMb} MB`);
  }
} finally {
  server.kill();
}

const environment = {
  date: new Date().toISOString(),
  node: process.version,
  os: `${os.type()} ${os.release()}`,
  cpu: os.cpus()[0].model,
  cores: os.cpus().length,
  ramGb: round(os.totalmem() / 1024 ** 3),
  warmupSeconds: WARMUP_S,
  measureSeconds: MEASURE_S,
};
const dir = path.join(serverDir, 'load', 'results');
mkdirSync(dir, { recursive: true });
const file = path.join(dir, `load-${environment.date.replace(/[:.]/g, '-')}.json`);
writeFileSync(file, JSON.stringify({ environment, objectives: OBJECTIVES, results }, null, 2));
console.table(results.map((r) => ({
  utilizatori: r.users, pauza_ms: r.thinkMs, cereri_s: r.rps, p50_ms: r.p50, p95_ms: r.p95, p95_citiri: r.readP95, p95_scrieri: r.writeP95, erori_pct: round(r.errorRate * 100), cpu_pct: r.cpuPercent, ram_mb: r.workingSetMb, obiective: r.meetsObjectives ? 'da' : 'NU',
})));
console.log(`Rezultate salvate în ${path.relative(serverDir, file)}`);
