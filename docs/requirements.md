# Cerințe – Tema 10: Aprobări administrative și conformitate

Exemplu ales pentru implementare: **cereri studențești pentru eliberarea unei adeverințe**. Interfața este în română. Fișele sunt **Draft v2.0** și pot fi modificate de titular.

## 1. Trei categorii de cerințe

### 1.1 Obligații (din fișe)

| Sursa | Obligație |
|---|---|
| 00 §2 | JavaScript cu module ES, fără TypeScript; Node.js LTS + Express; React + Vite; Sequelize + SQLite; Git |
| 00 §3 | ≥2 roluri cu autorizare pe server; model relațional cu constrângeri; ≥3 fluxuri complete cu criterii de acceptare; flux cu mai multe stări și reguli explicite; validare pe server, erori coerente, stări de încărcare/eroare în UI; filtrare + ordonare + paginare; integrare externă (simulator acceptat pentru erori); UI responsivă |
| 00 §3 | O invariantă de business protejată pe server/în baza de date |
| 00 §4 | Teste unitare (reguli), de integrare (API + persistență), negative (validare, permisiuni), ≥1 E2E automatizat; raport coverage statements + branches pe backend; excluderi documentate; raport de lacune |
| 00 §5 | Test de încărcare reproductibil la **3 niveluri**; throughput, p50/p95, erori, resurse, mediu descris, capacitate estimată, un blocaj posibil |
| 00 §6 | Parole nestocate în clar; secrete protejate; validarea intrărilor; drepturi verificate pe fiecare operație și obiect; fără date sensibile în răspunsuri/jurnale; constrângeri + interogări parametrizate; CORS, cookie/token și erori documentate |
| 00 §7 | Exact două pachete: **AUD + SEC**, fiecare cu ADR, teste executabile, dovezi |
| 00 §8 | Rezumat instrumente AI + un caz tehnic real per student |
| 00 §9 | README, `.env.example`, lockfile, instrucțiuni (instalare, seed, rulare, teste, coverage, încărcare, build/producție), documentele din `docs/` |
| Tema 10 §2 | Formulare și atașamente, depunere, cerere de clarificări, aprobare/respingere, repartizare evaluatori, status, rapoarte |
| Tema 10 §3 | **Numai rolul desemnat poate decide o etapă; deciziile și explicațiile nu pot fi șterse prin editarea cererii; auditul se produce împreună cu schimbarea de stare** |
| Tema 10 §4 | ≥200 cereri seed, 3 roluri, ≥4 stări, date sintetice |
| Tema 10 §5 / 01 | AUD: reconstrucția cronologiei, acces la jurnal, utilizatorii obișnuiți nu pot modifica jurnalul. SEC: plan, ZAP pe instanță proprie, triere, remediere, teste IDOR, regresii |

### 1.2 Praguri și valori propuse (nu sunt fixate definitiv)

| Valoare | Sursa | Statut |
|---|---|---|
| Coverage ≥70% statements, ≥60% branches | 00 §4 | prag **propus în draft**, supus aprobării |
| 1 / 5 / 10 utilizatori simultani; 70% listări, 20% consultări, 10% depuneri | cererea echipei | **ipoteza noastră**, fișa temei nu fixează valori |
| p95 < 500 ms la citiri, p95 < 1000 ms la depuneri, erori < 1% | noi (justificare în `capacity.md`) | **ipoteza noastră** |
| Ponderile din barem (30/20/20/10/10/10) | 00 §11 | propuse |

### 1.3 Alegerile noastre (le putem schimba cu justificare)

- Domeniul: adeverințe studențești; două etape: **Verificarea documentelor** și **Decizia finală**.
- Sesiune cu cookie (`express-session`), nu token JWT.
- Atașamente: PDF, PNG, JPEG; maximum 2 MB fiecare; maximum 5 per cerere.
- API extern: Nager.Date (sărbători legale România), apelat de server.
- Un utilizator are un singur rol.
- Același evaluator **poate** fi repartizat pe ambele etape (fișa nu cere separarea). E o alegere de simplitate, notată ca limită.
- Date demo: 2 solicitanți, 2 evaluatori, 1 administrator și 240 de cereri (seed reproductibil).

