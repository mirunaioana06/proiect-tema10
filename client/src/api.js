// Un singur loc pentru fetch: format comun al erorilor și detectarea sesiunii expirate.
const UNAVAILABLE = 'Serverul nu răspunde. Încercați din nou peste câteva momente.';

export class ApiError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * @param {string} path calea după /api, de ex. '/requests?limit=20'
 * @param {{method?: string, body?: object, form?: FormData}} options
 */
export async function api(path, { method = 'GET', body, form } = {}) {
  const init = { method, credentials: 'same-origin', headers: {} };
  if (form) init.body = form; // browserul pune singur Content-Type multipart
  else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, 'NETWORK', UNAVAILABLE);
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (response.ok) return data;

  const error = data?.error;
  if (response.status === 401 && path !== '/auth/login' && path !== '/auth/me') {
    // Sesiunea a expirat în timp ce utilizatorul lucra: App afișează din nou autentificarea.
    window.dispatchEvent(new Event('session-expired'));
  }
  if (!error) throw new ApiError(response.status, 'UNAVAILABLE', UNAVAILABLE);
  throw new ApiError(response.status, error.code, friendlyMessage(response.status, error.message), error.details);
}

function friendlyMessage(status, message) {
  if (status === 404) return 'Elementul nu există sau nu aveți acces la el.';
  if (status === 403) return `Acces refuzat: ${message}`;
  return message;
}

export const attachmentUrl = (requestId, attachmentId) => `/api/requests/${requestId}/attachments/${attachmentId}`;
