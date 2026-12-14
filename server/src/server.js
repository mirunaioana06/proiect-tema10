import { createApp } from './app.js';
import { config } from './config.js';
import { sequelize } from './db.js';

await sequelize.authenticate();

createApp().listen(config.port, () => {
  console.log(`Server pornit pe http://localhost:${config.port} (mod: ${config.env})`);
});
