// Operații de citire: listă, detaliu, fișiere, rapoarte.
import path from 'node:path';
import { config } from '../config.js';
import { sequelize } from '../db.js';
import { STATUSES } from '../domain/workflow.js';
import { HttpError } from '../middleware/errors.js';
import {
  Assignment, Attachment, Clarification, Decision, Request, User,
} from '../models/index.js';
import { findVisibleRequest, visibilityWhere } from './access.js';

const PERSON = ['id', 'displayName'];

function summary(request) {
  return {
    id: request.id,
    title: request.title,
    purpose: request.purpose,
    status: request.status,
    currentStage: request.currentStage,
    createdAt: request.createdAt,
    submittedAt: request.submittedAt,
    decidedAt: request.decidedAt,
    applicant: request.applicant
      ? { id: request.applicant.id, displayName: request.applicant.displayName }
      : { id: request.applicantId },
  };
}

/** Filtrare, sortare și paginare în baza de date (curs 09, slide-urile 14 și 16). */
export async function listRequests(actor, { status, sort, limit, offset }) {
  const where = await visibilityWhere(actor);
  if (status) where.status = status;
  const field = sort.replace('-', '');
  const direction = sort.startsWith('-') ? 'DESC' : 'ASC';
  // Al doilea criteriu (id) dă o ordine stabilă când două cereri au aceeași dată.
  const { rows, count } = await Request.findAndCountAll({
    where,
    order: [[field, direction], ['id', direction]],
    limit,
    offset,
    include: [{ model: User, as: 'applicant', attributes: PERSON }],
  });
  return { items: rows.map(summary), total: count, limit, offset };
}

export async function getRequestDetail(actor, id) {
  const request = await findVisibleRequest(actor, id);
  const [attachments, assignments, clarifications, decisions] = await Promise.all([
    Attachment.findAll({ where: { requestId: id }, order: [['id', 'ASC']] }),
    Assignment.findAll({ where: { requestId: id }, order: [['id', 'ASC']], include: [{ model: User, as: 'reviewer', attributes: PERSON }] }),
    Clarification.findAll({ where: { requestId: id }, order: [['id', 'ASC']] }),
    Decision.findAll({ where: { requestId: id }, order: [['id', 'ASC']], include: [{ model: User, as: 'reviewer', attributes: PERSON }] }),
  ]);
  const applicant = await User.findByPk(request.applicantId, { attributes: PERSON });
  return {
    ...summary({ ...request.get(), applicant }),
    details: request.details,
    suggestedPickupDate: request.suggestedPickupDate,
    // Nu expunem numele intern al fișierului (storedName) și nici calea pe disc.
    attachments: attachments.map((a) => ({
      id: a.id, originalName: a.originalName, mimeType: a.mimeType, sizeBytes: a.sizeBytes, createdAt: a.createdAt,
    })),
    assignments: assignments.map((a) => ({
      id: a.id, stage: a.stage, reviewer: a.reviewer, createdAt: a.createdAt,
    })),
    clarifications: clarifications.map((c) => ({
      id: c.id, stage: c.stage, question: c.question, answer: c.answer, createdAt: c.createdAt, answeredAt: c.answeredAt,
    })),
    decisions: decisions.map((d) => ({
      id: d.id, stage: d.stage, outcome: d.outcome, reason: d.reason, reviewer: d.reviewer, createdAt: d.createdAt,
    })),
  };
}

/** Fișierul se caută ÎN cererea vizibilă: un atașament al altei cereri dă 404. */
export async function getAttachmentFile(actor, requestId, attachmentId) {
  await findVisibleRequest(actor, requestId);
  const attachment = await Attachment.findOne({ where: { id: attachmentId, requestId } });
  if (!attachment) throw new HttpError(404, 'NOT_FOUND', 'Atașamentul nu există.');
  return {
    filePath: path.join(config.uploadDir, attachment.storedName),
    originalName: attachment.originalName,
    mimeType: attachment.mimeType,
  };
}

export async function getAuditRequest(id) {
  const request = await Request.findByPk(id);
  if (!request) throw new HttpError(404, 'NOT_FOUND', 'Cererea nu există.');
  return request;
}

export async function statusCounts() {
  const rows = await Request.findAll({
    attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
    group: ['status'],
    raw: true,
  });
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const row of rows) counts[row.status] = Number(row.count);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return { counts, total };
}

export async function listReviewers() {
  const users = await User.findAll({ where: { role: 'REVIEWER' }, attributes: PERSON, order: [['displayName', 'ASC']] });
  return users.map((u) => ({ id: u.id, displayName: u.displayName }));
}
