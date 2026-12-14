# Arhitectură

## 1. Schiță

```
Browser (React SPA, Vite)
   │  fetch('/api/...', cookie de sesiune)
   ▼
Express (server/)
   ├─ middleware: express.json → session → requireAuth → requireRole
   ├─ rute (routes/)          — validează intrarea, citesc actorul din sesiune
   ├─ servicii (services/)    — încarcă obiectul, verifică accesul, deschid tranzacția
   │     └─ domain/workflow.js — funcția pură de reguli (stare, etapă, actor)
   ├─ modele Sequelize (models/) ── SQLite (data/app.sqlite; teste: :memory:)
   ├─ uploads/ (fișiere, în afara folderului public)
   └─ holidays client ──fetch + timeout──► date.nager.at (doar an + „RO”)
```

Drumul unei cereri, de exemplu aprobarea:
`DecisionForm.jsx` → `api.js` (`POST /api/requests/42/decisions`) → `routes/requests.js` (validează `stage`, `outcome`, `reason`) → `services/workflowService.js` (încarcă cererea și repartizarea, cheamă `decide()` din `domain/workflow.js`) → tranzacție: `Decision.create` + `request.update` + `AuditEvent.create` → `COMMIT` → JSON 201 → React actualizează starea.

În dezvoltare, Vite rulează pe portul 5173 și trimite `/api` către Express pe portul 3000 prin proxy. În producție, Express servește și `client/dist`. În ambele cazuri browserul vede **o singură origine**.

## 2. Schema relațională minimă

```
users (id PK, email UNIQUE NOT NULL, passwordHash NOT NULL, displayName NOT NULL,
       role CHECK IN ('APPLICANT','REVIEWER','ADMIN') NOT NULL, createdAt, updatedAt)

requests (id PK, applicantId FK→users NOT NULL,
          title NOT NULL (5–120), purpose CHECK IN ('BURSA','ANGAJARE','TRANSPORT','ALTUL') NOT NULL,
          details TEXT (≤2000),
          status CHECK IN (6 stări) NOT NULL DEFAULT 'CIORNA',
          currentStage CHECK IN ('DOCUMENTE','DECIZIE_FINALA') NULL,
          submittedAt NULL, decidedAt NULL, suggestedPickupDate DATEONLY NULL,
          createdAt, updatedAt)
          INDEX(status, createdAt), INDEX(applicantId)

attachments (id PK, requestId FK→requests NOT NULL, uploadedById FK→users NOT NULL,
             originalName NOT NULL, storedName UNIQUE NOT NULL, mimeType NOT NULL,
             sizeBytes INTEGER NOT NULL CHECK ≤ 2 MB, createdAt)

assignments (id PK, requestId FK NOT NULL, stage NOT NULL, reviewerId FK→users NOT NULL,
             assignedById FK→users NOT NULL, createdAt, updatedAt,
             UNIQUE(requestId, stage))

clarifications (id PK, requestId FK NOT NULL, stage NOT NULL, askedById FK→users NOT NULL,
                question TEXT NOT NULL, answer TEXT NULL, answeredAt NULL, createdAt)

decisions (id PK, requestId FK NOT NULL, stage NOT NULL, reviewerId FK→users NOT NULL,
           outcome CHECK IN ('APROBAT','RESPINS') NOT NULL, reason TEXT NOT NULL, createdAt,
           UNIQUE(requestId, stage))                         ← INV-2

audit_events (id PK, at NOT NULL, actorId FK→users NULL, actorRole NULL,
              action NOT NULL, entityType NOT NULL, entityId NOT NULL,
              stage NULL, fromStatus NULL, toStatus NULL,
              outcome CHECK IN ('SUCCES','REFUZAT') NOT NULL, details JSON NULL)
              INDEX(entityType, entityId, id); triggere BEFORE UPDATE/DELETE → ABORT   ← INV-6
```

Asocieri Sequelize (curs 09, slide-urile 39–40):
`User.hasMany(Request, {as:'requests', foreignKey:'applicantId'})`, `Request.belongsTo(User, {as:'applicant'})`, `Request.hasMany(Attachment | Assignment | Clarification | Decision)`, `Assignment.belongsTo(User, {as:'reviewer'})`, `Decision.belongsTo(User, {as:'reviewer'})`.

