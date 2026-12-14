// Operațiile care schimbă o cerere. Fiecare rulează într-o singură tranzacție:
// citire → verificare reguli → scrieri → eveniment de audit → COMMIT (sau ROLLBACK la orice eroare).
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { sequelize } from '../db.js';
import { checkTransition, MIN_REASON_LENGTH } from '../domain/workflow.js';
import { HttpError } from '../middleware/errors.js';
import {
  Assignment, Attachment, Clarification, Decision, Request, User,
} from '../models/index.js';
import { findVisibleRequest } from './access.js';
import { suggestPickupDate } from './holidays.js';
import { recordAudit, recordRefusal } from './audit.js';

export const MAX_ATTACHMENTS = 5;

function currentAssignment(request, transaction) {
  if (!request.currentStage) return null;
  return Assignment.findOne({ where: { requestId: request.id, stage: request.currentStage }, transaction });
}

/**
 * Schelet comun pentru toate tranzițiile.
 * apply() face scrierile specifice acțiunii și întoarce detaliile pentru audit.
 */
async function runTransition({ actor, requestId, action, input = {}, now = new Date(), apply }) {
  try {
    return await sequelize.transaction(async (transaction) => {
      const request = await findVisibleRequest(actor, requestId, { transaction });
      const assignment = await currentAssignment(request, transaction);
      const verdict = checkTransition(action, { actor, request, assignment, input });
      if (!verdict.ok) throw new HttpError(verdict.httpStatus, verdict.code, verdict.message);

      const fromStatus = request.status;
      const stage = request.currentStage ?? verdict.stage;
      const details = apply ? await apply({ request, transaction, now, verdict }) : null;

      request.set({ status: verdict.status, currentStage: verdict.stage });
      await request.save({ transaction });
      await recordAudit({
        actor, requestId: request.id, action: verdict.auditAction, stage,
        fromStatus, toStatus: verdict.status, details, at: now,
      }, transaction);
      return request;
    });
  } catch (err) {
    if (err instanceof HttpError && (err.status === 403 || err.status === 409)) {
      await recordRefusal(actor, requestId, action, err.code, now);
    }
    throw err;
  }
}

export async function createRequest(actor, fields, { now = new Date() } = {}) {
  if (actor.role !== 'APPLICANT') {
    throw new HttpError(403, 'ROLE_FORBIDDEN', 'Doar solicitanții pot crea cereri.');
  }
  return sequelize.transaction(async (transaction) => {
    const request = await Request.create(
      { ...fields, applicantId: actor.id, status: 'CIORNA', createdAt: now },
      { transaction },
    );
    await recordAudit({
      actor, requestId: request.id, action: 'CERERE_CREATA', toStatus: 'CIORNA', at: now,
    }, transaction);
    return request;
  });
}

// Editarea scrie doar cele trei câmpuri editabile; deciziile și clarificările sunt în alte tabele (INV-3).
export function editRequest(actor, requestId, fields, options = {}) {
  return runTransition({
    actor, requestId, action: 'EDIT', ...options,
    apply: async ({ request }) => {
      request.set(fields);
      return { fields: Object.keys(fields) };
    },
  });
}

export async function addAttachment(actor, requestId, file, options = {}) {
  const storedName = `${randomUUID()}${path.extname(file.originalName).toLowerCase()}`;
  const filePath = path.join(config.uploadDir, storedName);
  try {
    return await runTransition({
      actor, requestId, action: 'ADD_ATTACHMENT', ...options,
      apply: async ({ request, transaction, now }) => {
        const count = await Attachment.count({ where: { requestId: request.id }, transaction });
        if (count >= MAX_ATTACHMENTS) {
          throw new HttpError(422, 'TOO_MANY_FILES', `Sunt permise cel mult ${MAX_ATTACHMENTS} atașamente.`);
        }
        await mkdir(config.uploadDir, { recursive: true });
        await writeFile(filePath, file.buffer);
        const attachment = await Attachment.create({
          requestId: request.id, uploadedById: actor.id, originalName: file.originalName,
          storedName, mimeType: file.mimeType, sizeBytes: file.buffer.length, createdAt: now,
        }, { transaction });
        return { attachmentId: attachment.id };
      },
    });
  } catch (err) {
    await unlink(filePath).catch(() => {}); // dacă tranzacția a eșuat, nu lăsăm fișiere orfane
    throw err;
  }
}

