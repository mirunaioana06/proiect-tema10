# Corespondența cerințe – materie (M1)

Surse citite: `00-general-specifications.md`, `tema10-administrative-approvals.md`, `01-architectural-challenges.md` (regula de compunere, AUD, SEC, „Evaluare și restricții”) și cele 15 prezentări din `T WEB.zip`.

**Limita verificării.** Din fiecare `.pptx` am extras automat doar textul slide-urilor. Multe slide-uri demo (de exemplu cursul 09, slide-urile 45–67, cursul 11, slide-urile 34–37, cursul 14, slide-urile 14–24) conțin cod sub formă de **imagini**. Conținutul lor nu l-am putut verifica. Nici depozitele GitHub indicate în cursuri nu le-am deschis. Când scrie „negăsit în curs”, înseamnă că nu apare în textul slide-urilor.

Legendă: **C** = susținut direct de curs · **CP** = completare cerută de proiect (cursul nu o acoperă, dar fișa o face obligatorie).

| # | Cerință (sursa) | Curs / slide verificat | Soluția minimă aleasă | Tip |
|---|---|---|---|---|
| 1 | API REST HTTP/JSON (fișa comună §2) | C01 s6–8 (Express), C08 s19–25 (parametri, query, JSON body), C08 s37–47 (colecție CRUD), C09 s9–11 (verbe, coduri, idempotență) | Express, rute pe substantive, coduri 200/201/204/400/401/403/404/409/422 | C |
| 2 | Module ES, async/await (§2) | C02 s70–77, C03 s39–52 | `"type": "module"`, `async`/`await` peste tot | C |
| 3 | Persistență relațională, asocieri, validări (§3.2) | C09 s28–44 (s31 sync/migrare, s34 findAll/where/include, s39–40 asocieri, s41 validări, s42 interogări raw parametrizate) | Sequelize + SQLite, `belongsTo`/`hasMany`, `allowNull:false`, `validate`, `unique` | C |
| 4 | Filtrare, sortare, paginare (§3.6) | C09 s14 (filtrare/sortare), s16 (limit/offset, `X-Total-Count`), s17 (căutare) | `GET /api/requests?status=&sort=-createdAt&limit=20&offset=0`, total în corp și în `X-Total-Count` | C |
| 5 | Erori coerente (§3.5) | C09 s18–19 (format erori, mesaje utile) | `{ "error": { "code", "message", "details?" } }` – fără mesaj intern (motiv de securitate) | C, adaptat |
| 6 | Autentificare și sesiune (§3.1, §6) | C08 s28–29 (`express-session`), C01 s37 (cookie-uri) | `express-session`, cookie `httpOnly`, `sameSite=lax` | C |
| 7 | Hashing parole (§6) | negăsit în curs | `crypto.scrypt` din Node (fără dependență) cu sare aleatoare și `timingSafeEqual` | CP |
| 8 | CORS documentat (§6) | C01 s41–42, C10 s14 (modulul `cors`) | Același origin: proxy Vite în dezvoltare, Express servește `client/dist` în producție. Fără `cors`. Alternativa din C10 e documentată | C + alegere |
| 9 | Middleware (autentificare, roluri, erori) | C10 s15 | `requireAuth`, `requireRole`, handler de erori | C |
| 10 | Tranzacții (invariantă AUD) | **negăsit** în textul C09 | `sequelize.transaction(async (t) => …)` | CP |
| 11 | Atașamente: încărcare (tema §2) | C05 s26–32 (formulare, `input type=file`); fără bibliotecă de upload în curs | `multer` cu limită de dimensiune + verificarea semnăturii fișierului | CP |
| 12 | SPA React + Vite (§2) | C11 s6, s10, s17–28 (componente, hooks, props, state), C11 s15 folosește **create-react-app**, nu Vite | Vite (cerut de fișa comună), componente funcționale, `useState`/`useEffect` | C + CP (Vite) |
| 13 | Navigare SPA | C12 s3–13 (`react-router-dom`, `Link`, `useParams`, `useNavigate`) | React Router în M3, când apar mai multe pagini | C |
| 14 | Formulare controlate | C12 s14–18 (formulare de editare cu stare) | `value` + `onChange`, `<label htmlFor>` | C |
| 15 | HTML semantic, CSS responsiv (§3.8) | C05 s20–21 (tag-uri structurale), C06 s43–50 (flex/grid), C07 s25–32 (media queries, layout responsiv) | CSS simplu, `flex`/`grid`, un `@media` | C |
| 16 | fetch către API extern (§3.7) | C01 s40 (`fetch`), C08 s63–67 (server care consumă API extern) | Serverul apelează Nager.Date cu `fetch` + timeout | C |
| 17 | Teste unitare și API (§4) | C14 s3–7 (Jest, `supertest`, `describe`/`test`), s21–22 (teste REST) | Jest + Supertest, SQLite `:memory:` pentru teste | C |
| 18 | Mock/spy pentru eșecul auditului | C14 s10–12 (`jest.fn`, `jest.spyOn`) | `jest.spyOn(AuditEvent, 'create')` care aruncă eroare | C |
| 19 | E2E prin interfață (§4) | C14 s4 (`jest-puppeteer`) | Puppeteer rulat din Jest (M3) | C |
| 20 | Coverage statements + branches (§4) | negăsit în curs | `jest --coverage` cu provider `v8` | CP |
| 21 | Test de încărcare, 3 niveluri (§5) | negăsit în curs; fișa propune k6 sau Artillery | k6 (binar separat, nu e dependență a aplicației) – M3 | CP |
| 22 | Scanare OWASP ZAP (SEC) | negăsit în curs | ZAP desktop, doar pe `localhost` – M3 | CP |
| 23 | Secrete (§6, §9) | negăsit în curs | `.env` necomis, `.env.example`, `process.loadEnvFile` din Node (fără `dotenv`) | CP |

## Dependențe ale aplicației și instrumente de verificare

| Categorie | Pachet | De ce |
|---|---|---|
| Aplicație – server | `express`, `sequelize`, `sqlite3`, `express-session` | rândurile 1, 3, 6 |
| Aplicație – server (M2) | `multer` | rândul 11 |
| Aplicație – client | `react`, `react-dom`, `react-router-dom` (M3) | rândurile 12–13 |
| Instrument de build | `vite`, `@vitejs/plugin-react` | cerut de fișa comună |
| Verificare (devDependencies) | `jest`, `supertest`, `puppeteer` (M3) | rândurile 17–19 |
| Verificare (în afara proiectului) | k6, OWASP ZAP | rândurile 21–22; se instalează separat, nu intră în `package.json` |

Nu folosim TypeScript, Redux (prezentat în C12 s37–51, dar nu e necesar), WebSocket (C13), framework-uri CSS, Docker sau microservicii.
