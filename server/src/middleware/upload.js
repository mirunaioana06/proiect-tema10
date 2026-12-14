// Încărcarea fișierelor: completare cerută de proiect (cursul nu are o bibliotecă de upload).
// multer citește multipart/form-data; fișierul stă în memorie până verificăm accesul și tipul.
import multer from 'multer';
import path from 'node:path';
import { MAX_FILE_BYTES } from '../models/index.js';
import { HttpError } from './errors.js';

export const uploadSingleFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
}).single('file');

// Tipul declarat de browser se poate falsifica; de aceea verificăm și primii octeți (semnătura).
const ALLOWED_TYPES = [
  { mime: 'application/pdf', extensions: ['.pdf'], signature: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  { mime: 'image/png', extensions: ['.png'], signature: [0x89, 0x50, 0x4e, 0x47] },
  { mime: 'image/jpeg', extensions: ['.jpg', '.jpeg'], signature: [0xff, 0xd8, 0xff] },
];

function startsWith(buffer, signature) {
  return signature.every((byte, i) => buffer[i] === byte);
}

/** Întoarce { originalName, mimeType, buffer } sau aruncă 415/422. */
export function checkUploadedFile(file) {
  if (!file) throw new HttpError(422, 'FILE_REQUIRED', 'Alegeți un fișier.');
  const extension = path.extname(file.originalname).toLowerCase();
  const type = ALLOWED_TYPES.find((t) => t.mime === file.mimetype);
  if (!type || !type.extensions.includes(extension) || !startsWith(file.buffer, type.signature)) {
    throw new HttpError(415, 'UNSUPPORTED_FILE_TYPE', 'Sunt acceptate doar fișiere PDF, PNG sau JPEG.');
  }
  // Păstrăm numele original doar pentru afișare, fără separatori de cale.
  const originalName = path.basename(file.originalname).replace(/[^\w.\-() ăâîșțĂÂÎȘȚ]/g, '_').slice(0, 200);
  return { originalName, mimeType: type.mime, buffer: file.buffer };
}