export function submitRequest(actor, requestId, options = {}) {
  return runTransition({
    actor, requestId, action: 'SUBMIT', ...options,
    apply: async ({ request, transaction, now }) => {
      const attachments = await Attachment.count({ where: { requestId: request.id }, transaction });
      const problems = [];
      if (request.details.trim().length < MIN_REASON_LENGTH) {
        problems.push({ field: 'details', message: `completați detaliile (minimum ${MIN_REASON_LENGTH} caractere)` });
      }
      if (attachments === 0) problems.push({ field: 'attachments', message: 'atașați cel puțin un document' });
      if (problems.length) {
        throw new HttpError(422, 'INCOMPLETE', 'Cererea nu este completă.', problems);
      }
      request.set({ submittedAt: now });
      return null;
    },
  });
}

export function assignReviewer(actor, requestId, { stage, reviewerId }, options = {}) {
  return runTransition({
    actor, requestId, action: 'ASSIGN', input: { stage }, ...options,
    apply: async ({ request, transaction, now }) => {
      const reviewer = await User.findByPk(reviewerId, { transaction });
      if (!reviewer || reviewer.role !== 'REVIEWER') {
        throw new HttpError(422, 'INVALID_REVIEWER', 'Utilizatorul ales nu este evaluator.');
      }
      const assignment = await Assignment.create({
        requestId: request.id, stage: request.currentStage, reviewerId, assignedById: actor.id, createdAt: now,
      }, { transaction });
      return { assignmentId: assignment.id, reviewerId };
    },
  });
}

export function requestClarification(actor, requestId, { stage, question }, options = {}) {
  return runTransition({
    actor, requestId, action: 'REQUEST_CLARIFICATION', input: { stage, question }, ...options,
    apply: async ({ request, transaction, now }) => {
      const clarification = await Clarification.create({
        requestId: request.id, stage: request.currentStage, askedById: actor.id,
        question: question.trim(), createdAt: now,
      }, { transaction });
      return { clarificationId: clarification.id };
    },
  });
}

export function answerClarification(actor, requestId, clarificationId, { answer }, options = {}) {
  return runTransition({
    actor, requestId, action: 'ANSWER_CLARIFICATION', input: { answer }, ...options,
    apply: async ({ request, transaction, now }) => {
      // Clarificarea trebuie să aparțină cererii din URL.
      const clarification = await Clarification.findOne({
        where: { id: clarificationId, requestId: request.id }, transaction,
      });
      if (!clarification) throw new HttpError(404, 'NOT_FOUND', 'Clarificarea nu există.');
      if (clarification.answer !== null) {
        throw new HttpError(409, 'ALREADY_ANSWERED', 'Clarificarea are deja un răspuns.');
      }
      await clarification.update(
        { answer: answer.trim(), answeredAt: now, answeredById: actor.id },
        { transaction },
      );
      return { clarificationId: clarification.id };
    },
  });
}

export async function decide(actor, requestId, input, options = {}) {
  const request = await recordDecision(actor, requestId, input, options);
  if (request.status === 'APROBATA') {
    // După COMMIT, în afara tranzacției: dacă serviciul extern cade, aprobarea rămâne valabilă.
    const pickup = await suggestPickupDate(request.decidedAt);
    if (pickup) await Request.update({ suggestedPickupDate: pickup }, { where: { id: request.id } });
  }
  return request;
}

function recordDecision(actor, requestId, { stage, outcome, reason }, options = {}) {
  return runTransition({
    actor, requestId, action: 'DECIDE', input: { stage, outcome, reason }, ...options,
    apply: async ({ request, transaction, now, verdict }) => {
      // UNIQUE(requestId, stage) oprește în baza de date o a doua decizie pe aceeași etapă.
      const decision = await Decision.create({
        requestId: request.id, stage: request.currentStage, reviewerId: actor.id,
        outcome, reason: reason.trim(), createdAt: now,
      }, { transaction });
      if (['APROBATA', 'RESPINSA'].includes(verdict.status)) request.set({ decidedAt: now });
      return { decisionId: decision.id, outcome };
    },
  });
}
