// Verificarea SEPARATĂ a integrării reale (rețea). Nu face parte din testele automate.
// Rulare: npm run check:holidays
import { config } from '../src/config.js';
import { fetchHolidays, firstWorkingDayAfter, romanianDate } from '../src/services/holidays.js';

const url = config.holidaysApiUrl;
const today = romanianDate(new Date());
const year = Number(today.slice(0, 4));
console.log(`Serviciu: ${url} (se trimit doar anul și „RO”)`);
for (const y of [year, year + 1]) {
  const dates = await fetchHolidays(y, url);
  console.log(`${y}: ${dates.size} zile de sărbătoare, de ex. ${[...dates].slice(0, 3).join(', ')}`);
}
const next = await firstWorkingDayAfter(today, (y) => fetchHolidays(y, url));
console.log(`Prima zi lucrătoare după ${today}: ${next}`);
