import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.resolve(serverDir, '..', '.env');

// .env este opțional în dezvoltare; secretele nu se scriu niciodată în cod.
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const env = process.env.NODE_ENV || 'development';

// Testele folosesc o bază separată, în memorie, ca să nu atingă datele de dezvoltare.
function databaseStorage() {
  if (env === 'test') return ':memory:';
  return path.resolve(serverDir, process.env.DB_FILE || 'data/app.sqlite');
}

export const config = {
  env,
  port: Number(process.env.PORT) || 3000,
  dbStorage: databaseStorage(),
  sessionSecret: process.env.SESSION_SECRET,
  clientDist: path.resolve(serverDir, '..', 'client', 'dist'),
};
