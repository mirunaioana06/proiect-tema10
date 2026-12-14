import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import session from 'express-session';
import { config } from './config.js';
import { errorHandler, notFoundApi } from './middleware/errors.js';
import { reportsRouter, usersRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { requestsRouter } from './routes/requests.js';

// Jurnal minim: metodă, cale (fără query), cod, durată. Fără corpuri, cookie-uri sau parole.
function logRequests(req, res, next) {
  const start = Date.now();
  const urlPath = req.originalUrl.split('?')[0]; // calea completă, înainte ca routerele s-o scurteze
  res.on('finish', () => console.log(`${req.method} ${urlPath} ${res.statusCode} ${Date.now() - start}ms`));
  next();
}

// Antete de securitate scrise manual (fără helmet): puține, fiecare cu un rost explicabil.
function securityHeaders(req, res, next) {
  res.set({
    // Pagina poate încărca scripturi, stiluri și conexiuni doar de pe propria origine.
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff', // browserul nu „ghicește” alt tip de fișier
    'X-Frame-Options': 'DENY', // aplicația nu poate fi încadrată într-un iframe străin
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
  });
  // Răspunsurile API conțin date personale (sintetice): nu se păstrează în cache.
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (!config.isTest) app.use(logRequests);
  app.use(securityHeaders);
  app.use(express.json({ limit: '100kb' }));

  // Sesiune pe server, identificată printr-un cookie (curs 08, slide-urile 28–29).
  app.use(session({
    name: 'sid',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true, // JavaScript-ul din pagină nu poate citi cookie-ul
      sameSite: 'lax', // nu se trimite la POST-uri venite de pe alte site-uri
      secure: config.cookieSecure,
      maxAge: 2 * 60 * 60 * 1000,
    },
  }));

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/requests', requestsRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api', notFoundApi);

  // În producție, Express servește și SPA-ul: o singură origine, deci fără CORS.
  if (existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist));
    app.get('/{*splat}', (req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
