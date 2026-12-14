import { Router } from 'express';
import { validateLogin } from '../domain/validation.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { User } from '../models/index.js';
import { DUMMY_HASH, verifyPassword } from '../security/passwords.js';

export const authRouter = Router();

// express-session folosește callback-uri; le transformăm în promisiuni ca să putem folosi await.
const regenerate = (req) => new Promise((resolve, reject) => {
  req.session.regenerate((err) => (err ? reject(err) : resolve()));
});
const destroy = (req) => new Promise((resolve, reject) => {
  req.session.destroy((err) => (err ? reject(err) : resolve()));
});

export const publicUser = (user) => ({
  id: user.id, email: user.email, displayName: user.displayName, role: user.role,
});

authRouter.post('/login', async (req, res) => {
  const { email, password } = validateLogin(req.body);
  const user = await User.scope('withHash').findOne({ where: { email } });
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    // Același mesaj pentru e-mail inexistent și parolă greșită.
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'E-mail sau parolă greșită.');
  }
  await regenerate(req); // id de sesiune nou după autentificare (previne fixarea sesiunii)
  req.session.userId = user.id;
  res.json({ user: publicUser(user) });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

authRouter.post('/logout', requireAuth, async (req, res) => {
  await destroy(req);
  res.clearCookie('sid');
  res.status(204).end();
});
