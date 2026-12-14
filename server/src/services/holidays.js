// Integrarea externă: Nager.Date (sărbători legale). Trimitem DOAR anul și țara „RO”.
// Contract: GET {HOLIDAYS_API_URL}/PublicHolidays/{an}/RO → [{ date: "YYYY-MM-DD", localName, ... }]
import { config } from '../config.js';

const TIMEOUT_MS = 3000;
const cache = new Map(); // an → Set de date; păstrăm doar răspunsurile reușite

/** Data calendaristică din România (YYYY-MM-DD) pentru un moment dat. */
export function romanianDate(moment) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(moment);
}

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isWeekend(isoDate) {
  const day = new Date(`${isoDate}T12:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

/**
 * Funcție pură (testabilă fără rețea): prima zi lucrătoare DUPĂ data dată.
 * getHolidays(an) întoarce un Set cu sărbătorile anului; se cere și anul următor
 * dacă trecem de 31 decembrie.
 */
export async function firstWorkingDayAfter(isoDate, getHolidays) {
  let day = addDays(isoDate, 1);
  for (let i = 0; i < 30; i += 1) {
    const holidays = await getHolidays(Number(day.slice(0, 4)));
    if (!isWeekend(day) && !holidays.has(day)) return day;
    day = addDays(day, 1);
  }
  throw new Error('Nu am găsit o zi lucrătoare în 30 de zile.');
}

export async function fetchHolidays(year, baseUrl = config.holidaysApiUrl) {
  if (cache.has(`${baseUrl}|${year}`)) return cache.get(`${baseUrl}|${year}`);
  const response = await fetch(`${baseUrl}/PublicHolidays/${year}/RO`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`serviciul de sărbători a răspuns ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('format neașteptat');
  const dates = new Set(data.map((h) => h?.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
  cache.set(`${baseUrl}|${year}`, dates);
  return dates;
}

export function clearHolidayCache() {
  cache.clear();
}

/**
 * Data sugerată de ridicare sau null dacă serviciul nu e configurat ori nu răspunde.
 * Nu aruncă niciodată: aprobarea nu depinde de serviciul extern.
 */
export async function suggestPickupDate(approvedAt) {
  const baseUrl = config.holidaysApiUrl;
  if (!baseUrl) return null;
  try {
    return await firstWorkingDayAfter(romanianDate(approvedAt), (year) => fetchHolidays(year, baseUrl));
  } catch (err) {
    if (!config.isTest) console.warn(`[sărbători] estimare indisponibilă: ${err.name}`);
    return null;
  }
}
