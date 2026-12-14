# Arhitectură (actualizată la M2)

## 1. Schiță și structura codului

```
Browser (React SPA, Vite)                  ← în M2 doar pagina de stare din M1
   │  fetch('/api/...', cookie „sid”)
   ▼
Express  server/src/app.js  (createApp — fără listen, ca Supertest să o poată testa)
   ├─ middleware/   express.json → express-session → requireAuth → requireRole → upload (multer)
   ├─ routes/       requests.js, auth.js, admin.js, health.js   — validează forma datelor
   ├─ domain/       workflow.js (regulile, funcție pură), validation.js
   ├─ services/     workflowService.js (tranzacții + audit), requestService.js (citiri),
   │                access.js (autorizare pe obiect), audit.js (jurnal)
   ├─ models/       index.js — modele Sequelize, asocieri, hook-uri, triggere
   ├─ security/     passwords.js (scrypt)
   └─ seed/         seedData.js (date sintetice prin aceleași servicii)
server/src/server.js   pornește serverul (initDb + listen)
server/scripts/        seed.js (CLI cu protecție), demo-m2.js (demonstrație prin API)
SQLite: server/data/app.sqlite (dezvoltare) · %TEMP%\aprobari-test-<pid>.sqlite (teste)
Fișiere: server/uploads/ (nu este servit static)
```

### Drumul unei cereri: aprobarea unei etape
1. `POST /api/requests/42/decisions` cu `{stage, outcome, reason}` și cookie-ul `sid`.
2. `requireAuth` găsește `userId` în sesiune și încarcă utilizatorul din baza de date, deci rolul vine **din baza de date**. `requireRole('REVIEWER')` oprește administratorii și solicitanții (403).
3. `routes/requests.js` → `parseId`, `validateActionBody(body, ['stage','outcome','reason'])`: orice alt câmp → 422.
4. `workflowService.decide()` → `runTransition()` deschide `sequelize.transaction`:
   - `findVisibleRequest(actor, 42)`: un evaluator fără nicio repartizare pe cerere primește 404;
   - citește repartizarea pentru **etapa curentă**;
   - `checkTransition('DECIDE', {...})` în `domain/workflow.js` întoarce starea următoare sau refuzul;
   - `Decision.create` (UNIQUE pe `requestId, stage`), apoi `request.save`, apoi `AuditEvent.create`, toate cu `{ transaction }`;
   - `COMMIT`. La orice excepție: `ROLLBACK`.
5. Ruta recitește detaliul și răspunde 201.

## 2. Schema relațională (implementată în `models/index.js`)

| Tabel | Coloane principale | Constrângeri |
|---|---|---|
| `users` | email, passwordHash, displayName, role | email `UNIQUE NOT NULL` + `isEmail`; role ∈ 3 roluri (validare model); hash exclus implicit (`defaultScope`) |
| `requests` | applicantId → users, title, purpose, details, status, currentStage, submittedAt, decidedAt, suggestedPickupDate | FK `RESTRICT`; title 5–120; purpose/status/currentStage ∈ liste; index `(status, createdAt)`, `(applicantId)` |
| `attachments` | requestId, uploadedById, originalName, storedName, mimeType, sizeBytes | storedName `UNIQUE`; sizeBytes 1..2 MB |
| `assignments` | requestId, stage, reviewerId, assignedById | `UNIQUE(requestId, stage)` |
| `clarifications` | requestId, stage, askedById, question, answer, answeredAt, answeredById | FK-uri |
| `decisions` | requestId, stage, reviewerId, outcome, reason | `UNIQUE(requestId, stage)` (INV-2); hook-uri + triggere: fără UPDATE/DELETE |
| `audit_events` | at, actorId, actorRole, action, entityType, entityId, stage, fromStatus, toStatus, outcome, details | fără timestamps automate; hook-uri + triggere: fără UPDATE/DELETE (INV-6); index `(entityType, entityId, id)` |

Note de implementare:
- În SQLite, listele de valori (rol, stare, etapă) sunt verificate de **validarea modelului** Sequelize (`isIn`), nu prin `CHECK` în baza de date. Doar serverul scrie aceste coloane, iar clientul nu le poate trimite. Limita este documentată.
- Cheile străine sunt active (Sequelize rulează `PRAGMA foreign_keys = ON` pentru SQLite).
- `initDb()` creează doar tabelele lipsă, deci nu șterge date. `initDb({reset:true})` este folosit doar de teste și de `seed --reset`, care face mai întâi o copie de siguranță.
- Modul WAL și tranzacțiile `IMMEDIATE` (`db.js`): o tranzacție ia blocarea de scriere de la început, deci două decizii simultane se execută una după alta. Testul „cinci trimiteri simultane” arată că exact una reușește.

