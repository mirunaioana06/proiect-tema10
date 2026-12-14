# ADR 0001 – Auditul se scrie în aceeași tranzacție cu schimbarea de stare

- Stare: **Acceptat (M2)**, reconfirmat la M3: experimentul a fost rulat din nou în suita finală (195/195 la starea primită, 201/201 după remedierea SEC din 2026-12-15), iar cronologia a fost verificată și prin interfață (E2E).
- Pachet: AUD

## Problema
Tema 10 cere: „auditul se produce împreună cu schimbarea de stare”. O aprobare scrie trei lucruri: decizia (`decisions`), noua stare (`requests`) și evenimentul (`audit_events`). Dacă ele sunt scrieri independente și una eșuează la mijloc, rămâne o cerere aprobată fără urmă în jurnal, sau un jurnal care descrie ceva ce nu s-a întâmplat.

## Alternative
| # | Varianta | Pe scurt |
|---|---|---|
| A | Aceeași tranzacție Sequelize | toate scrierile primesc `{ transaction }`; eroare oriunde → ROLLBACK |
| B | Scrieri separate | întâi starea, apoi auditul |
| C | Hook `afterUpdate` pe `Request` | auditul se scrie automat, dar hook-ul nu cunoaște actorul și motivul |
| D | Trigger SQLite care inserează auditul | independent de cod, dar fără actor și cu SQL specific |

## Alegerea
**A.** `runTransition()` din `server/src/services/workflowService.js` este singurul drum prin care se schimbă o cerere: `sequelize.transaction(async (transaction) => { … Decision.create(…, {transaction}); request.save({transaction}); recordAudit(…, transaction); })`.

## Experimentul
Testele sunt în `server/__tests__/aud/audit.test.js`:

1. **„dacă scrierea în jurnal eșuează, starea și decizia NU rămân salvate”.** Se aduce o cerere la etapa finală. `jest.spyOn(AuditEvent, 'create').mockRejectedValueOnce(new Error('disc plin (simulat)'))` simulează eroarea. Evaluatorul desemnat trimite aprobarea. Apoi testul recitește din SQLite, prin SQL brut parametrizat, `status`, `currentStage`, `decidedAt`, numărul de decizii și numărul de evenimente.
2. **„experiment ADR: fără tranzacție comună…”.** Același tip de eroare, dar cu varianta B.
3. **„același eșec la repartizare anulează și repartizarea”.**

## Rezultat (rulare reală, `npm test`: 179/179 la M2, 195/195 la M3, 201/201 la rularea finală)
| Varianta | Răspuns HTTP | Starea după | Decizii după | Evenimente după |
|---|---|---|---|---|
| A (aleasă) | 500 `INTERNAL`, mesaj generic | **neschimbată** (`IN_EVALUARE`, `DECIZIE_FINALA`) | **neschimbat** (1) | **neschimbat** |
| A, reîncercare fără eroare | 201 | `APROBATA` | 2 | +1 |
| B (respinsă) | — | `DEPUSA` (schimbată) | — | **niciun eveniment nou** → stare fără urmă |

## Limite
- Integritatea jurnalului nu este criptografică (fără lanț de hash-uri). Cine are acces la fișierul `.sqlite` poate șterge triggerele și modifica rândurile.
- Ceasul serverului poate greși. Ordinea sigură este dată de `id` (autoincrement).
- Refuzurile (`OPERATIE_REFUZATA`) se scriu **în afara** tranzacției, pentru că nu există schimbare de stare de însoțit. Dacă scrierea lor eșuează, refuzul rămâne valabil, dar nu apare în jurnal.
- SQLite serializează scrierile. Tranzacțiile `IMMEDIATE` limitează capacitatea de scriere (de măsurat în M3).
- Sequelize raportează violarea unui trigger SQLite ca „Validation error”. Mesajul exact e în `err.original`. Prin API nu se poate ajunge la acest caz.