## 2. Roluri

| Rol | Cod | Poate | Nu poate |
|---|---|---|---|
| Solicitant | `APPLICANT` | crea, edita (în Ciornă sau Clarificări solicitate), atașa, depune, răspunde la clarificări, vedea cererile și fișierele **proprii** | vedea cererile altora; decide; repartiza; vedea jurnalul de audit |
| Evaluator | `REVIEWER` | vedea cererile la care e repartizat; cere clarificări; aproba/respinge motivat **doar etapa curentă la care e desemnat** | decide o etapă la care nu e desemnat; edita câmpurile cererii; modifica jurnalul |
| Administrator | `ADMIN` | vedea toate cererile; repartiza evaluatori; consulta cronologia (audit); vedea raportul pe stări | **decide** (rolul nu acordă drept de decizie); modifica sau șterge audit |

## 3. Etape și stări (modelate separat)

- **Etapa** (`currentStage`): `DOCUMENTE` (Verificarea documentelor) → `DECIZIE_FINALA` (Decizia finală). Este `null` cât timp cererea e ciornă.
- **Starea** (`status`): `CIORNA`, `DEPUSA`, `IN_EVALUARE`, `CLARIFICARI_SOLICITATE`, `APROBATA`, `RESPINSA` (6 stări, ≥4 cerute).
- `DEPUSA` înseamnă „la etapa curentă, așteaptă repartizarea unui evaluator”.

### 3.1 Tabelul tranzițiilor

| # | Stare inițială | Acțiune | Actor | Condiții verificate pe server | Stare rezultată | Eveniment de audit |
|---|---|---|---|---|---|---|
| T1 | — | Creare | Solicitant | rol `APPLICANT`; câmpuri valide | `CIORNA` (etapă `null`) | `CERERE_CREATA` |
| T2 | `CIORNA` sau `CLARIFICARI_SOLICITATE` | Editare | Solicitant | proprietar; doar `title`, `purpose`, `details` (orice alt câmp → 422) | neschimbată | `CERERE_EDITATA` |
| T3 | `CIORNA` sau `CLARIFICARI_SOLICITATE` | Atașare document | Solicitant | proprietar; tip PDF/PNG/JPEG verificat și prin semnătură; ≤2 MB; ≤5 fișiere | neschimbată | `ATASAMENT_ADAUGAT` |
| T4 | `CIORNA` | Depunere | Solicitant | proprietar; detalii ≥10 caractere; ≥1 atașament | `DEPUSA`, etapă `DOCUMENTE` | `CERERE_DEPUSA` |
| T5 | `DEPUSA` | Repartizare pentru etapa curentă | Administrator | rol `ADMIN`; `stage` trimis = etapa curentă; evaluatorul are rol `REVIEWER`; nu există deja repartizare pe etapă | `IN_EVALUARE` | `EVALUATOR_REPARTIZAT` (cu stările înainte/după) |
| T6 | `IN_EVALUARE` | Cerere de clarificări | Evaluator | desemnat pentru etapa curentă; `stage` din cerere = etapa curentă; întrebare nevidă | `CLARIFICARI_SOLICITATE` (aceeași etapă) | `CLARIFICARE_SOLICITATA` |
| T7 | `CLARIFICARI_SOLICITATE` | Răspuns la clarificări (opțional editare/atașare înainte) | Solicitant | proprietar; există o clarificare deschisă; răspuns nevid | `IN_EVALUARE` (**aceeași etapă**) | `CLARIFICARE_RASPUNSA` |
| T8 | `IN_EVALUARE`, etapă `DOCUMENTE` | Aprobare motivată | Evaluator | desemnat pentru `DOCUMENTE`; `stage` trimis = `DOCUMENTE`; motivare ≥10 caractere; nicio decizie anterioară pe etapă | etapă `DECIZIE_FINALA`, stare `DEPUSA` (așteaptă o repartizare nouă; vechea repartizare rămâne în istoric, dar nu dă drept de decizie) | `ETAPA_APROBATA` |
| T9 | `IN_EVALUARE`, etapă `DECIZIE_FINALA` | Aprobare motivată | Evaluator | desemnat pentru `DECIZIE_FINALA`; restul ca la T8 | `APROBATA` | `CERERE_APROBATA` |
| T10 | `IN_EVALUARE`, orice etapă | Respingere motivată | Evaluator | desemnat pentru etapa curentă; `stage` = etapa curentă; motivare ≥10 caractere | `RESPINSA` | `CERERE_RESPINSA` |
| T11 | `APROBATA` sau `RESPINSA` | orice modificare | oricine | — | **refuz 409**, starea rămâne | `OPERATIE_REFUZATA` (vezi AUD) |

