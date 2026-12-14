# ADR 0002 – Autorizare prin rol și prin acces la obiect

- Stare: **Acceptat (M3)**. Autorizarea este verificată prin teste și pe instanța pornită; scanarea ZAP a rulat pe 2026-12-15 (vezi `docs/packages/SEC.md` §5).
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
- ZAP nu poate verifica această decizie: nu știe că cererea 9 este a altcuiva. A scanat autentificat doar ca `solicitant1`, iar în scanarea activă nu a obținut nicio cerere străină (cererea 9 → 404 în jurnalul serverului). Matricea IDOR rămâne dovada principală.
- 404 în loc de 403 ascunde existența obiectelor, dar face depanarea puțin mai grea pentru utilizatorii legitimi.

## Completare după scanarea ZAP (2026-12-15)
| Întrebare | Rezultat |
|---|---|
| A găsit ZAP o ocolire a autorizării? | **Nu.** Nicio alertă High/Medium/Low; doar 5 alerte informative (triere în `SEC.md` §5.4) |
| A găsit altceva real? | **Da, Z1**: un octet NUL în e-mailul de la login producea 500 (SQLite tăia interogarea). Nu ține de autorizare, dar ține de validarea intrărilor din același pachet SEC |
| Remediere | `validateLogin` respinge caracterele de control și lungimile excesive (400); jurnalul nu mai conține mesajul SQL |
| Regresie | 6 teste noi în `auth.test.js`; a doua scanare: 0 răspunsuri 500 |
| Ce schimbă pentru această decizie | Nimic în modelul de autorizare. Confirmă însă regula „validare pe server pentru orice intrare, inclusiv la rutele publice”: login-ul este singura rută care pune text liber într-un `WHERE`, și tocmai acolo a apărut problema |
