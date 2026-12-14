# Pachetul SEC – Evaluarea securității

Stare: **M1 – plan**. Nicio scanare și niciun test de securitate nu au fost rulate încă.

## Domeniul (scope)

- Țintă: **exclusiv** instanța locală proprie, `http://localhost:3000` (build de producție servit de Express), cu baza de date seed sintetică.
- Conturi: doar conturile sintetice din seed (`@exemplu.test`).
- În afara domeniului: `date.nager.at` (nu se scanează și nu se încarcă) și orice alt host.

## Plan de verificare

| Pas | Instrument | Ce facem | Când |
|---|---|---|---|
| 1 | teste Jest + Supertest | matrice de autorizare: fiecare rută × fiecare rol × obiect propriu/străin | M2 |
| 2 | manual (browser DevTools, Thunder Client – curs 09 s23) | IDOR: schimbăm `id` în URL/cerere cu cele ale altui solicitant; atașamente; decizie de evaluator nerepartizat | M2–M3 |
| 3 | OWASP ZAP – scanare pasivă (spider + AJAX spider) | antete, cookie-uri, divulgare de informații | M3 |
| 4 | OWASP ZAP – scanare activă autentificată (context cu login pe `/api/auth/login`) | injecții, XSS reflectat, path traversal în descărcări | M3 |
| 5 | triere | fiecare alertă: reală / fals pozitiv / acceptată, cu motivare | M3 |
| 6 | remediere + **repetarea** testelor și a scanării | raport înainte/după | M3 |

Scenarii IDOR obligatorii (două conturi de solicitant A și B, evaluatori R1 la etapa 1, R2 la etapa 2, R3 nerepartizat):

| # | Actor | Operație | Rezultat așteptat |
|---|---|---|---|
| S1 | A | `GET /api/requests/{cerereB}` | 404 |
| S2 | A | `GET /api/requests/{cerereB}/attachments/{att}` | 404, fără octeți din fișier |
| S3 | A | `GET /api/requests/{cerereA}/attachments/{attB}` (atașament al lui B sub cererea lui A) | 404 |
| S4 | A | `PUT /api/requests/{cerereB}` | 404, datele lui B neschimbate |
| S5 | A | `GET /api/requests` | `total` numără doar cererile lui A |
| S6 | R3 | `POST /api/requests/{x}/decisions` | 404 (nu vede cererea), stare neschimbată |
| S7 | R2 | decizie la etapa 1 | 403, stare neschimbată |
| S8 | ADMIN | `POST .../decisions` | 403 |
| S9 | A | `POST /api/requests` cu `status:"APROBATA"`, `applicantId: B` | câmpurile sunt ignorate; cererea e `CIORNA` a lui A |
| S10 | APPLICANT | `GET /api/requests/{id}/audit` | 403 |

Fiecare scenariu devine un test de regresie în `server/__tests__/security/`.

## Alternative pentru autorizare

| Varianta | Descriere | Problema |
|---|---|---|
| A. Doar rolul | `requireRole('REVIEWER')` pe ruta de decizie | orice evaluator poate decide orice cerere – exact IDOR-ul pe care tema îl interzice |
| **B. Rol + acces la obiect (aleasă)** | `requireRole` în rută + în serviciu: încărcarea obiectului prin `findVisibleRequest(actor, id)` + verificarea repartizării pentru etapă | puțin mai mult cod; trebuie aplicată la fiecare rută (de aceea avem matricea de teste) |

Experiment planificat: testul S6/S7 rulat pe o variantă care verifică doar rolul (o funcție de test, nu o rută de producție) arată că decizia trece; pe varianta B, testul arată 403/404.

## Riscuri cunoscute înainte de scanare

- `MemoryStore` pentru sesiuni (fără persistență, un singur proces).
- Lipsa limitării încercărilor de autentificare (rate limiting) – de analizat în triere.
- CSRF: `sameSite=lax` blochează cookie-ul la POST cross-site; `multipart/form-data` poate fi trimis de un formular extern, dar fără cookie cross-site. Verificăm în M3.
- Antetele de securitate (CSP, `X-Content-Type-Options`, `X-Frame-Options`) lipsesc în M1. Ne așteptăm ca ZAP să le semnaleze.

## Limitele scanării automate

ZAP nu înțelege regulile de business (cine e desemnat pe etapă). De aceea verificările IDOR sunt manuale și automatizate în Jest, nu lăsate pe seama scanerului.
