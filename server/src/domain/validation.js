// Validarea formei datelor primite de la client. Regulile de stare sunt în workflow.js.
import { HttpError } from '../middleware/errors.js';
import { PURPOSES, STAGES, STATUSES } from './workflow.js';

const LIST_SORTS = ['createdAt', '-createdAt', 'submittedAt', '-submittedAt'];

function invalid(details, status = 422) {
  const message = status === 400 ? 'Parametri invalizi.' : 'Datele trimise nu sunt valide.';
  return new HttpError(status, status === 400 ? 'BAD_REQUEST' : 'VALIDATION_ERROR', message, details);
}

// Acceptăm numai câmpurile cunoscute: status, rol, proprietar sau etapă nu pot fi trimise.
function rejectUnknownFields(body, allowed) {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) {
    throw invalid(unknown.map((field) => ({ field, message: 'câmp nepermis' })));
  }
}

function asObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw invalid([{ field: 'body', message: 'se așteaptă un obiect JSON' }]);
  }
  return body;
}

export function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1 || String(id) !== String(value)) {
    throw new HttpError(400, 'INVALID_ID', 'Identificator invalid.');
  }
  return id;
}

export function validateRequestFields(rawBody) {
  const body = asObject(rawBody);
  rejectUnknownFields(body, ['title', 'purpose', 'details']);
  const errors = [];
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const details = body.details === undefined ? '' : body.details;
  if (title.length < 5 || title.length > 120) errors.push({ field: 'title', message: 'între 5 și 120 de caractere' });
  if (!PURPOSES.includes(body.purpose)) errors.push({ field: 'purpose', message: `una dintre ${PURPOSES.join(', ')}` });
  if (typeof details !== 'string' || details.length > 2000) errors.push({ field: 'details', message: 'text de cel mult 2000 de caractere' });
  if (errors.length) throw invalid(errors);
  return { title, purpose: body.purpose, details: details.trim() };
}

// Caractere de control (inclusiv NUL). Constatare ZAP: un NUL în e-mail tăia interogarea SQLite → 500.
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function validateLogin(rawBody) {
  const body = asObject(rawBody);
  if (typeof body.email !== 'string' || typeof body.password !== 'string' || !body.email || !body.password) {
    throw invalid([{ field: 'email/password', message: 'obligatorii' }], 400);
  }
  // Limite de bun-simț: 254 = lungimea maximă a unei adrese de e-mail; parola nu trece de 200.
  if (body.email.length > 254 || body.password.length > 200
    || CONTROL_CHARS.test(body.email) || body.password.includes('\u0000')) {
    throw invalid([{ field: 'email/password', message: 'format invalid' }], 400);
  }
  return { email: body.email.trim().toLowerCase(), password: body.password };
}

// Pentru acțiuni de flux: verificăm doar tipurile și câmpurile permise; conținutul îl verifică workflow.js.
export function validateActionBody(rawBody, allowed) {
  const body = asObject(rawBody ?? {});
  rejectUnknownFields(body, allowed);
  for (const key of allowed) {
    if (body[key] !== undefined && typeof body[key] !== 'string' && key !== 'reviewerId') {
      throw invalid([{ field: key, message: 'trebuie să fie text' }]);
    }
  }
  if (body.stage !== undefined && !STAGES.includes(body.stage)) {
    throw invalid([{ field: 'stage', message: `una dintre ${STAGES.join(', ')}` }]);
  }
  return body;
}

function parseIntParam(value, name, { min, max, fallback }, errors) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    errors.push({ field: name, message: `număr întreg între ${min} și ${max}` });
  }
  return n;
}

export function parseListQuery(query) {
  const errors = [];
  const unknown = Object.keys(query).filter((k) => !['status', 'sort', 'limit', 'offset'].includes(k));
  unknown.forEach((field) => errors.push({ field, message: 'parametru necunoscut' }));
  if (query.status !== undefined && !STATUSES.includes(query.status)) {
    errors.push({ field: 'status', message: `una dintre ${STATUSES.join(', ')}` });
  }
  const sort = query.sort ?? '-createdAt';
  if (!LIST_SORTS.includes(sort)) errors.push({ field: 'sort', message: `una dintre ${LIST_SORTS.join(', ')}` });
  const limit = parseIntParam(query.limit, 'limit', { min: 1, max: 100, fallback: 20 }, errors);
  const offset = parseIntParam(query.offset, 'offset', { min: 0, max: 1_000_000, fallback: 0 }, errors);
  if (errors.length) throw invalid(errors, 400);
  return { status: query.status, sort, limit, offset };
}

export function parseRoleQuery(query) {
  if (query.role !== 'REVIEWER') {
    throw invalid([{ field: 'role', message: 'momentan doar REVIEWER' }], 400);
  }
  return query.role;
}

export function parseReviewerId(value) {
  if (!Number.isInteger(value) || value < 1) {
    throw invalid([{ field: 'reviewerId', message: 'identificator numeric al evaluatorului' }]);
  }
  return value;
}
