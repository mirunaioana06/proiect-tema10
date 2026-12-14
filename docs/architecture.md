# Arhitectură (finală, M3)

## 1. Schiță și structura codului

```
Browser (React SPA, construit cu Vite; în producție servit de Express)
   │  fetch('/api/...', cookie „sid”)
   ▼
Express  server/src/app.js  (createApp — fără listen, ca Supertest să o poată testa)
   ├─ middleware/   express.json → express-session → requireAuth → requireRole → upload (multer)
   ├─ routes/       requests.js, auth.js, admin.js, health.js   — validează forma datelor
   ├─ domain/       workflow.js (regulile, funcție pură), validation.js
   ├─ services/     workflowService.js (tranzacții + audit), requestService.js (citiri),
   │                access.js (autorizare pe obiect), audit.js (jurnal), holidays.js (Nager.Date)
   ├─ models/       index.js — modele Sequelize, asocieri, hook-uri, triggere
   ├─ security/     passwords.js (scrypt)
   └─ seed/         seedData.js (date sintetice prin aceleași servicii)
server/src/server.js   pornește serverul (initDb + listen)
server/scripts/        seed.js (CLI cu protecție), demo-m2.js, check-holidays.js, idor-check.js
client/dist/           build-ul SPA; Express îl servește static + index.html pentru rutele SPA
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

## 1b. Structura SPA (`client/src`)

```
main.jsx            montează <App/> (React 19)
App.jsx             BrowserRouter + rute; la pornire întreabă /api/auth/me cine e autentificat;
                    <Protected> trimite la /autentificare; <RoleOnly> ascunde paginile altui rol
api.js              singurul loc cu fetch: same-origin, JSON/FormData, format comun ApiError,
                    401 în timpul lucrului → evenimentul „session-expired” → App afișează login
labels.js           denumirile românești ale stărilor, etapelor, scopurilor, acțiunilor de audit
pages/              LoginPage, RequestListPage (filtru, sortare, paginare), RequestFormPage
                    (creare/editare), RequestDetailPage (detaliu + acțiuni), ReportPage
components/         Layout (meniu după rol), Actions (panourile de acțiuni pe rol și stare),
                    AuditTimeline (cronologia, doar admin), StatusBadge, Messages, HealthStatus
