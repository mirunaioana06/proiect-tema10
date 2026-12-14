# Cereri de adeverință – Tema 10 „Aprobări administrative și conformitate”

Proiect Tehnologii Web 2026–2027. Pachete obligatorii: **AUD** + **SEC**.

Stare: **M2** – backend funcțional, persistență, reguli, autentificare, teste și dovada AUD. Interfața este încă pagina de stare din M1; SPA-ul complet vine în M3.

## Structura

```
server/   Express + Sequelize + SQLite (API REST)
  src/domain/workflow.js     regulile fluxului (funcție pură)
  src/services/              tranzacții, audit, autorizare pe obiect
  src/routes/                rutele /api
  scripts/                   seed și demonstrația M2 prin API
  __tests__/                 teste Jest + Supertest
client/   React + Vite (SPA)
docs/     cerințe, arhitectură, ADR, teste, capacitate, pachete, AI, etape
```

Documente: [cerințe](docs/requirements.md) · [corespondența cu materia](docs/curriculum-map.md) · [arhitectură și API](docs/architecture.md) · [AUD](docs/packages/AUD.md) · [SEC](docs/packages/SEC.md) · [teste](docs/testing.md) · [capacitate](docs/capacity.md) · [ADR](docs/adr/) · [AI](docs/ai-usage.md) · [raport M2](docs/milestones/M2.md)

## Cerințe de mediu

- Node.js LTS (verificat cu v26.14.0) și npm 11
- Git
- Visual Studio Code: `File → Open Folder` pe folderul proiectului, apoi `Terminal → New Terminal` (PowerShell)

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

Opțional: completați `SESSION_SECRET` în `.env` (obligatoriu doar în producție). Notă: npm 11 cere aprobarea scripturilor de instalare; aprobarea pentru `sqlite3` este salvată în `server/package.json`. Dacă `sqlite3` lipsește după instalare: `npm --prefix server rebuild sqlite3`.

## 2. Date de demonstrație (seed)

```powershell
npm --prefix server run seed
```

Comanda creează 240 de cereri sintetice cu istoric complet, plus 7 exemple ușor de găsit (titlul începe cu `[DEMO]`). **Refuză** să ruleze dacă baza conține deja date. Pentru reconstruire, opriți serverul și rulați:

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

Parola implicită de demonstrație este `Demo-Local-2026!`. Nu este un secret real și nu se folosește în afara calculatorului local. Se poate schimba cu `SEED_PASSWORD` în `.env`, înainte de seed.

## 3. Rulare în dezvoltare (două terminale)

```powershell
npm --prefix server run dev
```

```powershell
npm --prefix client run dev
```

http://localhost:5173 afișează starea serverului și a bazei de date.

## 4. Demonstrația M2 prin API (fără interfață)

Cu serverul pornit și seed-ul rulat, într-un al doilea terminal:

```powershell
npm --prefix server run demo
```

Scriptul parcurge fluxul complet, inclusiv încercările refuzate, și afișează cronologia AUD. Detalii: [docs/packages/AUD.md](docs/packages/AUD.md).

## 5. Teste și coverage

```powershell
npm --prefix server test
```

```powershell
npm --prefix server run coverage
```

Testele folosesc o bază SQLite separată (fișier temporar în `%TEMP%`) și nu ating `server/data/app.sqlite`. Avertismentul `ExperimentalWarning: VM Modules` este normal: Jest rulează module ES prin această opțiune a Node. Raport HTML: `server/coverage/lcov-report/index.html`.

## 6. Build și rulare locală în producție

```powershell
npm --prefix client run build
```

```powershell
$env:NODE_ENV="production"; npm --prefix server start
```

În producție, serverul pornește doar dacă există `SESSION_SECRET` în `.env`. Deschideți http://localhost:3000. Pentru a reveni în dezvoltare în același terminal: `Remove-Item Env:NODE_ENV`.

## Ce urmează în M3

SPA completă, integrarea Nager.Date cu simulator, test E2E, scanarea OWASP ZAP, testul de încărcare k6 și ADR-ul SEC. Lista completă este în [docs/milestones/M2.md](docs/milestones/M2.md).
