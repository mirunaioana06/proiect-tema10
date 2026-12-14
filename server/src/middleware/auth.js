import { User } from '../models/index.js';
import { HttpError } from './errors.js';

// Sesiunea păstrează doar id-ul. Rolul se citește din baza de date la fiecare cerere,
// deci nu poate fi schimbat din client.
export async function requireAuth(req, res, next) {
  const userId = req.session?.userId;
  const user = userId ? await User.findByPk(userId) : null;
  if (!user) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Trebuie să vă autentificați.');
  }
  req.user = { id: user.id, role: user.role, displayName: user.displayName, email: user.email };
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      throw new HttpError(403, 'ROLE_FORBIDDEN', 'Rolul dumneavoastră nu permite această operație.');
    }
    next();
  };
}
