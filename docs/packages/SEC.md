# Pachetul SEC – Evaluarea securității

> **Stare la predarea M3: INCOMPLET.** Scanarea OWASP ZAP **nu a fost rulată**: ZAP și Java nu sunt instalate pe calculatorul de lucru. Verificările de autorizare (IDOR), automate și pe instanța pornită, sunt complete. Pașii rămași sunt în secțiunea 5.

## 1. Domeniul (scope)
- Țintă: **exclusiv** instanța locală proprie, `http://localhost:3000` (build de producție servit de Express), cu baza seed sintetică.
- Conturi: doar conturile sintetice din seed (`@exemplu.test`).
- **Excluse**: `date.nager.at` și orice alt host. Pentru scanare, serverul se pornește cu `HOLIDAYS_API_URL=off`, ca nicio aprobare să nu genereze trafic extern.

## 2. De ce verificăm și dreptul asupra obiectului, nu doar rolul
Rolul spune *ce fel* de utilizator este cineva. Nu spune dacă are voie la *această* cerere. Cu verificare doar pe rol:
- orice solicitant ar putea citi cererea altuia schimbând `id`-ul (IDOR);
- orice evaluator ar putea decide orice etapă.

De aceea, fiecare operație trece prin:
1. `requireRole` (rută);
2. `findVisibleRequest` (obiect; 404 dacă nu e vizibil);
3. `checkTransition` (evaluator desemnat pe etapa curentă, proprietar, stare).

Detalii: `docs/adr/0002-autorizare-rol-si-obiect.md`.

## 3. Rezultate automate (Jest + Supertest)
`server/__tests__/security/authorization.test.js` are 34 de teste, toate trecute la 2026-12-14. Fiecare refuz verifică și că datele din SQLite au rămas neschimbate.

| # | Actor | Operație | Rezultat așteptat și obținut |
|---|---|---|---|
| S1 | solicitant A | citire cerere B | 404, fără date din cerere |
| S2 | A | descărcarea fișierului lui B | 404, fără octeți PDF |
| S3 | A | fișierul lui B prin cererea lui A | 404 |
| S4 | A | editare/atașare/depunere pe cererea lui B | 404, rândul lui B identic |
| S5 | A | listă + total | doar cererile lui A |
| S6 | evaluator nerepartizat | citire, decizie, clarificare | 404, nicio decizie |
| S7 | evaluatorul etapei 2 / fostul evaluator | decizie pe etapa greșită | 409 `STAGE_MISMATCH` / 403 `NOT_ASSIGNED` |
| S8 | administrator | decizie, clarificare, editare | 403 |
| S9 | A | `status`, `applicantId`, `currentStage`, `role`, `id` în corp | 422, nimic modificat |
| S10 | solicitant / evaluator | citirea jurnalului | 403 |
| — | oricine | clarificarea altei cereri | 404 |
| — | dublu-clic | 5 decizii simultane | exact un 201 |

Testele E2E (`server/e2e/flow.e2e.test.js`) verifică în plus, prin browser, că o cerere respinsă refuză editarea chiar dacă interfața este ocolită (`fetch` direct → 409).

## 4. Verificare pe instanța pornită (efectuată de agentul AI, nu de un student)
Scriptul `server/scripts/idor-check.js` rulează pe serverul de dezvoltare pornit, cu conturile demo din seed:
- trimite 10 cereri neautorizate (S1–S4, S6, S8–S10, plus `DELETE` pe jurnal);
- calculează o **amprentă SHA-256** a tabelelor `requests`, `attachments`, `assignments`, `clarifications` și `decisions`, citite direct din fișierul SQLite, înainte și după.

Rezultat la 2026-12-14: **10/10 OK**, amprenta `d0a343a4d723b02e` identică înainte și după. Reproducere, cu serverul pornit și seed-ul rulat:

```powershell
npm --prefix server run check:idor
```

Verificare în browser (aceeași dată, panoul de browser al aplicației, cont `solicitant1`):
- adresa `/cereri/9` (cerere a lui `solicitant2`) a afișat „Elementul nu există sau nu aveți acces la el.”;
- `/raport` a afișat „Acces refuzat”.

**Verificări manuale de securitate făcute de studenți: de completat de autori** (nu există încă).

## 5. OWASP ZAP – NERULAT
**Motiv**: ZAP nu este instalat, iar ZAP cere Java, care de asemenea lipsește. Instalarea nu a fost făcută fără acordul explicit al utilizatorului.

**Pașii de reproducere**, din folderul proiectului:
1. Instalați ZAP de pe site-ul oficial (zaproxy.org), care cere Java 17+. Identificatorul winget nu a fost verificat; căutați cu `winget search ZAP`.
2. Pregătiți instanța:
   ```powershell
   npm --prefix client run build
   ```
   ```powershell
   npm --prefix server run seed -- --reset
   ```
   ```powershell
   $env:NODE_ENV="production"; $env:HOLIDAYS_API_URL="off"; npm --prefix server start
   ```
   `SESSION_SECRET` trebuie completat în `.env`.
3. În ZAP: Automated Scan → `http://localhost:3000` → Traditional spider + AJAX spider → Attack. Pentru zona autentificată: Context → Authentication „JSON-based”, URL `http://localhost:3000/api/auth/login`, corp `{"email":"{%username%}","password":"{%password%}"}`, utilizator `solicitant1@exemplu.test`.
4. Report → Generate Report (HTML) → `docs/packages/zap/zap-inainte.html`. Verificați că raportul nu conține cookie-uri de sesiune; dacă le conține, înlocuiți-le cu `[REDACTAT]`.
5. Triere în tabelul de mai jos, remedieri, apoi a doua scanare → `zap-dupa.html`.

| Alertă ZAP | Risc | Decizie (reală / fals pozitiv / acceptată) | Remediere | Verificare după |
|---|---|---|---|---|
| _(de completat după scanare)_ | | | | |

## 6. Întăriri aplicate preventiv (nu sunt remedieri ale unor alerte ZAP)
Pentru că scanarea n-a rulat, următoarele **nu** sunt „constatări confirmate”. Sunt antete pe care scanerele le semnalează de obicei, adăugate în `server/src/app.js` și verificate de `__tests__/health.test.js`:
- `Content-Security-Policy` (`default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`);
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`;
- `Cache-Control: no-store` pe `/api/*`; `X-Powered-By` eliminat.

## 7. Riscuri cunoscute și limite
- `MemoryStore` pentru sesiuni (fără persistență, un singur proces).
- Nu există limitarea încercărilor de autentificare (rate limiting).
- CSRF: `SameSite=Lax` blochează cookie-ul la POST-uri cross-site. Nu există token anti-CSRF.
- Fișierele încărcate nu sunt scanate antivirus. Se verifică doar tipul, semnătura și dimensiunea.
- `npm audit`: `tar` (prin `sqlite3`, folosit doar la instalare) și `glob` (prin `jest`, unealtă de dezvoltare). Neremediate, ca să nu forțăm versiuni incompatibile (`--force`).
- Scanarea automată nu înțelege regulile de business. Verificările IDOR rămân teste dedicate, nu sarcina ZAP.
