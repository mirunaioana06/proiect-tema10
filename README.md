# Cereri de adeverință – Tema 10 „Aprobări administrative și conformitate”

Proiect Tehnologii Web 2026–2027. Pachete obligatorii: **AUD** + **SEC**.

Stare: **M3** – aplicație completă (SPA React + API Express), integrare externă Nager.Date, teste unitare/integrare/E2E, test de încărcare, scanare OWASP ZAP cu triere și remediere. Raportul final: [docs/milestones/M3.md](docs/milestones/M3.md).

## Structura

```
server/   Express 5 + Sequelize + SQLite (API REST; în producție servește și SPA-ul)
  src/domain/workflow.js     regulile fluxului (funcție pură checkTransition)
  src/services/              tranzacții + audit, autorizare pe obiect, Nager.Date
  src/routes/                rutele /api
  scripts/                   seed, demonstrația M2, check:holidays, check:idor
  __tests__/                 teste Jest + Supertest (201)
  e2e/                       test E2E prin browser (puppeteer-core)
  load/                      testul de încărcare și rezultatele lui
client/   React + Vite + react-router-dom (SPA)
docs/     cerințe, arhitectură, ADR, teste, capacitate, pachete AUD/SEC, AI, demo, etape
```

Documente: [cerințe](docs/requirements.md) · [corespondența cu materia](docs/curriculum-map.md) · [arhitectură și API](docs/architecture.md) · [AUD](docs/packages/AUD.md) · [SEC](docs/packages/SEC.md) · [teste](docs/testing.md) · [capacitate](docs/capacity.md) · [ADR](docs/adr/) · [AI](docs/ai-usage.md) · [scenariu demo](docs/demo-script.md) · [raport M2](docs/milestones/M2.md) · [raport M3](docs/milestones/M3.md)

## Cerințe de mediu

- Node.js LTS ≥ 22 și npm 11 (verificat cu Node v26.14.0 și, la 2026-12-15, cu v24.18.0)
- Git
- Microsoft Edge sau Google Chrome (doar pentru testul E2E)
- Visual Studio Code: `File → Open Folder` pe folderul proiectului, apoi `Terminal → New Terminal` (PowerShell)
- Opțional, doar pentru scanarea SEC: OWASP ZAP 2.17 și Java 17+

Toate comenzile de mai jos se rulează **din folderul proiectului** (cel care conține `server/` și `client/`).

## 1. Instalare

```powershell
Copy-Item .env.example .env
```

```powershell
npm --prefix server ci
```

```powershell
npm --prefix client ci
```

Completați `SESSION_SECRET` în `.env` (obligatoriu în producție). Un secret se poate genera cu:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

npm 11 cere aprobarea scripturilor de instalare; aprobarea pentru `sqlite3` este salvată în `server/package.json`. Dacă `sqlite3` lipsește după instalare:

```powershell
npm --prefix server rebuild sqlite3
```

## 2. Date de demonstrație (seed)

```powershell
npm --prefix server run seed
```

Comanda creează 240 de cereri sintetice cu istoric complet, plus 7 exemple ușor de găsit (titlul începe cu `[DEMO]`, id-urile 1–7). **Refuză** să ruleze dacă baza conține deja date. Pentru reconstruire, opriți serverul și rulați:

```powershell
npm --prefix server run seed -- --reset
```

`--reset` face mai întâi o copie `server/data/app.sqlite.bak-<dată>`.

### Conturi demo (doar locale, date sintetice)

| Rol | E-mail |
|---|---|
| Solicitant | `solicitant1@exemplu.test`, `solicitant2@exemplu.test` |
| Evaluator | `evaluator1@exemplu.test`, `evaluator2@exemplu.test` |
| Administrator | `admin@exemplu.test` |

Parola implicită de demonstrație, creată de seed, este `Demo-Local-2026!`. Nu este un secret real și nu se folosește în afara calculatorului local. Se poate schimba cu `SEED_PASSWORD` în `.env`, înainte de seed.