**Fără ștergere în cascadă** pentru `decisions`, `clarifications` și `audit_events` (`onDelete: 'RESTRICT'`). Cererile nu se șterg prin API.

De ce tabele separate pentru decizii și clarificări: editarea scrie doar trei câmpuri din `requests`. Motivările stau în alte tabele, deci nu pot fi suprascrise de formular (INV-3).

Crearea tabelelor: `sequelize.sync()` doar la inițializare/seed (curs 09, slide-ul 31: sync distruge datele, deci nu rulăm `sync({force:true})` la pornirea serverului). Migrările nu sunt necesare pentru un proiect cu o singură versiune a schemei. Este o alegere, documentată ca limită.

## 3. Rutele API

Toate răspunsurile sunt JSON. Eroare: `{"error":{"code":"...","message":"...","details":[...]}}`.

| Metodă | Cale | Roluri | Date intrare | Răspunsuri |
|---|---|---|---|---|
| GET | `/api/health` | public | — | 200 `{status, database}` / 500 |
| POST | `/api/auth/login` | public | `{email, password}` | 200 `{user}` + cookie; 400; 401 (mesaj generic) |
| POST | `/api/auth/logout` | autentificat | — | 204 |
| GET | `/api/auth/me` | autentificat | — | 200 `{user}`; 401 |
| GET | `/api/requests` | toate (vizibilitate pe rol) | `status?`, `sort?` (`-createdAt`, `createdAt`, `-submittedAt`, `submittedAt`), `limit?` 1–100 (20), `offset?` ≥0 (0) | 200 `{items, total, limit, offset}` + `X-Total-Count`; 400 |
| POST | `/api/requests` | APPLICANT | `{title, purpose, details}` | 201 + `Location`; 422 |
| GET | `/api/requests/:id` | proprietar / evaluator repartizat / ADMIN | — | 200 detaliu (atașamente, repartizări, clarificări, decizii); 404 |
| PUT | `/api/requests/:id` | proprietar, stare `CIORNA` sau `CLARIFICARI_SOLICITATE` | `{title, purpose, details}` (alte câmpuri ignorate) | 200; 404; 409; 422 |
| POST | `/api/requests/:id/attachments` | proprietar, stare editabilă | `multipart/form-data`, câmp `file` | 201; 404; 409; 413; 415; 422 |
| GET | `/api/requests/:id/attachments/:attachmentId` | ca la GET cerere | — | 200 fișier (`Content-Disposition: attachment`); 404 |
| POST | `/api/requests/:id/submission` | proprietar | — | 200 cererea; 404; 409; 422 |
| POST | `/api/requests/:id/assignments` | ADMIN | `{stage, reviewerId}` | 201; 404; 409; 422 |
| POST | `/api/requests/:id/clarifications` | evaluator desemnat | `{stage, question}` | 201; 403; 404; 409; 422 |
| PUT | `/api/requests/:id/clarifications/:clarificationId` | proprietar | `{answer}` | 200; 404; 409; 422 |
| POST | `/api/requests/:id/decisions` | evaluator desemnat | `{stage, outcome, reason}` | 201; 403; 404; 409; 422 |
| GET | `/api/requests/:id/audit` | ADMIN | — | 200 `{events}` în ordine cronologică |
| GET | `/api/reports/status-counts` | ADMIN | — | 200 `{counts:{CIORNA:n,…}, total}` |
| GET | `/api/users?role=REVIEWER` | ADMIN | `role` | 200 `{items:[{id, displayName}]}` (fără e-mail și fără hash) |

Acțiunile sunt modelate ca sub-resurse (`submission`, `decisions`, `clarifications`, `assignments`), nu ca verbe în URL. Cursul 09, slide-ul 22, numește acțiunile în URL o utilizare greșită a REST.

Coduri: 401 = fără sesiune; 403 = autentificat, are acces la obiect, dar nu are dreptul la operație (de exemplu evaluator al altei etape, administrator care încearcă să decidă); 404 = obiectul nu există **sau** nu este vizibil actorului (nu dezvăluim existența); 409 = conflict cu starea curentă; 422 = date invalide.

## 4. Securitate