**Modificări față de M1** (după cerințele M2): T5b a fost eliminată. Repartizarea se face doar pentru etapa curentă, în starea `DEPUSA`, deci după aprobarea etapei 1 cererea rămâne mereu `DEPUSA` până la o repartizare nouă. Câmpurile interzise din formular sunt **refuzate** cu 422, nu ignorate.

Ordinea verificărilor în `checkTransition` (`server/src/domain/workflow.js`): rol (403) → stare finală (409) → etapa trimisă = etapa curentă (409) → proprietar / evaluator desemnat (403) → starea de pornire (409) → conținutul (422).

Reguli suplimentare:
- Starea și rolul **nu** se acceptă din formular. Serverul calculează starea următoare din tabel; rolul vine din sesiune.
- Câmpul `stage` trimis la decizie protejează la **retrimitere**. Dacă aprobarea etapei 1 este retrimisă după ce cererea a trecut la etapa 2, `stage` nu mai corespunde și serverul răspunde 409. Constrângerea `UNIQUE(requestId, stage)` pe tabela `decisions` oprește în baza de date o a doua decizie pe aceeași etapă.
- După aprobarea finală, serverul calculează prima zi lucrătoare de ridicare (Nager.Date, după `COMMIT`). Dacă serviciul extern nu răspunde, aprobarea rămâne valabilă, `suggestedPickupDate` rămâne gol, iar interfața afișează „Estimarea datei de ridicare este momentan indisponibilă.” (implementat în M3, detalii în `architecture.md` §6).

### 3.2 Invariante critice (protejate pe server și în baza de date)

| Cod | Invariantă | Unde e protejată |
|---|---|---|
| INV-1 | Numai evaluatorul desemnat pentru etapa curentă poate decide | funcția de reguli + verificarea repartizării în serviciu |
| INV-2 | O etapă are cel mult o decizie | regula de stare + `UNIQUE(requestId, stage)` în `decisions` |
| INV-3 | Editarea nu șterge decizii, motivări sau clarificări | ele stau în tabele separate; ruta de editare scrie doar `title`, `purpose`, `details`; `decisions` și `audit_events` nu au rute de modificare |
| INV-4 | Schimbarea de stare și auditul se scriu împreună sau deloc | aceeași tranzacție Sequelize |
| INV-5 | Stările finale nu mai acceptă modificări | funcția de reguli (409) |
| INV-6 | Jurnalul de audit (și deciziile) nu pot fi modificate sau șterse | fără rute de scriere; hook-uri Sequelize; trigger SQLite `BEFORE UPDATE/DELETE` pe `audit_events` și `decisions` |
| INV-7 | Solicitantul accesează doar cererile și fișierele proprii | `findVisibleRequest` (404 pentru obiecte străine) + atașamentul căutat după `id` **și** `requestId` |

