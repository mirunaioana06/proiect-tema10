# Testare (actualizat la M3)

## Instrumente

| Nivel | Instrument | Justificare |
|---|---|---|
| Unitar | Jest (curs 14 s3–9) | `checkTransition` este o funcție pură, se testează fără bază de date |
| Integrare API + persistență | Jest + Supertest (curs 14 s4, s21–22) | rulează `createApp()` în proces, fără port; `supertest.agent` păstrează cookie-ul de sesiune |
| Simularea erorilor | `jest.spyOn(...).mockRejectedValueOnce` (curs 14 s10–12) | eșecul auditului, simulat doar în test |
| Baza de test | fișier SQLite temporar per proces Jest: `%TEMP%\aprobari-test-<pid>.sqlite`, recreat cu `initDb({reset:true})` la începutul fiecărui fișier de test | separată de `server/data/app.sqlite`. **De ce nu `:memory:`**: acolo Sequelize pune toate tranzacțiile pe o singură conexiune; două cereri simultane s-au amestecat și au distrus baza (problemă găsită în M2) |
| Fișiere încărcate în teste | `%TEMP%\aprobari-test-uploads-<pid>` | nu atinge `server/uploads` |
| Coverage | `jest --coverage`, provider `v8` | statements + branches fără Babel |
| E2E | Puppeteer din Jest – **M3** | — |

Instrumentele de testare sunt în `devDependencies` (`jest`, `supertest`). Aplicația folosește doar `dependencies`.

## Comenzi (din folderul proiectului)

```powershell
npm --prefix server test
```

```powershell
npm --prefix server run coverage
```

Raportul HTML se generează în `server/coverage/lcov-report/index.html`; folderul nu este comis.

## Rezultatul real (2026-12-14, Windows 11, Node v26.14.0)

`Test Suites: 9 passed, 9 total` · `Tests: 179 passed, 179 total` · durata ≈ 15 s. Suita a fost rulată de 3 ori la rând fără eșecuri, inclusiv testul de concurență.

| Fișier de test | Teste | Ce acoperă |
|---|---:|---|
| `__tests__/unit/workflow.test.js` | 61 | tranziții valide (T1–T10), toate perechile acțiune × stare nepermisă, rol, proprietar, repartizare, retrimitere, date de intrare |
| `__tests__/integration/flow.test.js` | 18 | fluxul complet depunere → … → aprobare finală, respingerea, istoricul, validarea la creare/depunere |
| `__tests__/integration/auth.test.js` | 15 | hash, login/me/logout, cookie, mesaj generic, sesiune după ștergerea utilizatorului, erori JSON, FK, UNIQUE |
| `__tests__/integration/attachments.test.js` | 11 | tipuri permise/interzise, semnătură falsă, 2 MB, 5 fișiere, fișiere orfane, descărcare |
| `__tests__/integration/list.test.js` | 22 | paginare, filtrare, 4 sortări cu departajare după id, totaluri pe rol, parametri invalizi, raport, evaluatori |
| `__tests__/integration/seed.test.js` | 4 | ≥200 cereri, 3 roluri, ≥4 stări, exemple [DEMO], istoric coerent pentru toate cererile, reproductibilitate |
| `__tests__/security/authorization.test.js` | 34 | neautentificat, IDOR S1–S10, evaluator nerepartizat, vechiul evaluator, admin fără decizie, clarificare străină, câmpuri interzise, decizie dublată (secvențial, 5 simultane, UNIQUE) |
| `__tests__/aud/audit.test.js` | 10 | rollback la eșecul auditului, experimentul ADR, cronologie, acces, imutabilitate (rute, hook-uri, triggere), editarea nu șterge decizii |
| `__tests__/health.test.js` | 4 | legătura cu SQLite, baza separată, 404 și JSON invalid |

Numărul de teste pe fișier provine din raportul `jest --json` (suma = 179).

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

## Coverage (rulare reală, `npm --prefix server run coverage`)

| Metrică | Valoare | Prag propus în draft |
|---|---:|---:|
| Statements | **97,56%** | 70% |
| Branches | **93,76%** | 60% |
| Functions | 98,79% | — |
| Lines | 97,56% | — |

Pe fișiere, branches: `workflow.js` 100%, `access.js` 100%, `auth.js` (middleware) 100%, `upload.js` 100%, `workflowService.js` 96,15%, `requestService.js` 96,29%, `requests.js` 93,33%, `validation.js` 92,64%, `errors.js` 86,66%, `app.js` 66,66%, `audit.js` 55,55%, `config.js` 44,44%.

### Ce se măsoară și ce se exclude
- **Inclus:** tot `server/src/**/*.js`, inclusiv fișierele pe care niciun test nu le importă (`collectCoverageFrom`).
- **Exclus:** `server/src/server.js` (doar `initDb` + `listen`; verificat manual prin pornirea serverului), `server/scripts/` (seed CLI și demonstrația; rulate manual, logica seed-ului este în `src/seed/seedData.js` și este măsurată), `server/test-support/`, `node_modules`, configurația Jest.

### Lacune și riscuri
| Zonă neacoperită | Risc | Plan |
|---|---|---|
| `config.js`: ramurile de producție (lipsa `SESSION_SECRET` → oprire; secret temporar în dezvoltare) | o configurare greșită în producție ar fi descoperită abia la pornire | verificare manuală în M3, la rularea în producție |
| `app.js`: `logRequests` (dezactivat în teste) | jurnalul ar putea scrie ceva sensibil fără să știm | verificat manual: scrie doar metodă, cale, cod, durată (vezi ieșirea `npm run demo`) |
| `audit.js` 35–36: eșecul scrierii unui refuz | un refuz ar putea lipsi din jurnal | limită acceptată, documentată în ADR 0001 |
| `errors.js`: eroarea generică de upload; jurnalul erorilor 500 | mesaj mai puțin precis | scăzut |
| `workflowService.js` 57–58: `createRequest` apelat de un rol greșit | ruta are deja `requireRole('APPLICANT')`; verificarea e o a doua barieră | scăzut |
| **Nimic din client** nu e testat automat | interfața completă vine în M3 | E2E Puppeteer în M3 |
| Concurență doar pe decizii (5 cereri simultane) | alte operații simultane (repartizare dublă) se bazează pe același mecanism, dar nu au test de concurență | test de încărcare în M3 |
| Sesiunile în `MemoryStore` | se pierd la repornire; un singur proces | documentat |
| Integrarea externă | încă neimplementată | M3, cu simulator |

Un procent mare nu dovedește că regulile sunt corecte. Dovada vine din testele țintite din tabelul de trasabilitate.
