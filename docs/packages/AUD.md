# Pachetul AUD – Jurnalizare și reconstrucție

Stare: **M1 – proiectare**. Nimic din acest document nu este încă implementat sau măsurat.

## Cerința (01-architectural-challenges.md + tema 10)

- Evenimentele importante se înregistrează cu **actor, moment, obiect, acțiune, rezultat**.
- Se reconstituie istoricul unui obiect.
- Utilizatorii obișnuiți nu pot modifica jurnalul.
- Tema 10: **auditul se produce împreună cu schimbarea de stare**.

## Ce înregistrăm

| Câmp | Exemplu |
|---|---|
| `at` | `2027-03-02T09:14:05.120Z` |
| `actorId`, `actorRole` | `17`, `REVIEWER` (null pentru seed/sistem) |
| `entityType`, `entityId` | `Request`, `42` |
| `action` | `CERERE_DEPUSA`, `EVALUATOR_REPARTIZAT`, `CLARIFICARE_SOLICITATA`, `CLARIFICARE_RASPUNSA`, `ETAPA_APROBATA`, `CERERE_APROBATA`, `CERERE_RESPINSA`, `CERERE_EDITATA`, `ATASAMENT_ADAUGAT`, `OPERATIE_REFUZATA`, `AUTENTIFICARE_ESUATA` |
| `stage`, `fromStatus`, `toStatus` | `DOCUMENTE`, `IN_EVALUARE`, `DEPUSA` |
| `outcome` | `SUCCES` sau `REFUZAT` |
| `details` | `{ "decisionId": 8 }` – doar identificatori, fără motivări, parole sau nume de fișiere |

Ordinea cronologică se reconstituie după `id` (autoincrement, monoton în SQLite), apoi după `at`. Nu ne bazăm doar pe ceas.

## Alternative

| Varianta | Descriere | Avantaje | Dezavantaje |
|---|---|---|---|
| **A. Aceeași tranzacție (aleasă)** | Serviciul face `request.update(...)` și `AuditEvent.create(...)` în același `sequelize.transaction` | atomicitate: ambele sau niciuna; ușor de explicat și de testat | fiecare serviciu trebuie să cheme auditul (risc de uitare – acoperit de teste) |
| B. Scriere separată | Se salvează starea, apoi auditul, fără tranzacție comună | cod mai simplu | dacă auditul eșuează, starea s-a schimbat fără urmă – încalcă tema 10 §3 |
| C. Hook Sequelize `afterUpdate` | Modelul `Request` scrie automat auditul | nu se poate uita | actorul și motivul nu sunt disponibile în hook fără trucuri; tranzacția trebuie oricum propagată; logică ascunsă, greu de explicat |
| D. Trigger SQLite care scrie auditul | Baza scrie un rând la fiecare `UPDATE` | independent de cod | trigger-ul nu știe actorul; SQL specific SQLite |

## Exemplul cerut: salvarea jurnalului eșuează

```
BEGIN
  UPDATE requests SET status='APROBATA' WHERE id=42      -- reușește
  INSERT INTO decisions (...)                             -- reușește
  INSERT INTO audit_events (...)                          -- EȘUEAZĂ (de ex. disc plin, constrângere)
ROLLBACK                                                  -- Sequelize anulează automat tot blocul
```
Rezultat: cererea rămâne `IN_EVALUARE`, nu există decizie, clientul primește 500, iar operația poate fi reîncercată. În varianta B, cererea ar rămâne `APROBATA` fără niciun eveniment de audit.

Evenimentele `REFUZAT` (de exemplu un evaluator nerepartizat încearcă să decidă) nu au schimbare de stare. Ele se scriu **separat**, după refuz. Dacă scrierea lor eșuează, refuzul rămâne valabil. Limita este documentată.

## Protecția jurnalului

1. Nu există rute `PUT`/`PATCH`/`DELETE` pentru audit; `GET /api/requests/:id/audit` doar pentru `ADMIN`.
2. Hook-uri `beforeUpdate`/`beforeDestroy`/`beforeBulkUpdate`/`beforeBulkDestroy` pe model aruncă eroare.
3. Trigger SQLite (`CREATE TRIGGER ... BEFORE UPDATE ON audit_events BEGIN SELECT RAISE(ABORT, 'audit imutabil'); END;`). Este creat prin interogare brută la inițializare (curs 09, slide-ul 42).

**Limite:** cine are acces la fișierul `.sqlite` poate șterge trigger-ele. Nu avem semnături sau lanț de hash-uri. Ceasul serverului poate fi greșit. Le documentăm în ADR.

## Verificări planificate (M2)

| Test | Tip | Ce dovedește |
|---|---|---|
| Eșecul auditului anulează schimbarea | integrare, `jest.spyOn(AuditEvent,'create').mockRejectedValueOnce(...)` | starea, decizia și jurnalul rămân neschimbate (INV-4) |
| Experiment varianta B | test separat care face update fără tranzacție și auditul eșuat | starea se schimbă fără audit – motivul alegerii A |
| Cronologie completă | integrare: creare → depunere → repartizare → clarificare → răspuns → aprobare etapa 1 → repartizare → aprobare finală | evenimente în ordine, cu stări înainte/după coerente (`toStatus[i] = fromStatus[i+1]`) |
| Acces la jurnal | integrare | ADMIN 200; APPLICANT/REVIEWER 403 |
| Imutabilitate | integrare | `PUT`/`DELETE` pe audit → 404; `AuditEvent.update` → eroare; SQL brut `UPDATE audit_events` → `SQLITE_CONSTRAINT` |
| Editarea nu șterge decizii | integrare | după aprobarea etapei 1 și editare în clarificări, decizia și motivarea există neschimbate |