Testele care demonstrează fiecare invariantă: `docs/testing.md`, secțiunea „Trasabilitate”.

## 4. Fluxuri și criterii de acceptare

### F1 – Solicitantul depune o cerere și vede decizia

- **AC1.1** Dat fiind un solicitant neautentificat, când trimite e-mailul și parola corecte, atunci primește un cookie de sesiune și vede lista cererilor proprii.
- **AC1.2** Dat fiind un solicitant autentificat, când completează titlul, scopul și detaliile și salvează, atunci cererea apare în listă cu starea „Ciornă”.
- **AC1.3** Dată fiind o ciornă proprie, când atașează un PDF de 1 MB, atunci fișierul apare în cerere; când atașează un `.exe` sau un fișier de 3 MB, atunci primește o eroare clară și nimic nu se salvează.
- **AC1.4** Dată fiind o ciornă fără atașament, când apasă „Depune”, atunci primește eroarea „Atașați cel puțin un document” și starea rămâne „Ciornă”.
- **AC1.5** Dată fiind o ciornă completă, când o depune, atunci starea devine „Depusă” și editarea liberă nu mai este posibilă.
- **AC1.6** Dată fiind o cerere în „Clarificări solicitate”, când solicitantul răspunde, atunci starea revine la „În evaluare” la aceeași etapă.
- **AC1.7** Dată fiind o cerere aprobată sau respinsă, când solicitantul o deschide, atunci vede decizia, motivarea, numele etapei și, dacă există, data sugerată de ridicare.
- **AC1.8** Dat fiind solicitantul A, când cere `GET /api/requests/{id}` sau descărcarea unui atașament al solicitantului B, atunci primește 404 și nu află nimic despre cerere.

### F2 – Administratorul repartizează și auditează

- **AC2.1** Dată fiind o cerere „Depusă” la etapa „Verificarea documentelor”, când administratorul alege un evaluator pentru această etapă, atunci starea devine „În evaluare” și jurnalul conține repartizarea și schimbarea de stare.
- **AC2.2** Dat fiind un administrator, când încearcă să repartizeze un utilizator care nu are rolul de evaluator, atunci primește 422.
- **AC2.3** Dată fiind o cerere cu istoric, când administratorul deschide cronologia, atunci vede toate evenimentele în ordine cronologică, cu actor, moment, acțiune, etapă, stare înainte și după și rezultat.
- **AC2.4** Dat fiind un administrator, când încearcă să aprobe sau să respingă o cerere, atunci primește 403.
- **AC2.5** Dat fiind un administrator, când deschide raportul, atunci vede numărul de cereri pentru fiecare stare. Suma este egală cu numărul total de cereri.
- **AC2.6** Dat fiind orice utilizator, când încearcă să modifice sau să șteargă un eveniment de audit, atunci nu există nicio rută pentru asta (404/405), iar baza de date refuză modificarea directă.

### F3 – Evaluatorul verifică și decide

- **AC3.1** Dat fiind un evaluator autentificat, când deschide lista, atunci vede doar cererile la care este repartizat, iar totalul paginării numără doar aceste cereri.
- **AC3.2** Dată fiind o cerere „În evaluare” la etapa lui, când cere clarificări cu o întrebare, atunci starea devine „Clarificări solicitate”.
- **AC3.3** Dată fiind etapa „Verificarea documentelor”, când evaluatorul desemnat aprobă motivat, atunci cererea trece la „Decizia finală” în starea „Depusă” și așteaptă o repartizare nouă. Vechiul evaluator nu poate decide etapa finală (403).
- **AC3.4** Dată fiind etapa „Decizia finală”, când evaluatorul desemnat aprobă motivat, atunci starea devine „Aprobată”.
- **AC3.5** Dată fiind o decizie fără motivare sau cu motivare sub 10 caractere, când este trimisă, atunci serverul răspunde 422 și nu se schimbă nimic.
- **AC3.6** Dat fiind un evaluator care nu este desemnat pentru etapa curentă, când încearcă să decidă, atunci primește 403 sau 404, iar starea, deciziile și jurnalul de stare rămân neschimbate.
- **AC3.7** Dată fiind o decizie deja înregistrată, când aceeași cerere este retrimisă (dublu clic, reîncercare), atunci serverul răspunde 409 și există o singură decizie pe etapă.

