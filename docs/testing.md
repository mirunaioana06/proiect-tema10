# Testare (raport final M3)

## Instrumente

| Nivel | Instrument | Justificare |
|---|---|---|
| Unitar | Jest (curs 14 s3–9) | `checkTransition` este o funcție pură, se testează fără bază de date |
| Integrare API + persistență | Jest + Supertest (curs 14 s4, s21–22) | rulează `createApp()` în proces, fără port; `supertest.agent` păstrează cookie-ul de sesiune |
| Simularea erorilor | `jest.spyOn(...).mockRejectedValueOnce` (curs 14 s10–12) | eșecul auditului, simulat doar în test |
| Baza de test | fișier SQLite temporar per proces Jest: `%TEMP%\aprobari-test-<pid>.sqlite`, recreat cu `initDb({reset:true})` la începutul fiecărui fișier de test | separată de `server/data/app.sqlite`. **De ce nu `:memory:`**: acolo Sequelize pune toate tranzacțiile pe o singură conexiune; două cereri simultane s-au amestecat și au distrus baza (problemă găsită în M2) |
| Fișiere încărcate în teste | `%TEMP%\aprobari-test-uploads-<pid>` | nu atinge `server/uploads` |
| Coverage | `jest --coverage`, provider `v8` | statements + branches fără Babel |
| E2E | `puppeteer-core` din Jest (Edge/Chrome instalat) | un browser real parcurge SPA-ul construit; `-core` nu descarcă un Chromium propriu (~150 MB) |
| Integrare externă | simulator HTTP local (`node:http`) în `holidays.test.js` | erorile (timeout, 500, format greșit) se provoacă determinist, fără rețea |

Instrumentele de testare sunt în `devDependencies` (`jest`, `supertest`, `puppeteer-core`). Aplicația folosește doar `dependencies` (`express`, `express-session`, `multer`, `sequelize`, `sqlite3`); `npm ci --omit=dev` nu instalează uneltele de test.

## Comenzi (din folderul proiectului)

```powershell
npm --prefix server test
```

```powershell
npm --prefix server run coverage
```

Raportul HTML se generează în `server/coverage/lcov-report/index.html`; folderul nu este comis.

## Rezultatul real (2026-12-15, Windows 11, Node v24.18.0, npm 11.16.0)

Rulat după dezarhivarea arhivei M3 pe calculatorul curent (`npm ci` în ambele foldere, fără erori).

La început (starea primită): `Tests: 195 passed, 195 total`. După remedierea constatării ZAP Z1 (6 teste noi în `auth.test.js`), rularea **finală**: `Test Suites: 10 passed, 10 total` · `Tests: 201 passed, 201 total` · durata ≈ 43 s (≈ 52 s cu coverage).

| Fișier de test | Teste | Ce acoperă |
|---|---:|---|
| `__tests__/unit/workflow.test.js` | 61 | tranziții valide (T1–T10), toate perechile acțiune × stare nepermisă, rol, proprietar, repartizare, retrimitere, date de intrare |
| `__tests__/health.test.js` | 5 | legătura cu SQLite, baza separată, 404 și JSON invalid, antetele de securitate |
| `__tests__/integration/attachments.test.js` | 11 | tipuri permise/interzise, semnătură falsă, 2 MB, 5 fișiere, fișiere orfane, descărcare |
| `__tests__/integration/flow.test.js` | 18 | fluxul complet depunere → … → aprobare finală, respingerea, istoricul, validarea la creare/depunere |
| `__tests__/integration/auth.test.js` | 21 | hash, login/me/logout, cookie, mesaj generic, sesiune după ștergerea utilizatorului, erori JSON, FK, UNIQUE; **regresia ZAP Z1**: NUL/caractere de control/lungimi excesive la login → 400, `' OR '1'='1` → 401 |
| `__tests__/aud/audit.test.js` | 10 | rollback la eșecul auditului, experimentul ADR, cronologie, acces, imutabilitate (rute, hook-uri, triggere), editarea nu șterge decizii |
| `__tests__/security/authorization.test.js` | 34 | neautentificat, IDOR S1–S10, evaluator nerepartizat, vechiul evaluator, admin fără decizie, clarificare străină, câmpuri interzise, decizie dublată (secvențial, 5 simultane, UNIQUE) |
| `__tests__/integration/holidays.test.js` | 15 | ziua lucrătoare (funcție pură, trecerea între ani, fusul orar), clientul HTTP față de un simulator local (succes, 500, JSON invalid, timeout 3 s, URL lipsă), aprobarea finală prin API cu serviciul căzut, ce date pleacă spre serviciu |
| `__tests__/integration/list.test.js` | 22 | paginare, filtrare, 4 sortări cu departajare după id, totaluri pe rol, parametri invalizi, raport, evaluatori |
| `__tests__/integration/seed.test.js` | 4 | ≥200 cereri, 3 roluri, ≥4 stări, exemple [DEMO], istoric coerent pentru toate cererile, reproductibilitate |
| **Total** | **201** | |

