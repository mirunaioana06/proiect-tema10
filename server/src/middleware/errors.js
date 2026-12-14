// Format unic de eroare: { error: { code, message, details? } } (curs 09, slide-ul 18, adaptat).
// Nu trimitem niciodată stack trace, SQL sau căi interne către client.

export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function notFoundApi(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Resursa nu există.' } });
}

const MULTER_ERRORS = {
  LIMIT_FILE_SIZE: [413, 'FILE_TOO_LARGE', 'Fișierul depășește 2 MB.'],
  LIMIT_FILE_COUNT: [422, 'TOO_MANY_FILES', 'Trimiteți un singur fișier pe rând.'],
  LIMIT_UNEXPECTED_FILE: [422, 'UNEXPECTED_FIELD', 'Fișierul trebuie trimis în câmpul „file”.'],
};

// Transformă erorile cunoscute ale bibliotecilor în HttpError.
function toHttpError(err) {
  if (err instanceof HttpError) return err;
  if (err.type === 'entity.parse.failed') {
    return new HttpError(400, 'BAD_JSON', 'Corpul cererii nu este JSON valid.');
  }
  if (err.type === 'entity.too.large') {
    return new HttpError(413, 'BODY_TOO_LARGE', 'Corpul cererii este prea mare.');
  }
  if (err.name === 'MulterError') {
    const [status, code, message] = MULTER_ERRORS[err.code] || [422, 'UPLOAD_ERROR', 'Fișier invalid.'];
    return new HttpError(status, code, message);
  }
  if (err.name === 'SequelizeUniqueConstraintError') {
    return new HttpError(409, 'CONFLICT', 'Operația a fost deja înregistrată.');
  }
  if (err.name === 'SequelizeValidationError') {
    const details = err.errors.map((e) => ({ field: e.path, message: 'valoare invalidă' }));
    return new HttpError(422, 'VALIDATION_ERROR', 'Datele trimise nu sunt valide.', details);
  }
  return null;
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const httpError = toHttpError(err);
  if (httpError) {
    const body = { code: httpError.code, message: httpError.message };
    if (httpError.details) body.details = httpError.details;
    return res.status(httpError.status).json({ error: body });
  }
  // Jurnalizăm doar tipul erorii și ruta, nu corpul cererii (poate conține parole).
  // Mesajele erorilor SQL pot conține fragmente din datele trimise; pentru ele scriem doar codul.
  if (!process.env.JEST_WORKER_ID) {
    const detail = err.name?.startsWith('Sequelize') ? err.parent?.code || 'eroare SQL' : err.message;
    console.error(`[eroare] ${req.method} ${req.path}: ${err.name}: ${detail}`);
  }
  res.status(500).json({ error: { code: 'INTERNAL', message: 'A apărut o eroare pe server.' } });
}
