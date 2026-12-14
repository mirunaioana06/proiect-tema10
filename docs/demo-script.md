# Scenariu de prezentare (~5 minute)

## Pregătire (înainte de prezentare, ~2 minute)

```powershell
npm --prefix server run seed -- --reset
```

```powershell
npm --prefix client run build
```

```powershell
$env:NODE_ENV="production"; npm --prefix server start
```

- `SESSION_SECRET` completat în `.env`; `HOLIDAYS_API_URL` lăsat implicit (cu internet, aprobarea finală afișează data de ridicare; fără internet, apare mesajul de estimare indisponibilă – ambele sunt comportamente corecte).
- Un PDF mic, sintetic, pe Desktop (de ex. `adeverinta-test.pdf`).
- Trei ferestre de browser **separate** (de ex. una normală, una InPrivate, alt browser), ca fiecare cont să aibă cookie-ul lui. Parola tuturor conturilor: `Demo-Local-2026!`.
- Adresa: http://localhost:3000 (dacă portul e ocupat: `$env:PORT="3100"`).

Cererile seed folosite (id-uri stabile după `seed --reset`):

| Id | Titlu | Stare | Rol în demo |
|---|---|---|---|
| 5 | [DEMO] Etapa finală, așteaptă repartizare | Depusă, etapa 2 | adminul repartizează, evaluatorul aprobă final |
| 6 | [DEMO] Cerere aprobată, cu clarificare | Aprobată | cronologie completă (9 evenimente, cu clarificare) |
| 9 | cerere a lui `solicitant2` | — | încercarea IDOR |

## Desfășurare

| Timp | Cont | Acțiune | Ce se vede |
|---|---|---|---|
| 0:00–0:30 | — | Prezentare: cereri de adeverință, 3 roluri, 2 etape (Verificarea documentelor → Decizia finală), pachetele AUD + SEC | — |
| 0:30–1:45 | `solicitant1@exemplu.test` | Login → lista: filtru „Aprobată”, apoi sortare și pagina 2 → „Cerere nouă”: titlu, scop „Angajare”, detalii → „Salvează ciorna” → atașează PDF-ul → „Depune cererea” | lista arată doar cererile proprii și totalul; stările se schimbă Ciornă → Depusă; mesaje de confirmare după recitirea datelor |
| 1:45–2:00 | `solicitant1` | Bara de adrese: `/cereri/9` | „Elementul nu există sau nu aveți acces la el.” (404, nu 403: nu aflăm nici că există) |
| 2:00–2:45 | `admin@exemplu.test` | `/cereri/5` → alege `Evaluator Doi` → „Repartizează”. Apoi `/cereri/6` → secțiunea „Jurnal de audit” | starea devine „În evaluare”; cronologia cererii 6: creare, atașament, depunere, repartizare, clarificare solicitată, răspuns, etapa 1 aprobată, repartizare, aprobare finală, fiecare cu actor, moment, etapă, stare înainte/după |
| 2:45–3:00 | `admin` | meniul „Raport pe stări” | numărul de cereri pe fiecare stare și totalul (suma = total). Adminul **nu** are butoane de decizie |
| 3:00–4:00 | `evaluator2@exemplu.test` | Lista (doar cererile repartizate lui) → `/cereri/5` → apasă întâi „Aprobă final cererea” **fără** motivare, apoi scrie o motivare de ≥10 caractere și aprobă | eroarea „Motivarea trebuie să aibă cel puțin 10 caractere”, starea neschimbată; apoi „Aprobată” și data sugerată de ridicare (sau mesajul de estimare indisponibilă) |
| 4:00–4:30 | `solicitant1` | `/cereri/5`, apoi reîncărcare (F5) | decizia, motivarea, etapa, data de ridicare; sesiunea rămâne după reîncărcare; fără jurnal de audit |
| 4:30–5:00 | — | Dovezile (tabelul de mai jos) | — |

Dacă e timp: în fereastra solicitantului, pe cererea 5 (aprobată), deschideți consola browserului (F12) și rulați un `fetch('/api/requests/5', {method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({title:'Modific dupa aprobare', purpose:'BURSA'})}).then(r => r.status)` → **409**: serverul refuză chiar dacă interfața e ocolită.

## Fișierele care dovedesc fiecare cerință

| Ce | Fișier |
|---|---|
| **AUD**: audit în aceeași tranzacție, cronologie, imutabilitate | `docs/packages/AUD.md`, `docs/adr/0001-audit-in-aceeasi-tranzactie.md`, `server/__tests__/aud/audit.test.js`, `server/src/services/workflowService.js` (`runTransition`) |
| **SEC**: autorizare rol + obiect, IDOR, ZAP | `docs/packages/SEC.md`, `docs/adr/0002-autorizare-rol-si-obiect.md`, `server/__tests__/security/authorization.test.js`, `server/scripts/idor-check.js`, `docs/packages/zap/zap-inainte.html`, `docs/packages/zap/zap-dupa.html` |
| Regulile fluxului | `server/src/domain/workflow.js` (`checkTransition`), `server/__tests__/unit/workflow.test.js` |
| Teste și coverage | `docs/testing.md` (201 teste, 97,61% statements, 93,26% branches), `server/e2e/flow.e2e.test.js` (3 teste E2E) |
| Performanță | `docs/capacity.md`, `server/load/results/load-2026-12-14T21-51-04-774Z.json` |
| Integrarea externă | `server/src/services/holidays.js`, `server/__tests__/integration/holidays.test.js`, `docs/architecture.md` §6 |
| Raportul final | `docs/milestones/M3.md` |