Numărul de teste pe fișier provine din raportul `jest --json` rulat pe 2026-12-15 (suma = 195 la starea primită, toate `passed`); `auth.test.js` a crescut apoi la 21, verificat în rularea finală (201).

## Test E2E (browser real)

| Element | Valoare |
|---|---|
| Fișier | `server/e2e/flow.e2e.test.js` (configurație separată: `server/e2e/jest.config.js`) |
| Instrument | `puppeteer-core` din Jest; folosește Edge sau Chrome deja instalat (`CHROME_PATH` pentru altă cale) |
| Ce rulează | SPA-ul construit (`client/dist`) servit de `createApp()` pe un port aleator, cu baza de TEST și 4 utilizatori creați de test |
| Serviciul extern | oprit (în teste nu există URL), deci UI-ul trebuie să afișeze „Estimarea datei de ridicare este momentan indisponibilă” |
| Rezultat 2026-12-15 | `Tests: 3 passed, 3 total`, la început (≈ 17 s) și în rularea finală (≈ 21 s) |

| Test | Ce demonstrează |
|---|---|
| flux complet | solicitantul creează, atașează un PDF, depune; adminul repartizează; evaluatorul A cere clarificări; solicitantul răspunde (aceeași etapă); A aprobă etapa 1 și **nu** mai vede butonul etapei 2; adminul repartizează B; B aprobă final; solicitantul vede ambele motivări după reîncărcare, fără „Jurnal de audit”; adminul vede cronologia de 9 evenimente, în ordine |
| respingere | decizia fără motivare e refuzată și eroarea apare în pagină; după respingere, interfața ascunde editarea, iar un `fetch` direct `PUT` primește 409 |
| navigare directă | `/raport` reîncărcat păstrează sesiunea (Express servește `index.html` pentru rutele SPA) |

Comenzi:

```powershell
npm --prefix client run build
```

```powershell
npm --prefix server run e2e
```

## Trasabilitate: regulă → test

| Regulă / invariantă | Test (fișier › nume) |
|---|---|
| INV-1 doar evaluatorul desemnat decide | security › S6, S7; flow › „vechiul evaluator nu poate decide etapa finală”; unit › „evaluatorul nerepartizat nu poate decide” |
| INV-2 o decizie pe etapă | security › „cinci trimiteri simultane”, „retrimiterea secvențială”, „constrângerea UNIQUE” |
| INV-3 editarea nu șterge decizii | aud › „editarea cererii în clarificări nu șterge decizia…” |
| INV-4 audit în aceeași tranzacție | aud › „dacă scrierea în jurnal eșuează…”, „același eșec la repartizare…” |
| INV-5 stările finale blochează | flow › „starea finală blochează editarea și noi decizii”; unit › „stările finale blochează orice operație” |
| INV-6 jurnal imutabil | aud › „nu există rute…”, „modelul refuză…”, „chiar și SQL direct…” |
| INV-7 acces doar la obiectele proprii | security › S1–S5, „clarificări: obiectul trebuie să aparțină cererii” |
| Administratorul nu decide | security › S8; unit › „administratorul nu poate decide” |
| Paginare cu drepturi | list › „totalurile respectă drepturile”; security › S5, „evaluatorul vede în listă doar…” |

## Coverage final (rulare reală 2026-12-15, `npm --prefix server run coverage`, după remedierea Z1 și tema nouă a interfeței)

| Metrică | Valoare | Prag propus în draft |
|---|---:|---:|
| Statements | **97,75%** | 70% |
| Branches | **93,46%** | 60% |
| Functions | 98,91% | — |
| Lines | 97,75% | — |

