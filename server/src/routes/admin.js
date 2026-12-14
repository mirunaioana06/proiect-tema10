import { Router } from 'express';
import { parseRoleQuery } from '../domain/validation.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { listReviewers, statusCounts } from '../services/requestService.js';

const adminOnly = [requireAuth, requireRole('ADMIN')];

// Lista evaluatorilor pentru repartizare: doar id și nume, fără e-mail sau hash.
export const usersRouter = Router();
usersRouter.get('/', adminOnly, async (req, res) => {
  parseRoleQuery(req.query);
  res.json({ items: await listReviewers() });
});

export const reportsRouter = Router();
reportsRouter.get('/status-counts', adminOnly, async (req, res) => {
  res.json(await statusCounts());
});
