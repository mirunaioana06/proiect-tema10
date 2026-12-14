import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.resolve(serverDir, '..', '.env');

// .env este opțional în dezvoltare; secretele nu se scriu niciodată în cod.
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const env = process.env.NODE_ENV || 'development';
const isTest = env === 'test';

// Testele folosesc o bază separată (fișier temporar per proces Jest), ca să nu atingă datele
// de dezvoltare. Nu folosim :memory: pentru că acolo Sequelize pune toate tranzacțiile pe o
// singură conexiune, iar cererile simultane s-ar amesteca – nu ar semăna cu producția.
function databaseStorage() {
  if (isTest) return path.join(os.tmpdir(), `aprobari-test-${process.pid}.sqlite`);
  return path.resolve(serverDir, process.env.DB_FILE || 'data/app.sqlite');
}

// Fiecare proces de test (Jest rulează mai multe în paralel) are folderul lui de fișiere.
function uploadDir() {
  if (isTest) return path.join(os.tmpdir(), `aprobari-test-uploads-${process.pid}`);
  return path.resolve(serverDir, process.env.UPLOAD_DIR || 'uploads');
}

function sessionSecret() {
  if (isTest) return 'secret-folosit-doar-in-teste';
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (env === 'production') {
    throw new Error('SESSION_SECRET lipsește din .env; serverul nu pornește în producție fără el.');
  }
  console.warn('[config] SESSION_SECRET lipsește: folosesc un secret temporar (sesiunile se pierd la repornire).');
  return randomBytes(32).toString('hex');
}

export const config = {
  env,
  isTest,
  port: Number(process.env.PORT) || 3000,
  dbStorage: databaseStorage(),
  uploadDir: uploadDir(),
  sessionSecret: sessionSecret(),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  // În teste serviciul extern e oprit implicit; testele îl îndreaptă spre un simulator local.
  // HOLIDAYS_API_URL=off dezactivează apelul (folosit la testul de încărcare).
  holidaysApiUrl: isTest ? process.env.TEST_HOLIDAYS_API_URL || null
    : process.env.HOLIDAYS_API_URL === 'off' ? null
      : process.env.HOLIDAYS_API_URL || 'https://date.nager.at/api/v3',
  clientDist: path.resolve(serverDir, '..', 'client', 'dist'),
};