### F4 – Listare cu filtrare, sortare, paginare (transversal)

- **AC4.1** Dat fiind un utilizator autentificat, când cere `?status=IN_EVALUARE&sort=-createdAt&limit=10&offset=10`, atunci primește cel mult 10 cereri vizibile lui, cu starea cerută, ordonate descrescător după dată, și `total` corect pentru drepturile lui.
- **AC4.2** Dați fiind parametri invalizi (`limit=1000`, `status=X`, `sort=parola`), când sunt trimiși, atunci serverul răspunde 400 cu detalii.
- **AC4.3** În interfață, utilizatorul vede un indicator de încărcare, mesajul „Nu există cereri” pentru o listă goală și un mesaj de eroare dacă serverul nu răspunde.

## 5. Trasabilitate: flux → criterii de acceptare → dovezi (M3)

Legendă: **U** = unitar (`unit/workflow.test.js`), **I** = integrare API (`__tests__/…`), **S** = securitate (`security/authorization.test.js`), **A** = AUD (`aud/audit.test.js`), **E2E** = `server/e2e/flow.e2e.test.js`, **M** = verificare pe instanța pornită. Toate testele de mai jos au trecut la 2026-12-15 (rularea finală: 201/201 backend, 3/3 E2E).

### F1 – Solicitantul (cont demo `solicitant1`)

| Criteriu | Dovadă automată | Ecran SPA |
|---|---|---|
| AC1.1 login, cookie, lista proprie | I `auth` › „login corect: cookie httpOnly…”; I `list` › „filtru + sortare + paginare combinate pentru un solicitant”; E2E (toate cele 3 teste încep cu login prin formular) | `/autentificare` → `/` |
| AC1.2 ciornă nouă | I `flow` › „solicitantul creează o ciornă”; E2E › flux complet (pasul 1) | `/cereri/noua` |
| AC1.3 PDF acceptat, `.exe` / 3 MB refuzat, nimic salvat | I `attachments` › „PDF valid…”, tipuri interzise și semnătură falsă, „fișier peste 2 MB → 413, nimic salvat”; E2E › flux complet (încarcă un PDF) | detaliu → „Încarcă documentul” |
| AC1.4 depunere fără atașament refuzată | I `flow` › „nu poate depune fără atașament”, „depunerea cu detalii prea scurte și fără atașament → 422…” | detaliu → „Depune cererea” |
| AC1.5 depunere → Depusă, editare blocată | I `flow` › „atașează un PDF și depune: Ciornă → Depusă…”; I `attachments` › „după depunere nu se mai pot atașa fișiere (409)”; E2E › flux complet | detaliu |
| AC1.6 răspuns la clarificări → aceeași etapă | I `flow` › „solicitantul răspunde: revine În evaluare la ACEEAȘI etapă…”; E2E › flux complet (verifică „Etapa 1 – Verificarea documentelor”) | detaliu → „Trimite răspunsul” |
| AC1.7 decizia, motivarea, etapa, data de ridicare | I `flow` › „solicitantul vede decizia motivată pe ambele etape”; I `holidays` › „serviciul răspunde: data sugerată…”, „serviciul e căzut: aprobarea rămâne…”; E2E › flux complet (după reîncărcare, ambele motivări + mesajul de estimare indisponibilă) și › respingere | detaliu |
| AC1.8 cererea/fișierul altcuiva → 404 | S › S1, S2, S3, S4, S5; M `check:idor`; verificare în browser `/cereri/9` ca `solicitant1` (SEC.md §4) | mesajul „Elementul nu există sau nu aveți acces la el.” |

