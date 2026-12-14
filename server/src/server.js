import { createApp } from './app.js';
import { config } from './config.js';
import { initDb } from './models/index.js';

// Creează doar tabelele care lipsesc; nu șterge date existente.
await initDb();

createApp().listen(config.port, () => {
  console.log(`Server pornit pe http://localhost:${config.port} (mod: ${config.env})`);
});
