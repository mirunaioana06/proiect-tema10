import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

// scrypt este inclus în Node (fără dependență) și e conceput să fie lent și costisitor
// în memorie, deci ghicirea parolelor dintr-un hash furat durează mult.
const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length);
  // Comparare în timp constant: nu dezvăluie prin durată câte caractere se potrivesc.
  return timingSafeEqual(actual, expected);
}

// Hash pentru un utilizator inexistent: login-ul face același calcul, deci durata
// răspunsului nu arată dacă e-mailul există.
export const DUMMY_HASH = `scrypt$${'00'.repeat(16)}$${'00'.repeat(KEY_LENGTH)}`;