Pe fișiere, branches: `workflow.js` 100%, `access.js` 100%, `models/index.js` 100%, `middleware/auth.js` 100%, `upload.js` 100%, `workflowService.js` 96,49%, `requestService.js` 96,29%, `requests.js` 93,33%, `validation.js` 93,15%, `routes/auth.js` 90%, `errors.js` 86,66%, `holidays.js` 86,66%, `app.js` 75%, `audit.js` 55,55%, `config.js` 44,44%.

La starea primită (înainte de Z1) valorile erau 97,67% statements și 93,18% branches; diferența vine din cele câteva linii noi de validare și jurnalizare.

O rulare anterioară din aceeași zi (înainte de schimbarea temei) dădea 97,61% / 93,26%. Codul serverului nu s-a schimbat între cele două rulări; singura diferență pe fișiere este `config.js` (40% → 44,44% branches), care citește variabilele de mediu. Cel mai probabil cauza este fișierul local `.env` (creat pentru instanța de scanare, neversionat), care face ca alte ramuri din `config.js` să fie parcurse. Valorile pot varia deci ușor între calculatoare, în funcție de `.env`.

### Ce se măsoară și ce se exclude
- **Inclus:** tot `server/src/**/*.js`, inclusiv fișierele pe care niciun test nu le importă (`collectCoverageFrom`).
- **Exclus:** `server/src/server.js` (doar `initDb` + `listen` + mesajul de port ocupat; verificat manual: pornire normală și `EADDRINUSE` → cod 1), `server/scripts/` (seed CLI și demonstrația; rulate manual, logica seed-ului este în `src/seed/seedData.js` și este măsurată), `server/test-support/`, `server/e2e/` și `server/load/` (rulate separat), `node_modules`, configurația Jest.
- **Clientul React** nu intră în coverage: nu are teste unitare; este verificat doar prin cele 3 teste E2E.

### Lacune și riscuri
| Zonă neacoperită | Risc | Plan |
|---|---|---|
| `config.js`: ramurile de producție (lipsa `SESSION_SECRET` → oprire; secret temporar în dezvoltare) | o configurare greșită în producție ar fi descoperită abia la pornire | verificare manuală în M3, la rularea în producție |
| `app.js`: `logRequests` (dezactivat în teste) | jurnalul ar putea scrie ceva sensibil fără să știm | verificat manual: scrie doar metodă, cale, cod, durată (vezi ieșirea `npm run demo`) |
| `audit.js` 35–36: eșecul scrierii unui refuz | un refuz ar putea lipsi din jurnal | limită acceptată, documentată în ADR 0001 |
| `errors.js`: eroarea generică de upload; jurnalul erorilor 500 (inclusiv noua ramură pentru erorile SQL) | mesaj mai puțin precis; ramura de jurnal e dezactivată în teste | verificată manual pe instanța de scanare: după Z1 nicio linie `[eroare]` |
| `workflowService.js` 57–58: `createRequest` apelat de un rol greșit | ruta are deja `requireRole('APPLICANT')`; verificarea e o a doua barieră | scăzut |
| Clientul nu are teste unitare; E2E acoperă doar 3 scenarii | o regresie pe un ecran neparcurs (de ex. filtrele listei, paginarea în UI) poate scăpa | acceptat; verificare manuală prin `docs/demo-script.md` |
| Concurență doar pe decizii (5 cereri simultane) | alte operații simultane (repartizare dublă) se bazează pe același mecanism, dar nu au test de concurență | testul de încărcare (`capacity.md`) nu include repartizări; rămâne limită |
| Sesiunile în `MemoryStore` | se pierd la repornire; un singur proces | documentat |
| `holidays.js` 36: nicio zi lucrătoare în 30 de zile | imposibil cu calendarul real; excepția ar fi prinsă de `suggestPickupDate` → `null` | scăzut, netestat intenționat |
| E2E depinde de un browser instalat | pe un calculator fără Edge/Chrome testul nu pornește | mesaj clar + `CHROME_PATH` |
| Serviciul real Nager.Date | testele automate nu ating rețeaua | verificare separată `npm --prefix server run check:holidays` (rulată 2026-12-15: 16 sărbători în 2026, 17 în 2027) |

Un procent mare nu dovedește că regulile sunt corecte. Dovada vine din testele țintite din tabelul de trasabilitate.
