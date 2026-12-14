import { Router } from 'express';
import { databaseInfo } from '../db.js';

export const healthRouter = Router();

// Express 5 trimite automat erorile din funcțiile async către handler-ul de erori.
healthRouter.get('/', async (req, res) => {
  const database = await databaseInfo();
  res.json({ status: 'ok', database, time: new Date().toISOString() });
});
