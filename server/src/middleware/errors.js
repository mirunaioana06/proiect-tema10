// Format unic de eroare: { error: { code, message, details? } } (curs 09, slide-ul 18, adaptat).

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

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    const body = { code: err.code, message: err.message };
    if (err.details) body.details = err.details;
    return res.status(err.status).json({ error: body });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Corpul cererii nu este JSON valid.' } });
  }
  // Jurnalizăm doar tipul erorii și ruta, nu corpul cererii (poate conține parole).
  console.error(`[eroare] ${req.method} ${req.originalUrl}: ${err.name}: ${err.message}`);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'A apărut o eroare pe server.' } });
}
