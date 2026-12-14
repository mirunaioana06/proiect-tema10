# Pachetul AUD – Jurnalizare și reconstrucție

Stare: **M3 – complet.** Implementat și demonstrat la M2; la M3, cronologia este afișată în interfață (doar administrator) și verificată prin E2E. Decizia: `docs/adr/0001-audit-in-aceeasi-tranzactie.md`.

## Dovezi M3 (pe scurt)
| Dovadă | Unde | Rezultat 2026-12-14 |
|---|---|---|
| Rollback când auditul eșuează (stare + decizie recitite din SQLite) | `server/__tests__/aud/audit.test.js` | trecut |
| Editarea nu elimină decizii/motivări | același fișier | trecut |
| Jurnal nemodificabil (rute, hook-uri, triggere SQLite) | același fișier; `npm run check:idor` (`DELETE` pe jurnal → 404) | trecut |
| Cronologia completă, în ordine, **în interfață** | `server/e2e/flow.e2e.test.js`, pasul 7: 9 evenimente în ordinea exactă | trecut |
| Istoric coerent pentru toate cele 240 de cereri seed | `__tests__/integration/seed.test.js` | trecut |
| Cronologie reală din seed, în browser | ca admin, `/cereri/6` („[DEMO] Cerere aprobată, cu clarificare”) → secțiunea „Jurnal de audit” | vezi scenariul de prezentare |

### Limitele integrității jurnalului
- Nu există lanț de hash-uri sau semnătură: cine are acces la fișierul `.sqlite` poate șterge triggerele și modifica rânduri.
- Ordinea e garantată de `id`; momentul (`at`) depinde de ceasul serverului.
- Refuzurile se jurnalizează în afara tranzacției și se pot pierde dacă scrierea lor eșuează.
- Calculul datei de ridicare (după `COMMIT`) nu produce un eveniment de audit separat; data apare în detaliul cererii.

## Cerința (01-architectural-challenges.md + tema 10)
- Evenimentele importante se înregistrează cu **actor, moment, obiect, acțiune, rezultat**.
- Se reconstituie istoricul unui obiect; utilizatorii obișnuiți nu pot modifica jurnalul.
- Tema 10: **auditul se produce împreună cu schimbarea de stare**.

## Ce se înregistrează (`audit_events`)

| Câmp | Exemplu real (din `npm run demo`) |
|---|---|
| `at` | data serverului (seed-ul folosește un ceas simulat) |
| `actorId`, `actorRole` | Evaluator Doi, `REVIEWER` |
| `entityType`, `entityId` | `Request`, `241` |
| `action` | `CERERE_CREATA`, `ATASAMENT_ADAUGAT`, `CERERE_EDITATA`, `CERERE_DEPUSA`, `EVALUATOR_REPARTIZAT`, `CLARIFICARE_SOLICITATA`, `CLARIFICARE_RASPUNSA`, `ETAPA_APROBATA`, `CERERE_APROBATA`, `CERERE_RESPINSA`, `OPERATIE_REFUZATA` |
| `stage`, `fromStatus`, `toStatus` | `DECIZIE_FINALA`, `IN_EVALUARE`, `APROBATA` |
| `outcome` | `SUCCES` sau `REFUZAT` |
| `details` | identificatori (`decisionId`, `assignmentId`, `reviewerId`), lista câmpurilor editate, iar la refuzuri `attemptedAction` și `code`. **Nu** se salvează motivări, parole sau nume de fișiere |

## Cum funcționează tranzacția, pe exemplul cerut

Evaluatorul aprobă etapa finală. `runTransition()` face, în ordine:

```
BEGIN IMMEDIATE                                   -- ia blocarea de scriere
  SELECT … FROM requests WHERE id = 42            -- findVisibleRequest
  SELECT … FROM assignments WHERE … stage = 'DECIZIE_FINALA'
  -- checkTransition('DECIDE', …) → { status: 'APROBATA', auditAction: 'CERERE_APROBATA' }
  INSERT INTO decisions (…)                       -- reușește
  UPDATE requests SET status = 'APROBATA', …       -- reușește
  INSERT INTO audit_events (…)                    -- EȘUEAZĂ (în test: eroare simulată)
ROLLBACK                                          -- Sequelize anulează automat tot blocul
```

Între `BEGIN` și `COMMIT`, modificările sunt provizorii. Baza le face definitive doar la `COMMIT`, iar `COMMIT` se execută numai dacă funcția din `sequelize.transaction(...)` se termină fără excepție. Excepția din `AuditEvent.create` ajunge la Sequelize, care trimite `ROLLBACK`. Așa dispar și `INSERT INTO decisions`, și `UPDATE requests`, deși reușiseră. Clientul primește 500 cu mesaj generic și poate reîncerca.

