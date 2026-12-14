# ADR 0002 – Autorizare prin rol și prin acces la obiect

- Stare: **Acceptat (M3)**. Partea de autorizare este verificată. Partea ZAP a pachetului SEC este **nerulată** (vezi `docs/packages/SEC.md`).
- Pachet: SEC

## Problema
Verificarea rolului spune doar *ce fel* de utilizator face cererea, nu dacă are voie la *această* cerere. Tema 10 cere ca numai evaluatorul desemnat să decidă o etapă, iar solicitantul să vadă doar ce e al lui.

## Alternative
| # | Varianta | Consecință |
|---|---|---|
| A | Doar rolul (`requireRole('REVIEWER')` pe ruta de decizie) | orice evaluator decide orice cerere; orice solicitant citește orice cerere schimbând `id`-ul |
| B | Rol + acces la obiect | puțin mai mult cod, dar refuză IDOR |
| C | Doar filtrare în interfață | nu protejează nimic: API-ul poate fi apelat direct |

## Alegerea
**B**, în trei straturi:
1. `requireRole` în rută (403);
2. `findVisibleRequest(actor, id)` în `services/access.js` (404 pentru obiecte nevizibile; aceeași regulă și în `visibilityWhere` pentru listă și total);
3. `checkTransition` în `domain/workflow.js`: proprietar sau evaluator desemnat pentru etapa curentă (403), etapa trimisă = etapa curentă (409).

Pentru obiectele copil (atașament, clarificare), căutarea folosește **și** `requestId` din URL.

## Experiment
1. Testul `S6` din `authorization.test.js`: evaluatorul 3, nerepartizat, primește `404` la decizie, iar numărul de decizii rămâne 0. Cu varianta A, aceeași cerere ar fi trecut de `requireRole('REVIEWER')`, singura verificare. Rezultatul se vede în tabel: S8 (administratorul) este oprit de rol, S6 și S7 doar de verificarea obiectului.
2. `npm run check:idor` pe instanța pornită: 10/10 refuzuri corecte, amprenta tabelelor din SQLite neschimbată.

## Rezultat (2026-12-14)
| Scenariu | Oprit de rol? | Oprit de obiect? | Răspuns |
|---|---|---|---|
| S8 admin decide | da | — | 403 |
| S6 evaluator nerepartizat decide | **nu** (are rolul REVIEWER) | da | 404 |
| S7 fostul evaluator decide etapa 2 | **nu** | da | 403 `NOT_ASSIGNED` |
| S1/S2 solicitant citește cererea/fișierul altuia | **nu** (are rolul APPLICANT) | da | 404 |

Trei din cele patru scenarii ar fi trecut cu varianta A. Asta justifică alegerea.

## Limite
- Corectitudinea depinde de folosirea `findVisibleRequest` în fiecare serviciu nou. Matricea de teste este plasa de siguranță, dar o rută nouă fără test poate scăpa.
- Scanarea ZAP, care ar acoperi alte clase de probleme (antete, injecții), nu a fost rulată.
- 404 în loc de 403 ascunde existența obiectelor, dar face depanarea puțin mai grea pentru utilizatorii legitimi.
