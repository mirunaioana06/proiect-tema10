# Cereri de adeverință – Tema 10 „Aprobări administrative și conformitate”

Proiect Tehnologii Web 2026–2027. Pachete obligatorii: **AUD** + **SEC**.

Stare: **M1** (analiză + schelet executabil). Funcționalitatea de business începe în M2.

## Structura

```
server/   Express + Sequelize + SQLite (API REST)
client/   React + Vite (SPA)
docs/     cerințe, arhitectură, ADR-uri, plan de teste, capacitate, pachete, AI
```

Documente: [cerințe](docs/requirements.md) · [corespondența cu materia](docs/curriculum-map.md) · [arhitectură](docs/architecture.md) · [AUD](docs/packages/AUD.md) · [SEC](docs/packages/SEC.md) · [teste](docs/testing.md) · [capacitate](docs/capacity.md) · [ADR](docs/adr/) · [AI](docs/ai-usage.md)

## Cerințe de mediu

- Node.js LTS (verificat cu v26.14.0) și npm 11
- Git
- Visual Studio Code: deschideți folderul proiectului cu `File → Open Folder` și folosiți terminalul integrat (`Terminal → New Terminal`), care este PowerShell pe Windows

## Instalare (PowerShell, din folderul proiectului)

```powershell
Copy-Item .env.example .env
```

```powershell
npm --prefix server ci
```

```powershell
npm --prefix client ci
```

Notă: npm 11 cere aprobarea scripturilor de instalare. Aprobarea pentru `sqlite3` este deja salvată în `server/package.json`. Dacă `sqlite3` lipsește după instalare, rulați `npm --prefix server rebuild sqlite3`.

## Rulare în dezvoltare (două terminale)

```powershell
npm --prefix server run dev
```

```powershell
npm --prefix client run dev
```

Deschideți http://localhost:5173. Pagina trebuie să arate „API Express: funcționează” și „Baza de date: conectată (SQLite 3.x)”.

## Teste

```powershell
npm --prefix server test
```

```powershell
npm --prefix server run coverage
```

Testele folosesc o bază SQLite separată, în memorie. Avertismentul `ExperimentalWarning: VM Modules` este normal: Jest rulează module ES prin această opțiune a Node.

## Build și rulare locală în producție

```powershell
npm --prefix client run build
```

```powershell
$env:NODE_ENV="production"; npm --prefix server start
```

Deschideți http://localhost:3000. Express servește atât API-ul, cât și SPA-ul construit. Pentru a reveni în dezvoltare în același terminal: `Remove-Item Env:NODE_ENV`.

## Încă nu există (M2/M3)

Seed (`npm --prefix server run seed`), autentificare, testul de încărcare (k6), scanarea ZAP, testul E2E. Comenzile se adaugă aici când există și au fost rulate.