| Aspect | Decizie |
|---|---|
| Parole | `crypto.scrypt` (N=16384, r=8, p=1), sare de 16 octeți per utilizator, comparare cu `timingSafeEqual`. Format salvat: `scrypt$<sare-hex>$<hash-hex>` |
| Sesiune | `express-session`. Cookie `sid`: `httpOnly`, `sameSite: 'lax'`, `secure` din `.env` (`COOKIE_SECURE=true` în spatele HTTPS), expiră după 2 h. `req.session.regenerate()` la autentificare (previne fixarea sesiunii), `destroy()` la deconectare |
| Stocare sesiuni | `MemoryStore` implicit: sesiunile se pierd la repornire și funcționează pe un singur proces. Este o limită acceptată pentru demonstrația locală |
| CORS | Nu activăm CORS. Aplicația are aceeași origine (proxy Vite / Express servește build-ul), deci browserul blochează implicit cererile cross-origin. Dacă clientul ar fi găzduit separat, am folosi modulul `cors` (curs 10, slide-ul 14) cu o singură origine permisă și `credentials: true` |
| De ce cookie, nu token în `localStorage` | Cookie-ul `httpOnly` nu poate fi citit de JavaScript (protecție la XSS). Un `sameSite=lax` reduce CSRF. Rutele care modifică date cer `Content-Type: application/json` sau `multipart/form-data`, iar formularele externe nu pot trimite JSON cu cookie |
| Validare | Funcții de validare per rută (liste albe pentru `status`, `sort`, `purpose`, `stage`, `outcome`; lungimi). Câmpurile `status`, `role`, `applicantId` din corp sunt ignorate |
| Interogări | Numai prin Sequelize (parametrizate). Interogările brute folosesc `replacements` |
| Atașamente | `multer` cu `limits.fileSize = 2 MB`, `files = 1`. Se verifică extensia, tipul MIME declarat **și** primii octeți (`%PDF`, `\x89PNG`, `\xFF\xD8\xFF`). Nume salvat aleator (`crypto.randomUUID()`), în `server/uploads/`, care nu este servit static. Descărcarea trece prin aceeași verificare de acces ca cererea |
| Secrete | `SESSION_SECRET` în `.env` (necomis). În producție serverul refuză să pornească fără el |
| Jurnale | Se scriu metoda, calea, codul și durata. Nu se scriu parole, cookie-uri, corpuri de cerere sau stack trace-uri în producție. Răspunsurile de eroare 500 au mesaj generic |
| Antete | `x-powered-by` dezactivat. Restul antetelor de securitate se stabilesc după scanarea ZAP (M3), ca remediere documentată |

## 5. Integrarea externă

- Serviciu: **Nager.Date**, `GET https://date.nager.at/api/v3/PublicHolidays/{an}/RO`. Gratuit, fără cheie. Verificat pe 2026-12-14: răspuns 200, 17 intrări pentru 2027 (de exemplu `2027-01-01 Anul Nou`).
- Intrări trimise: **doar anul și codul țării**. Nu trimitem nimic din cerere.
- Răspuns folosit: `[{ date: "YYYY-MM-DD", localName, types: ["Public"] }]`.
- Utilizare: după aprobarea finală, serverul calculează prima zi lucrătoare (nu sâmbătă/duminică, nu sărbătoare) după ziua aprobării și o salvează în `suggestedPickupDate`.
- Indisponibilitate: timeout 3 s (`AbortSignal.timeout`). La eroare, timeout sau răspuns invalid, `suggestedPickupDate` rămâne `null`, se scrie un avertisment în jurnal, iar UI afișează „Data de ridicare va fi comunicată”. Apelul are loc **după** `COMMIT`, deci aprobarea nu depinde de serviciu.
- Teste: URL-ul de bază vine din `HOLIDAYS_API_URL`. Testele pornesc un **simulator local** Express care răspunde normal, cu 500, cu întârziere sau cu JSON invalid. Simulatorul nu înlocuiește integrarea reală, deci nu e nevoie de aprobarea titularului.

## 6. Organizarea Git

- Ramura `main` conține doar cod verificat. Fiecare etapă are o ramură (`m1-schelet`, `m2-backend`, `m3-spa`), integrată în `main` după rularea testelor.
- Mesaje de commit în română, la imperativ, cu prefix de zonă: `docs: ...`, `server: ...`, `client: ...`, `test: ...`.
- Nu se comit `.env`, `server/data/*.sqlite`, `server/uploads/`, `node_modules/`, `client/dist/`, `coverage/`.
