# Pachetul SEC – Evaluarea securității

> **Stare la predarea M3: COMPLET** (2026-12-15). Scanarea OWASP ZAP 2.17.1 a rulat de două ori pe instanța locală proprie (înainte și după remediere), autentificat ca `solicitant1`. O problemă reală (500 la login cu octet NUL) a fost confirmată, reparată, acoperită de teste de regresie și a dispărut la a doua scanare. Rapoartele: `docs/packages/zap/`. Verificările IDOR (automate și pe instanța pornită) sunt complete.
>
> Scanarea a fost rulată **de agentul AI** (Claude Code), la cererea autorului. **Verificări manuale de securitate făcute de studenți: de completat de autori.**

## 1. Domeniul (scope)
- Țintă: **exclusiv** instanța locală proprie: build de producție servit de Express, cu baza seed sintetică. Planul era `http://localhost:3000`; la scanare portul 3000 era ocupat de **altă aplicație locală** (alt proiect Node), deci scanarea a rulat pe `http://localhost:3100`, aceeași aplicație, doar alt port. Scriptul `run-zap.ps1` refuză orice țintă care nu e `localhost`.
- Baza: **separată** de cea de lucru, `server/data/zap-scan.sqlite` (`DB_FILE`), fișiere în `server/uploads-zap` (`UPLOAD_DIR`). `server/data/app.sqlite` nu a fost atinsă: scanarea activă creează sute de cereri.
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

## 5. OWASP ZAP – rulat (2026-12-15)

### 5.1 Mediu și configurare
| Element | Valoare |
|---|---|
| ZAP | 2.17.1 (instalat cu `winget install --id ZAP.ZAP`), Java 21.0.11 |
| Mod | fără interfață grafică: `java -jar zap-2.17.1.jar -cmd -autorun <plan>` (Automation Framework) |
| Plan | `docs/packages/zap/zap-plan.yaml` (șablon) + `docs/packages/zap/run-zap.ps1` (completează ținta, parola demo și calea rapoartelor; planul concret stă doar în `%TEMP%` și se șterge) |
| Autentificare | context `tema10`, metoda **JSON**: `POST /api/auth/login` cu `{"email":"{%username%}","password":"{%password%}"}`; verificare prin interogarea `GET /api/auth/me` (`"user"` = autentificat, `UNAUTHENTICATED` = neautentificat); sesiune prin cookie; utilizator `solicitant1@exemplu.test` |
| Exclus din scanare | `/api/auth/logout` (ar închide sesiunea scanerului) |
| Pași | `requestor` (rutele API cu corpuri JSON valide + rutele SPA, pentru că spider-ul clasic nu vede apelurile `fetch`) → `spider` (39 URL-uri) → scanare pasivă → **scanare activă** (politica implicită) → rapoarte HTML + JSON |
| Server | `NODE_ENV=production`, `HOLIDAYS_API_URL=off`, `SESSION_SECRET` aleator, port 3100 |

**Probleme de rulare întâlnite (nu sunt constatări de securitate)**:
1. `zap.bat` nu pornește dintr-un folder cu spații în cale (`'C:\Program' is not recognized`) → rulăm direct jar-ul cu Java.
2. ZAP 2.17.1 **nu** înlocuiește variabilele `${VAR}` în URL-ul de verificare a autentificării (`Failed sending poll request to ${ZAP_TARGET}/api/auth/me`); prima încercare s-a oprit la începutul scanării active, fără raport → planul a devenit șablon completat de script.
3. AJAX spider-ul nu a pornit: în modul `-cmd` nu există proxy pentru browser (`ERR_PROXY_CONNECTION_FAILED`), iar chromedriver-ul inclus (158) e mai vechi decât Chrome 159 → eliminat din plan; rutele SPA sunt date explicit.