## Dovezi reproductibile

### 1. Teste automate (`server/__tests__/aud/audit.test.js`, 10 teste)

| Test | Ce demonstrează | Rezultat |
|---|---|---|
| dacă scrierea în jurnal eșuează, starea și decizia NU rămân salvate | rollback; date recitite din SQLite cu SQL brut parametrizat; reîncercarea reușește | trecut |
| același eșec la repartizare anulează și repartizarea | rollback și pentru `assignments` | trecut |
| experiment ADR: fără tranzacție comună… | varianta B lasă starea schimbată fără eveniment | trecut (comportamentul nedorit e reprodus) |
| evenimentele sunt în ordine stabilă, iar stările se înlănțuie | `toStatus[i] = fromStatus[i+1]`, inclusiv clarificări și decizii | trecut |
| fiecare eveniment are actor, moment, obiect, acțiune și rezultat; fără date sensibile | câmpurile AUD; nu apar hash-uri, e-mailuri sau nume interne | trecut |
| doar administratorul citește jurnalul | APPLICANT/REVIEWER → 403, anonim → 401 | trecut |
| nu există rute de modificare sau ștergere a jurnalului | `PUT`/`PATCH`/`DELETE` → 404 | trecut |
| modelul refuză update și destroy pe audit și decizii | hook-uri Sequelize | trecut |
| chiar și SQL direct este refuzat de triggerele SQLite | `UPDATE`/`DELETE` brut → `RAISE(ABORT)` | trecut |
| editarea cererii în clarificări nu șterge decizia și motivarea etapei anterioare | INV-3 | trecut |

În plus, `__tests__/integration/seed.test.js` verifică pentru **toate cele 240 de cereri** din seed că istoricul se înlănțuie și se termină cu starea curentă.

### 2. Demonstrație prin API (fără interfață)

Din folderul proiectului, după `npm --prefix server run seed`, în două terminale:

```powershell
npm --prefix server run dev
```

```powershell
npm --prefix server run demo
```

Scriptul `server/scripts/demo-m2.js` parcurge fluxul complet cu cele cinci conturi demo. Include și încercările refuzate: IDOR, administratorul care încearcă să decidă, decizia dublată, vechiul evaluator. La final afișează cronologia văzută de administrator. Extras din ieșirea reală de pe 2026-12-14 (cererea #242):

```
4. solicitant2 încearcă să citească cererea (IDOR)          → HTTP 404 NOT_FOUND
5. admin încearcă să decidă (rolul nu dă drept)             → HTTP 403 ROLE_FORBIDDEN
9. evaluator1 aprobă etapa DOCUMENTE                        → HTTP 201 DEPUSA
10. evaluator1 retrimite aceeași aprobare (dublare)         → HTTP 409 STAGE_MISMATCH
12. evaluator1 (vechea repartizare) încearcă decizia finală → HTTP 403 NOT_ASSIGNED
13. evaluator2 aprobă decizia finală                        → HTTP 201 APROBATA
15. solicitant1 încearcă să citească jurnalul               → HTTP 403 ROLE_FORBIDDEN
Cronologie (11 evenimente): CERERE_CREATA → ATASAMENT_ADAUGAT → CERERE_DEPUSA → EVALUATOR_REPARTIZAT →
CLARIFICARE_SOLICITATA → CLARIFICARE_RASPUNSA → ETAPA_APROBATA → OPERATIE_REFUZATA (pasul 10) →
EVALUATOR_REPARTIZAT → OPERATIE_REFUZATA (pasul 12) → CERERE_APROBATA
```

**Notă.** Prima rulare a demonstrației a scos la iveală o problemă: retrimiterea (pasul 10) primea 403 `NOT_ASSIGNED` în loc de 409. Am mutat verificarea etapei înaintea verificării repartizării în `checkTransition`, apoi am rulat din nou demonstrația. Ieșirea de mai sus este cea de după corectare.

### 3. Raport pe stări
`GET /api/reports/status-counts` (admin) pe seed-ul implicit, conform ieșirii `npm run seed`: CIORNA 17, DEPUSA 54, IN_EVALUARE 43, CLARIFICARI_SOLICITATE 36, APROBATA 44, RESPINSA 46, total 240.

## Limite
Vezi ADR 0001. Pe scurt: nu există semnătură criptografică, refuzurile se jurnalizează separat, iar cine are acces la fișierul bazei poate ocoli protecțiile.
