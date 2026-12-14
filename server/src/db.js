import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { Sequelize } from 'sequelize';
import { config } from './config.js';

if (config.dbStorage !== ':memory:') {
  mkdirSync(path.dirname(config.dbStorage), { recursive: true });
}

export const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: config.dbStorage,
  logging: false,
  // IMMEDIATE: tranzacția ia blocarea de scriere de la început, deci două decizii
  // simultane pe aceeași cerere se execută una după alta, nu se suprapun.
  transactionType: Sequelize.Transaction.TYPES.IMMEDIATE,
  retry: { max: 5, match: [/SQLITE_BUSY/] },
});

// Interogare brută, fără parametri de la utilizator: doar confirmă că SQLite răspunde.
export async function databaseInfo() {
  const [rows] = await sequelize.query('SELECT sqlite_version() AS version');
  return { connected: true, engine: 'SQLite', version: rows[0].version };
}