**Dovada că scanarea a fost autentificată**: în jurnalul serverului din timpul scanării „înainte” apar 372 de `PUT /api/requests/233 200` și 372 de `POST /api/requests 201` (operații permise doar solicitantului autentificat, proprietar al cererii 233).

### 5.2 Reproducere (PowerShell, din folderul proiectului)
```powershell
npm --prefix client run build
```
```powershell
$env:DB_FILE="data/zap-scan.sqlite"; $env:UPLOAD_DIR="uploads-zap"; npm --prefix server run seed -- --reset
```
Într-un terminal separat (serverul rămâne pornit):
```powershell
$env:NODE_ENV="production"; $env:HOLIDAYS_API_URL="off"; $env:PORT="3100"; $env:DB_FILE="data/zap-scan.sqlite"; $env:UPLOAD_DIR="uploads-zap"; npm --prefix server start
```
```powershell
powershell -ExecutionPolicy Bypass -File docs\packages\zap\run-zap.ps1 -Target http://localhost:3100 -ReportFile zap-dupa
```
`SESSION_SECRET` trebuie să existe în `.env` (sau în `$env:SESSION_SECRET`). Prima comandă de seed pe o bază nouă nu are nevoie de `--reset`.

### 5.3 Rapoarte
| Fișier | Conținut | Verificat fără secrete |
|---|---|---|
| `zap/zap-inainte.html`, `zap/zap-inainte.json` | prima scanare completă, înainte de remediere | da: apare doar **numele** cookie-ului (`sid`), nicio valoare de sesiune, nicio parolă; singurul e-mail este cel sintetic `solicitant1@exemplu.test` |
| `zap/zap-dupa.html`, `zap/zap-dupa.json` | a doua scanare, după remediere, pe o bază re-populată | la fel |
| `zap/jurnal-server-rezumat.md` | codurile HTTP văzute de server în timpul fiecărei scanări și liniile `[eroare]` (dovada pentru Z1) | jurnalul serverului nu conține corpuri, cookie-uri sau parole |

Verificarea s-a făcut căutând în rapoarte `sid=`, `Set-Cookie`, parola demo și prefixul de sesiune `s%3A`: nicio potrivire.

### 5.4 Triere

Alertele ZAP (identice ca listă în ambele rapoarte; nicio alertă High, Medium sau Low):

| Alertă ZAP (id) | Risc | Unde | Decizie | Justificare / remediere | Verificare după |
|---|---|---|---|---|---|
| Authentication Request Identified (10111) | Informațional | `POST /api/auth/login` | acceptată (nu e problemă) | ZAP doar a recunoscut cererea de login | prezentă, la fel |
| Session Management Response Identified (10112) | Informațional | răspunsul la login, cookie `sid` | acceptată | ZAP a recunoscut cookie-ul de sesiune; atributele (`HttpOnly`, `SameSite=Lax`) sunt testate în `auth.test.js` | prezentă, la fel |
| Information Disclosure – Suspicious Comments (10027) | Informațional | `/assets/index-*.js` | **fals pozitiv** | cuvântul `ADMIN` apare în codul minificat (eticheta rolului în `labels.js`), nu într-un comentariu cu informații sensibile | prezentă, la fel |
| Modern Web Application (10109) | Informațional | `/`, `/autentificare`, `/cereri/233`, `/raport` | acceptată | aplicația este un SPA; motivul pentru care am dat rutele explicit | prezentă, la fel |
| User Agent Fuzzer (10104) | Informațional | `/api/health`, `/api/auth/me`, `/api/requests` | acceptată | răspunsul nu depinde de `User-Agent` (comportament corect) | prezentă, la fel |

Constatare găsită **în timpul scanării**, dar **fără alertă ZAP** (din jurnalul serverului, `[eroare] …`):

