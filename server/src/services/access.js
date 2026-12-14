// Autorizarea la nivel de obiect (pachetul SEC): rolul nu ajunge, verificăm și legătura cu cererea.
import { Op } from 'sequelize';
import { HttpError } from '../middleware/errors.js';
import { Assignment, Request } from '../models/index.js';

const notFound = () => new HttpError(404, 'NOT_FOUND', 'Cererea nu există.');

async function canSee(actor, request, transaction) {
  if (actor.role === 'ADMIN') return true;
  if (actor.role === 'APPLICANT') return request.applicantId === actor.id;
  // Evaluatorul vede cererile la care a fost repartizat pe ORICE etapă (inclusiv istoric).
  const count = await Assignment.count({ where: { requestId: request.id, reviewerId: actor.id }, transaction });
  return count > 0;
}

/**
 * Încarcă cererea doar dacă actorul are voie s-o vadă. Altfel 404, nu 403:
 * un solicitant curios nu află nici măcar că cererea cu acel id există (IDOR).
 */
export async function findVisibleRequest(actor, id, { transaction } = {}) {
  const request = await Request.findByPk(id, { transaction });
  if (!request || !(await canSee(actor, request, transaction))) throw notFound();
  return request;
}

/** Condiția WHERE pentru listă și total: aceleași drepturi ca la o singură cerere. */
export async function visibilityWhere(actor) {
  if (actor.role === 'ADMIN') return {};
  if (actor.role === 'APPLICANT') return { applicantId: actor.id };
  const rows = await Assignment.findAll({ where: { reviewerId: actor.id }, attributes: ['requestId'] });
  return { id: { [Op.in]: [...new Set(rows.map((row) => row.requestId))] } };
}
