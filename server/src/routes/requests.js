import { Router } from 'express';
import {
  parseId, parseListQuery, parseReviewerId, validateActionBody, validateRequestFields,
} from '../domain/validation.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { checkUploadedFile, uploadSingleFile } from '../middleware/upload.js';
import { getTimeline } from '../services/audit.js';
import {
  getAttachmentFile, getAuditRequest, getRequestDetail, listRequests,
} from '../services/requestService.js';
import * as workflow from '../services/workflowService.js';

export const requestsRouter = Router();
requestsRouter.use(requireAuth);

const APPLICANT = requireRole('APPLICANT');
const REVIEWER = requireRole('REVIEWER');
const ADMIN = requireRole('ADMIN');

// Răspunsul după o modificare: detaliul complet, recitit din baza de date.
async function sendDetail(res, actor, id, status = 200) {
  res.status(status).json(await getRequestDetail(actor, id));
}

requestsRouter.get('/', async (req, res) => {
  const result = await listRequests(req.user, parseListQuery(req.query));
  res.set('X-Total-Count', String(result.total));
  res.json(result);
});

requestsRouter.post('/', APPLICANT, async (req, res) => {
  const request = await workflow.createRequest(req.user, validateRequestFields(req.body));
  res.location(`/api/requests/${request.id}`);
  await sendDetail(res, req.user, request.id, 201);
});

requestsRouter.get('/:id', async (req, res) => {
  await sendDetail(res, req.user, parseId(req.params.id));
});

requestsRouter.put('/:id', APPLICANT, async (req, res) => {
  const id = parseId(req.params.id);
  await workflow.editRequest(req.user, id, validateRequestFields(req.body));
  await sendDetail(res, req.user, id);
});

requestsRouter.post('/:id/attachments', APPLICANT, uploadSingleFile, async (req, res) => {
  const id = parseId(req.params.id);
  await workflow.addAttachment(req.user, id, checkUploadedFile(req.file));
  await sendDetail(res, req.user, id, 201);
});

requestsRouter.get('/:id/attachments/:attachmentId', async (req, res, next) => {
  const file = await getAttachmentFile(req.user, parseId(req.params.id), parseId(req.params.attachmentId));
  res.set('X-Content-Type-Options', 'nosniff');
  res.type(file.mimeType);
  res.download(file.filePath, file.originalName, (err) => {
    if (err && !res.headersSent) next(new HttpError(404, 'NOT_FOUND', 'Fișierul nu mai este disponibil.'));
  });
});

requestsRouter.post('/:id/submission', APPLICANT, async (req, res) => {
  const id = parseId(req.params.id);
  validateActionBody(req.body, []);
  await workflow.submitRequest(req.user, id);
  await sendDetail(res, req.user, id);
});

requestsRouter.post('/:id/assignments', ADMIN, async (req, res) => {
  const id = parseId(req.params.id);
  const body = validateActionBody(req.body, ['stage', 'reviewerId']);
  await workflow.assignReviewer(req.user, id, { stage: body.stage, reviewerId: parseReviewerId(body.reviewerId) });
  await sendDetail(res, req.user, id, 201);
});

requestsRouter.post('/:id/clarifications', REVIEWER, async (req, res) => {
  const id = parseId(req.params.id);
  const body = validateActionBody(req.body, ['stage', 'question']);
  await workflow.requestClarification(req.user, id, body);
  await sendDetail(res, req.user, id, 201);
});

requestsRouter.put('/:id/clarifications/:clarificationId', APPLICANT, async (req, res) => {
  const id = parseId(req.params.id);
  const body = validateActionBody(req.body, ['answer']);
  await workflow.answerClarification(req.user, id, parseId(req.params.clarificationId), body);
  await sendDetail(res, req.user, id);
});

requestsRouter.post('/:id/decisions', REVIEWER, async (req, res) => {
  const id = parseId(req.params.id);
  const body = validateActionBody(req.body, ['stage', 'outcome', 'reason']);
  await workflow.decide(req.user, id, body);
  await sendDetail(res, req.user, id, 201);
});

// Jurnalul se citește doar de administrator. Nu există rute de modificare sau ștergere.
requestsRouter.get('/:id/audit', ADMIN, async (req, res) => {
  const request = await getAuditRequest(parseId(req.params.id));
  res.json({ requestId: request.id, events: await getTimeline(request.id) });
});