### F2 – Administratorul (cont demo `admin`)

| Criteriu | Dovadă automată | Ecran SPA |
|---|---|---|
| AC2.1 repartizare → În evaluare, cu audit | I `flow` › „administratorul repartizează evaluatorul 1…”; A › „același eșec la repartizare anulează și repartizarea”; E2E › flux complet (pașii 2 și 5) | detaliu → „Repartizează” |
| AC2.2 repartizarea unui ne-evaluator → 422 | S › „nu poate repartiza un utilizator care nu e evaluator (422) și nici de două ori (409)” | — (lista din UI conține doar evaluatori) |
| AC2.3 cronologie completă, în ordine | A › „evenimentele sunt în ordine stabilă…”, „fiecare eveniment are actor, moment…”; I `flow` › „istoricul conține fiecare pas…”; E2E › flux complet (9 evenimente, în ordine) | detaliu → „Jurnal de audit” |
| AC2.4 adminul nu decide → 403 | S › S8; U › „administratorul nu poate decide” | panoul de decizie nu apare pentru admin |
| AC2.5 raport pe stări, suma = total | I `list` › „raportul pe stări: toate stările, suma = total”; E2E › navigare directă la `/raport` | `/raport` |
| AC2.6 jurnalul nu se poate modifica | A › „nu există rute de modificare…”, „modelul refuză update și destroy…”, „chiar și SQL direct este refuzat…” | — |

### F3 – Evaluatorul (conturi demo `evaluator1`, `evaluator2`)

| Criteriu | Dovadă automată | Ecran SPA |
|---|---|---|
| AC3.1 vede doar cererile repartizate, total corect | S › „evaluatorul vede în listă doar cererile la care e repartizat…”; I `list` › „evaluatorul vede mai puțin decât totalul…” | `/` |
| AC3.2 clarificări → Clarificări solicitate | I `flow` › „evaluatorul 1 cere clarificări”; E2E › flux complet (pasul 3) | detaliu → „Solicită clarificări” |
| AC3.3 aprobarea etapei 1 → etapa finală, Depusă; vechiul evaluator refuzat | I `flow` › „aprobarea etapei 1 duce la etapa finală…”, „vechiul evaluator nu poate decide etapa finală”; S › S7; E2E › flux complet (A nu mai vede „Aprobă final cererea”) | detaliu → „Aprobă etapa 1” |
| AC3.4 aprobarea finală → Aprobată | I `flow` › „repartizare pentru etapa 2 și aprobare finală”; E2E › flux complet (pasul 6) | detaliu → „Aprobă final cererea” |
| AC3.5 motivare < 10 caractere → 422, nimic schimbat | U (date de intrare); E2E › respingere (eroarea „Motivarea trebuie să aibă cel puțin 10 caractere”, starea rămâne „În evaluare”) | mesaj de eroare în pagină |
| AC3.6 evaluator nedesemnat → 403/404, nimic schimbat | S › S6, S7; U › „evaluatorul nerepartizat nu poate decide” | — |
| AC3.7 retrimitere → 409, o singură decizie | S › „retrimiterea secvențială: 409…”, „cinci trimiteri simultane (dublu-clic): exact una reușește”, „constrângerea UNIQUE…” | butoanele sunt dezactivate cât timp cererea e în curs |

### F4 – Listare (transversal)

| Criteriu | Dovadă automată |
|---|---|
| AC4.1 filtru + sortare + paginare + total pe drepturi | I `list` › „paginare”, „filtrare și sortare”, „totalurile respectă drepturile” |
| AC4.2 parametri invalizi → 400 | I `list` › „parametri invalizi → 400” |
| AC4.3 încărcare / listă goală / eroare în UI | **doar manual** (vezi `demo-script.md`); niciun test automat nu oprește serverul în timpul E2E |
