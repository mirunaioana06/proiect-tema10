import { createApp } from './app.js';
import { config } from './config.js';
import { initDb } from './models/index.js';

// Creează doar tabelele care lipsesc; nu șterge date existente.
await initDb();

// În Express 5, o eroare la pornire (de ex. port ocupat) ajunge ca argument în callback.
createApp().listen(config.port, (err) => {
  if (err) {
    console.error(`Serverul nu a putut porni pe portul ${config.port}: ${err.code || err.message}`);
    process.exit(1);
  }
  console.log(`Server pornit pe http://localhost:${config.port} (mod: ${config.env})`);
});