| # | Constatare | Risc (estimarea noastră) | Decizie | Remediere | Verificare după |
|---|---|---|---|---|---|
| Z1 | `POST /api/auth/login` cu un octet NUL (`\u0000`) în e-mail → **500** `SequelizeDatabaseError: SQLITE_ERROR: unrecognized token` (4 apariții în scanarea activă) | **Scăzut**: nu este injecție SQL exploatabilă (Sequelize dublează apostroful, iar SQLite taie textul la NUL, deci literalul rămâne mereu neînchis → doar eroare de sintaxă; `' OR '1'='1` → 401, verificat manual și prin test). Efecte reale: eroare 500 provocabilă de oricine fără cont, iar mesajul SQL din jurnal conținea fragmente din datele trimise | **reală**, reparată | `validateLogin` (`domain/validation.js`): e-mail ≤254 caractere fără caractere de control, parolă ≤200 fără NUL → **400** `BAD_REQUEST`. În plus, `errors.js` nu mai scrie în jurnal mesajul erorilor SQL, doar codul (`SQLITE_ERROR`) | 6 teste noi în `auth.test.js` (5 cazuri → 400 fără cookie, plus `' OR '1'='1` → 401); înainte de remediere 5 dintre ele picau (500/401). A doua scanare: **0** răspunsuri 500 și **0** linii `[eroare]` în jurnal (față de 4 + 4 la prima) |

De ce n-a ridicat ZAP o alertă pentru Z1: răspunsul 500 era generic (`{"error":{"code":"INTERNAL",...}}`, fără stack trace sau SQL), deci regulile „Application Error Disclosure” și „SQL Injection” nu au avut ce recunoaște. Problema s-a văzut doar comparând jurnalul serverului cu traficul scanerului. Concluzie: un scaner automat trebuie citit **împreună** cu jurnalul aplicației.

### 5.5 Ce nu a acoperit scanarea
- O singură identitate (`solicitant1`); rolurile evaluator și administrator nu au fost scanate autentificat. Regulile de acces pe rol și obiect sunt acoperite de testele IDOR (§3, §4), nu de ZAP.
- Încărcarea de fișiere (multipart) nu a fost atacată de ZAP; protecțiile ei sunt testate în `attachments.test.js`.
- Scanarea activă a durat 36–39 s: suprafața este mică (un SPA + un API JSON); nu am rulat politici suplimentare (de ex. „API scan” cu OpenAPI, pentru că proiectul nu are o specificație OpenAPI).

## 6. Antete de securitate
Antetele au fost adăugate **preventiv**, înainte de scanare, în `server/src/app.js`, și verificate de `__tests__/health.test.js`:
- `Content-Security-Policy` (`default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`);
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`;
- `Cache-Control: no-store` pe `/api/*`; `X-Powered-By` eliminat.

Scanarea ZAP **nu** a raportat nicio alertă de antet lipsă (CSP, anti-clickjacking, `nosniff`, `X-Powered-By`, cookie fără `HttpOnly`/`SameSite`). Nu putem spune cât de multe alerte ar fi apărut fără ele, pentru că nu am scanat o versiune fără antete.

## 7. Riscuri cunoscute și limite
- `MemoryStore` pentru sesiuni (fără persistență, un singur proces).
- Nu există limitarea încercărilor de autentificare (rate limiting).
- CSRF: `SameSite=Lax` blochează cookie-ul la POST-uri cross-site. Nu există token anti-CSRF.
- Fișierele încărcate nu sunt scanate antivirus. Se verifică doar tipul, semnătura și dimensiunea.
- `npm audit`: `tar` (prin `sqlite3`, folosit doar la instalare) și `glob` (prin `jest`, unealtă de dezvoltare). Neremediate, ca să nu forțăm versiuni incompatibile (`--force`).
- Scanarea automată nu înțelege regulile de business. Verificările IDOR rămân teste dedicate, nu sarcina ZAP.
- Lungimea câmpurilor de login este limitată acum (Z1), dar nu există limitare a numărului de încercări; un atacator poate încerca parole la viteza serverului (scrypt ≈ 65–85 ms per încercare, măsurat în jurnal).
