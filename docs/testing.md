# Plan de testare

Stare: **M1**. Singurul test existent este testul de conexiune `server/__tests__/health.test.js`.

## Instrumente

| Nivel | Instrument | Justificare |
|---|---|---|
| Unitar | Jest (curs 14 s3–9) | funcția de reguli este pură, deci se testează fără bază de date |
| Integrare API + persistență | Jest + Supertest (curs 14 s4, s21–22) | rulează aplicația Express în proces, fără port deschis |
| Baza de test | SQLite `:memory:` (`NODE_ENV=test`) | separată de `data/app.sqlite`; se recreează la fiecare fișier de test |
| E2E | Puppeteer din Jest (curs 14 s4 menționează `jest-puppeteer`) | singurul instrument E2E din curs; un singur runner pentru toate testele |
| Coverage | `jest --coverage`, provider `v8` | statements + branches fără transformare Babel |
| Simulator extern | mic server Express pornit în test | erori deterministe fără rețea |

## Matrice de teste (de implementat în M2/M3)

| Zonă | Cazuri |
|---|---|
| Reguli (unitare) | fiecare rând T1–T11 valid; fiecare acțiune din fiecare stare nepermisă; actor greșit (rol, proprietar, repartizare, etapă); `stage` nepotrivit; stări finale; motivare scurtă |
| Validare | câmpuri lipsă/prea lungi; `purpose`, `status`, `sort` necunoscute; `limit` în afara 1–100; `id` nenumeric |
| Autentificare | parolă greșită (401 generic); sesiune lipsă (401); deconectare invalidează sesiunea |
| Autorizare / IDOR | scenariile S1–S10 din `packages/SEC.md` |
| Persistență | `UNIQUE(requestId, stage)` pe decizii; FK; trigger audit |
| AUD | rollback la eșecul auditului; cronologie; acces; imutabilitate; editarea nu șterge decizii |
| Repetare | depunere de două ori; decizie retrimisă; răspuns la clarificare de două ori |
| Paginare | `total` corect pe rol; ordine; ultima pagină; listă goală |
| Atașamente | tip interzis; semnătură falsă (`.pdf` cu conținut text); >2 MB; al 6-lea fișier; descărcare străină |
| Extern | simulator OK, 500, timeout, JSON invalid → aprobarea reușește în toate cazurile |
| E2E | autentificare solicitant → creare → atașare → depunere → admin repartizează → evaluator aprobă etapa 1 → admin repartizează etapa 2 → evaluator aprobă → solicitantul vede „Aprobată” și motivarea |

## Coverage

- Se măsoară pe `server/src/**` (cod propriu).
- Excluderi propuse: `src/server.js` (doar pornire), `src/seed/**` (script de date), configurația. Fiecare excludere se justifică în raport.
- Pragurile de 70% / 60% sunt **propuse în draft**. Le raportăm, dar nu le considerăm dovadă de corectitudine.