```

- **Starea** stă local în componente (`useState`/`useEffect`); nu folosim o bibliotecă de stare globală. Utilizatorul curent este singura stare comună, ținută în `App` și transmisă prin props.
- **După fiecare acțiune**, pagina de detaliu **recitește** cererea de la server și abia apoi afișează mesajul de confirmare (corectare găsită de E2E, vezi `ai-usage.md`). Butoanele se dezactivează cât timp cererea HTTP e în curs (fără dublu-clic).
- **Interfața nu e o barieră de securitate**: butoanele ascunse după rol sunt doar comoditate. Serverul verifică totul din nou (E2E: `PUT` direct pe o cerere respinsă → 409).
- **Stări de UI**: „Se încarcă…”, „Nu există cereri”, mesaj de eroare dacă serverul nu răspunde, mesaj la sesiune expirată, „Elementul nu există sau nu aveți acces la el.” pentru 404.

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
| Antete HTTP | scrise manual în `app.js` (`securityHeaders`), fără `helmet`: `Content-Security-Policy: default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`; `Cache-Control: no-store` pe `/api/*`; `X-Powered-By` dezactivat. Verificate de `health.test.js` și confirmate de ZAP (nicio alertă de antet lipsă) |
| CORS | **Nu activăm CORS.** În dezvoltare, proxy-ul Vite face ca browserul să vadă o singură origine (`localhost:5173`); în producție, Express servește și SPA-ul. Fără antete `Access-Control-Allow-*`, browserul blochează citirea răspunsurilor de pe alte origini. Dacă SPA-ul ar fi găzduit separat: modulul `cors` (curs 10 s14) cu `origin` fix și `credentials: true` |
| Validare | liste albe pentru câmpuri și parametri; câmpurile `status`, `role`, `applicantId`, `currentStage`, `id` din corp → 422. La login: e-mail ≤254 caractere fără caractere de control, parolă ≤200 fără NUL → altfel 400 (remediere după ZAP, vezi `packages/SEC.md`) |
| Autorizare pe obiect | `access.js`: `findVisibleRequest` (404 dacă obiectul nu e vizibil) + `visibilityWhere` folosit **și** la listă, **și** la total |
| Interogări | doar prin Sequelize (parametrizate). SQL brut doar fix (`sqlite_version`, triggere) sau cu `replacements` în teste |
| Fișiere (protecția atașamentelor) | multer în memorie, ≤2 MB, 1 fișier pe cerere HTTP, ≤5 pe cerere de adeverință; tip = MIME declarat **și** extensie **și** semnătura primilor octeți (`%PDF`, PNG, JPEG); nume intern `randomUUID()`, numele original doar ca metadată; `uploads/` **nu** e servit static; descărcarea trece prin `findVisibleRequest` și caută atașamentul după `id` **și** `requestId` (404 altfel), cu `Content-Disposition: attachment` și `nosniff`, deci browserul nu execută fișierul |
| Ce nu iese în răspunsuri | `passwordHash`, `storedName`, căi pe disc, stack trace, SQL. Toate sunt verificate prin teste |
| Jurnal server | `METODĂ /cale cod durată` (fără query string); erorile 500 → numele excepției și mesajul ei; pentru erorile SQL doar codul (`SQLITE_ERROR`), pentru că mesajul poate conține fragmente din datele trimise |

## 5. Pachetul AUD în cod
- `services/audit.js`: `recordAudit(…, transaction)` (singura funcție de scriere), `recordRefusal` (refuzuri 403/409, scrise separat) și `getTimeline` (ordonat după `id`).
- `services/workflowService.js`: `runTransition` scrie auditul **în aceeași tranzacție** cu schimbarea.
- Dovada: `docs/packages/AUD.md` și `docs/adr/0001-audit-in-aceeasi-tranzactie.md`.

## 6. Integrarea externă: Nager.Date (`services/holidays.js`)

**Scop**: după aprobarea finală, serverul calculează **prima zi lucrătoare** după data aprobării (fără weekend și sărbători legale din România) și o salvează în `suggestedPickupDate`. Solicitantul o vede pe pagina cererii.

**Contract folosit**

| Element | Valoare |
|---|---|
| Cerere | `GET {HOLIDAYS_API_URL}/PublicHolidays/{an}/RO`, implicit `https://date.nager.at/api/v3`, antet `accept: application/json` |
| Ce trimitem | **doar** anul și codul țării; nicio dată din cerere (verificat de testul „datele cererii nu ajung la serviciul extern”) |
| Ce folosim din răspuns | câmpul `date` (`YYYY-MM-DD`) al fiecărui element; restul se ignoră, iar valorile cu alt format sunt filtrate |
| Cache | în memorie, pe an, doar răspunsurile reușite |
| Timeout | 3 s (`AbortSignal.timeout`) |
| Anul următor | dacă ziua căutată trece de 31 decembrie, se cere și anul următor |

Exemplu **real** de răspuns (primele 2 din 17 elemente, `GET https://date.nager.at/api/v3/PublicHolidays/2027/RO`, HTTP 200, 2026-12-15):

```json
[
  { "date": "2027-01-01", "localName": "Anul Nou", "name": "New Year's Day", "countryCode": "RO",
    "fixed": false, "global": true, "counties": null, "launchYear": null, "types": ["Public"] },
  { "date": "2027-01-02", "localName": "Anul Nou", "name": "Day after New Year's Day", "countryCode": "RO",
    "fixed": false, "global": true, "counties": null, "launchYear": null, "types": ["Public"] }
]
```

**Când se apelează**: în `workflowService.decide`, **după `COMMIT`**, în afara tranzacției. Motiv: o tranzacție SQLite ținută deschisă cât așteptăm rețeaua ar bloca toate celelalte scrieri (un singur scriitor), iar aprobarea nu trebuie să depindă de un serviciu străin.

**Comportamentul la eroare** (timeout, HTTP ≠ 2xx, JSON greșit, rețea căzută): `suggestPickupDate` întoarce `null` și nu aruncă. **Aprobarea rămâne valabilă** (starea `APROBATA` și auditul sunt deja salvate), `suggestedPickupDate` rămâne gol, iar UI-ul afișează „Estimarea datei de ridicare este momentan indisponibilă.” În jurnalul serverului apare doar `[sărbători] estimare indisponibilă: <tipul erorii>`.

**Configurare**: `HOLIDAYS_API_URL` în `.env`; valoarea `off` dezactivează apelul (folosit la testul de încărcare și la scanarea ZAP, ca să nu trimitem trafic de test spre un serviciu public).

**Verificare**: automat, cu un simulator HTTP local (`__tests__/integration/holidays.test.js`, 15 teste: succes, 500, JSON invalid, timeout, trecerea între ani); manual, pe serviciul real: `npm --prefix server run check:holidays` (2026-12-15: 16 sărbători în 2026, 17 în 2027, prima zi lucrătoare după 2026-12-15 = 2026-12-16).

## 7. Organizarea Git
- `main` conține doar cod verificat; commit-uri mici, pe zone (`docs:`, `server:`, `test:`, `client:`).
- Nu se comit `.env`, `server/data/`, `server/uploads/`, `node_modules/`, `client/dist/`, `coverage/`.
