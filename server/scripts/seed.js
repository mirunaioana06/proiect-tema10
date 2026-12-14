// npm run seed            → populează o bază goală; refuză dacă există deja date
// npm run seed -- --reset → face o copie de siguranță, apoi șterge și repopulează
import { copyFileSync, existsSync, rmSync, statSync } from 'node:fs';
import { Op } from 'sequelize';
import { config } from '../src/config.js';
import { sequelize } from '../src/db.js';
import { initDb, Request, User } from '../src/models/index.js';
import { DEFAULT_DEMO_PASSWORD, DEMO_ACCOUNTS, runSeed } from '../src/seed/seedData.js';
import { statusCounts } from '../src/services/requestService.js';

const reset = process.argv.includes('--reset');

function backupDatabase() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  for (const suffix of ['', '-wal']) {
    const file = `${config.dbStorage}${suffix}`;
    if (existsSync(file) && statSync(file).size > 0) copyFileSync(file, `${file}.bak-${stamp}`);
  }
  console.log(`Copie de siguranță: ${config.dbStorage}.bak-${stamp}`);
}

async function hasData() {
  const tables = await sequelize.getQueryInterface().showAllTables();
  return tables.includes('users') && (await User.count()) > 0;
}

if (await hasData()) {
  if (!reset) {
    console.error('Baza conține deja date. Nu o suprascriu. Folosiți: npm run seed -- --reset (oprește serverul înainte).');
    process.exit(1);
  }
  backupDatabase();
}

await initDb({ reset: true });
rmSync(config.uploadDir, { recursive: true, force: true });

const started = Date.now();
const password = process.env.SEED_PASSWORD || DEFAULT_DEMO_PASSWORD;
const { requests } = await runSeed({ password });
const { counts, total } = await statusCounts();

console.log(`Seed terminat în ${((Date.now() - started) / 1000).toFixed(1)} s: ${requests} cereri.`);
console.table(counts);
const demoCount = await Request.count({ where: { title: { [Op.like]: '[DEMO]%' } } });
console.log(`Total: ${total}. Exemple [DEMO]: ${demoCount}`);
console.log('Conturi demo (parola din SEED_PASSWORD sau cea implicită din README):');
console.table(DEMO_ACCOUNTS.map(({ email, role }) => ({ email, role })));
if (!process.env.SEED_PASSWORD) console.log(`Parola implicită de demonstrație: ${DEFAULT_DEMO_PASSWORD}`);
await sequelize.close();
