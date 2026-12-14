const UNAVAILABLE = 'Serverul nu răspunde. Încercați din nou peste câteva momente.';

// Un singur loc pentru apelurile fetch: aici tratăm uniform erorile JSON ale serverului.
export async function apiGet(path) {
  let response;
  try {
    response = await fetch(`/api${path}`, { credentials: 'same-origin' });
  } catch {
    throw new Error(UNAVAILABLE); // rețea căzută
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    // 502/503/504 vin de la proxy, când Express este oprit; nu au corp JSON.
    throw new Error(body?.error?.message || UNAVAILABLE);
  }
  return body;
}