## 3. Rulare în dezvoltare (două terminale)

```powershell
npm --prefix server run dev
```

```powershell
npm --prefix client run dev
```

Deschideți http://localhost:5173. Vite trimite `/api` către Express (3000) prin proxy, deci browserul vede o singură origine.

### Ecranele SPA

| Adresă | Ecran | Cine |
|---|---|---|
| `/autentificare` | autentificare cu e-mail și parolă; mesaj la sesiune expirată | oricine |
| `/` | lista cererilor vizibile: filtru de stare, sortare, paginare, total | toți (fiecare își vede cererile) |
| `/cereri/noua`, `/cereri/:id/editare` | formularul cererii (titlu, scop, detalii) | solicitant |
| `/cereri/:id` | detaliul: stare, etapă, documente, decizii și motivări, clarificări, evaluatori, data sugerată de ridicare; **acțiunile depind de rol** (atașare, depunere, răspuns / repartizare / clarificare, aprobare, respingere); jurnalul de audit doar pentru administrator | toți, după drepturi |
| `/raport` | numărul de cereri pe stări și totalul | administrator |
| `/stare` | starea serverului și a bazei de date | oricine |

## 4. Teste

```powershell
npm --prefix server test
```

```powershell
npm --prefix server run coverage
```

Testele folosesc o bază SQLite separată (fișier temporar în `%TEMP%`) și nu ating `server/data/app.sqlite`. Avertismentul `ExperimentalWarning: VM Modules` este normal. Raport HTML de coverage: `server/coverage/lcov-report/index.html`.

Test E2E (construiește întâi clientul; folosește Edge sau Chrome instalat, altă cale prin `CHROME_PATH`):

```powershell
npm --prefix client run build
```

```powershell
npm --prefix server run e2e
```

Rezultatele reale și ce acoperă fiecare suită: [docs/testing.md](docs/testing.md).

## 5. Verificări pe instanța pornită

Cu serverul pornit (`npm --prefix server run dev`) și seed-ul rulat, într-un al doilea terminal:

```powershell
npm --prefix server run check:idor
```

10 cereri neautorizate + amprenta SHA-256 a tabelelor înainte și după ([SEC.md](docs/packages/SEC.md) §4).

Verificarea reală a serviciului de sărbători (trimite doar anul și „RO” către date.nager.at):

```powershell
npm --prefix server run check:holidays
```

Demonstrația M2 prin API (fără interfață):

```powershell
npm --prefix server run demo
```

## 6. Test de încărcare

Scriptul pornește singur serverul (port 3100, bază separată `server/data/load.sqlite`, serviciul extern oprit) și durează ~4,5 minute:

```powershell
npm --prefix server run load
```

Rezultatele se scriu în `server/load/results/`; interpretarea este în [docs/capacity.md](docs/capacity.md).

## 7. Build și rulare locală în producție

```powershell
npm --prefix client run build
```

```powershell
$env:NODE_ENV="production"; npm --prefix server start
```

Serverul pornește doar dacă există `SESSION_SECRET` în `.env`. Deschideți http://localhost:3000: Express servește SPA-ul și API-ul pe aceeași origine, iar navigarea directă la o adresă internă (de ex. `/cereri/6`) funcționează și după reîncărcare. Dacă portul 3000 este ocupat, serverul se oprește cu un mesaj clar; folosiți alt port, de ex. `$env:PORT="3100"`. Pentru a reveni în dezvoltare în același terminal: `Remove-Item Env:NODE_ENV`.

## 8. Scanarea OWASP ZAP (pachetul SEC)

Pașii compleți, cu bază separată pentru scanare, sunt în [docs/packages/SEC.md](docs/packages/SEC.md) §5. Pe scurt, cu serverul de producție pornit pe un port local:

```powershell
powershell -ExecutionPolicy Bypass -File docs\packages\zap\run-zap.ps1 -Target http://localhost:3100 -ReportFile zap-dupa
```