## 3. Contractul API (implementat și testat)

Toate erorile au forma `{"error":{"code","message","details?"}}`. Codurile HTTP:

| Cod | Sens în proiect | Exemple de `code` |
|---|---|---|
| 400 | parametri sau JSON invalizi | `BAD_REQUEST`, `BAD_JSON`, `INVALID_ID` |
| 401 | fără sesiune / autentificare eșuată | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| 403 | autentificat, vede obiectul, dar nu are dreptul la operație | `ROLE_FORBIDDEN`, `NOT_OWNER`, `NOT_ASSIGNED` |
| 404 | nu există **sau** nu e vizibil actorului | `NOT_FOUND` |
| 409 | conflict cu starea curentă | `INVALID_STATE`, `FINAL_STATE`, `STAGE_MISMATCH`, `ALREADY_ANSWERED`, `CONFLICT` |
| 413 / 415 | fișier prea mare / tip nepermis | `FILE_TOO_LARGE`, `BODY_TOO_LARGE`, `UNSUPPORTED_FILE_TYPE` |
| 422 | date invalide | `VALIDATION_ERROR`, `INCOMPLETE`, `REASON_REQUIRED`, `INVALID_REVIEWER`, `TOO_MANY_FILES` |
| 500 | eroare neprevăzută (mesaj generic) | `INTERNAL` |

| Metodă | Cale | Roluri | Date | Succes | Erori testate |
|---|---|---|---|---|---|
| GET | `/api/health` | public | — | 200 | — |
| POST | `/api/auth/login` | public | `{email, password}` | 200 `{user}` + cookie | 400, 401 |
| GET | `/api/auth/me` | autentificat | — | 200 `{user}` | 401 |
| POST | `/api/auth/logout` | autentificat | — | 204 | 401 |
| GET | `/api/requests` | toți (vizibilitate pe rol) | `status`, `sort` ∈ {`createdAt`,`-createdAt`,`submittedAt`,`-submittedAt`}, `limit` 1–100 (20), `offset` ≥0 (0) | 200 `{items,total,limit,offset}` + `X-Total-Count` | 400, 401 |
| POST | `/api/requests` | APPLICANT | `{title, purpose, details?}` | 201 + `Location` | 403, 422 |
| GET | `/api/requests/:id` | proprietar / evaluator repartizat (orice etapă) / ADMIN | — | 200 detaliu | 400, 404 |
| PUT | `/api/requests/:id` | APPLICANT proprietar | `{title, purpose, details?}` | 200 | 403, 404, 409, 422 |
| POST | `/api/requests/:id/attachments` | APPLICANT proprietar | multipart, câmpul `file` | 201 | 404, 409, 413, 415, 422 |
| GET | `/api/requests/:id/attachments/:attachmentId` | ca la GET cerere | — | 200 fișier, `Content-Disposition: attachment`, `nosniff` | 404 |
| POST | `/api/requests/:id/submission` | APPLICANT proprietar | `{}` | 200 | 404, 409, 422 |
| GET | `/api/users?role=REVIEWER` | ADMIN | — | 200 `{items:[{id,displayName}]}` | 400, 403 |
| POST | `/api/requests/:id/assignments` | ADMIN | `{stage, reviewerId}` | 201 | 403, 404, 409, 422 |
| POST | `/api/requests/:id/clarifications` | REVIEWER desemnat | `{stage, question}` | 201 | 403, 404, 409, 422 |
| PUT | `/api/requests/:id/clarifications/:clarificationId` | APPLICANT proprietar | `{answer}` | 200 | 404 (inclusiv clarificarea altei cereri), 409, 422 |
| POST | `/api/requests/:id/decisions` | REVIEWER desemnat | `{stage, outcome: APROBAT\|RESPINS, reason ≥10}` | 201 | 403, 404, 409, 422 |
| GET | `/api/requests/:id/audit` | ADMIN | — | 200 `{requestId, events}` | 401, 403, 404 |
| GET | `/api/reports/status-counts` | ADMIN | — | 200 `{counts, total}` | 401, 403 |

**Corespondența cu rutele orientative din cerința M2.** Contractul era deja stabilit în M1, deci l-am păstrat:

| Orientativ | În proiect |
|---|---|
| `PATCH /requests/:id` | `PUT /api/requests/:id`: se trimit toate câmpurile editabile (curs 09, slide-ul 9) |
| `POST /requests/:id/submit` | `POST /api/requests/:id/submission`: substantiv, nu verb (curs 09, slide-ul 22) |
| `GET /reviewers` | `GET /api/users?role=REVIEWER` |
| `POST /requests/:id/assign` | `POST /api/requests/:id/assignments` |
| `POST .../clarifications/:cid/reply` | `PUT /api/requests/:id/clarifications/:clarificationId` |
| `GET /reports/status` | `GET /api/reports/status-counts` |

## 4. Securitate

| Aspect | Implementare |
|---|---|
| Parole | `crypto.scrypt` din Node, sare aleatoare de 16 octeți, cheie de 64 octeți, `timingSafeEqual`. Format: `scrypt$sare$hash`. La login, un e-mail inexistent face același calcul (`DUMMY_HASH`) și primește același mesaj |
| Sesiune vs. token | **Sesiune pe server** (`express-session`, curs 08 s28–29). Avantaje: cookie `httpOnly`, invalidare imediată la deconectare, rolul se citește din baza de date la fiecare cerere. Alternativa JWT în `localStorage` ar putea fi citită de un script XSS și nu poate fi invalidată ușor |
| Cookie `sid` | `httpOnly`, `SameSite=Lax`, `Secure` dacă `COOKIE_SECURE=true`, expirare 2 h; `regenerate()` la login (previne fixarea sesiunii), `destroy()` + `clearCookie` la logout |
| Stocarea sesiunilor | `MemoryStore` (implicit): se pierd la repornire și funcționează pe un singur proces. Limită acceptată pentru rularea locală; express-session afișează un avertisment în producție |
| Secrete | `SESSION_SECRET` din `.env`. Producție fără secret → serverul nu pornește. Dezvoltare fără secret → secret aleator temporar + avertisment. Testele au un secret fix, doar pentru teste |
| CORS | **Nu activăm CORS.** În dezvoltare, proxy-ul Vite face ca browserul să vadă o singură origine (`localhost:5173`); în producție, Express servește și SPA-ul. Fără antete `Access-Control-Allow-*`, browserul blochează citirea răspunsurilor de pe alte origini. Dacă SPA-ul ar fi găzduit separat: modulul `cors` (curs 10 s14) cu `origin` fix și `credentials: true` |
| Validare | liste albe pentru câmpuri și parametri; câmpurile `status`, `role`, `applicantId`, `currentStage`, `id` din corp → 422 |
| Autorizare pe obiect | `access.js`: `findVisibleRequest` (404 dacă obiectul nu e vizibil) + `visibilityWhere` folosit **și** la listă, **și** la total |
| Interogări | doar prin Sequelize (parametrizate). SQL brut doar fix (`sqlite_version`, triggere) sau cu `replacements` în teste |
| Fișiere | multer în memorie, ≤2 MB, 1 fișier; tip = MIME declarat **și** extensie **și** semnătură; nume intern `randomUUID()`; `uploads/` nu e public; descărcarea verifică cererea și `requestId` al atașamentului |
| Ce nu iese în răspunsuri | `passwordHash`, `storedName`, căi pe disc, stack trace, SQL. Toate sunt verificate prin teste |
| Jurnal server | `METODĂ /cale cod durată`; erorile 500 → doar numele și mesajul excepției, fără corpul cererii |

## 5. Pachetul AUD în cod
- `services/audit.js`: `recordAudit(…, transaction)` (singura funcție de scriere), `recordRefusal` (refuzuri 403/409, scrise separat) și `getTimeline` (ordonat după `id`).
- `services/workflowService.js`: `runTransition` scrie auditul **în aceeași tranzacție** cu schimbarea.
- Dovada: `docs/packages/AUD.md` și `docs/adr/0001-audit-in-aceeasi-tranzactie.md`.

## 6. Integrarea externă (M3)
Proiectată în M1 (Nager.Date, apel după `COMMIT`, timeout 3 s, simulator local în teste). Nu este implementată în M2.

## 7. Organizarea Git
- `main` conține doar cod verificat; commit-uri mici, pe zone (`docs:`, `server:`, `test:`, `client:`).
- Nu se comit `.env`, `server/data/`, `server/uploads/`, `node_modules/`, `client/dist/`, `coverage/`.
