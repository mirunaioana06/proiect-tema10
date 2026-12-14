# Utilizarea instrumentelor AI

## Instrumente
| Instrument | Folosit pentru | Etapa |
|---|---|---|
| Claude Code (aplicația desktop Claude, model Claude Opus) | citirea fișelor și a slide-urilor, tabelul de corespondență, documentația M1, scheletul `server/` și `client/` | M1 |
| Claude Code (același) | modele, reguli, servicii, rute, seed, teste, documentația M2; rularea testelor și a demonstrației | M2 |
| Claude Code (același) | SPA React, integrarea Nager.Date și simulatorul, E2E, testul de încărcare, antetele de securitate, verificarea IDOR, documentația M3 | M3 |
| Claude Code (același, sesiune nouă pe alt calculator) | reverificarea stării primite, instalarea ZAP (cu acordul autorului), scanarea ZAP, trierea, remedierea Z1, documentația finală | M3 (finalizare) |

Echipa inspectează fiecare diferență înainte de commit (`git diff`) și rulează comenzile de verificare din README.

## Cazuri tehnice (câte unul per student)

> Se completează **de fiecare student**, cu un caz real. Nu inventăm cazuri, verificări sau rezultate.

### Student: _de completat de autor_
- **Cerința:**
- **Intervenția AI:**
- **Inspecția făcută de student:**
- **Problema găsită / verificarea:**
- **Remedierea:**
- **Rezultatul:**

## Observații tehnice consemnate de agent (nu sunt cazuri ale studenților)

> Sunt observațiile agentului AI. **Nu** înlocuiesc cazurile per student de mai sus.

Le puteți folosi ca punct de plecare doar dacă le reproduceți și le verificați voi.

**M1**
- Textul extras din `.pptx` nu conține codul din slide-urile demo, care sunt imagini.
- Cursul 11 folosește `create-react-app`, nu Vite. Vite vine din fișa comună.

**M2**
1. **Baza de test `:memory:` și concurența.** Prima rulare a testelor de integrare a dat erori 500 și 404 în cascadă, plus avertismentul „cannot rollback – no transaction is active”. Cauza: un helper de test era `async` și lansa o cerere în paralel cu alta. Cu SQLite `:memory:`, Sequelize pune toate tranzacțiile pe aceeași conexiune, deci s-au amestecat. Remediere: helperul nu mai e `async`, iar baza de test a devenit un fișier temporar per proces. Rezultat: testul cu 5 decizii simultane trece (exact una reușește).
2. **Ordinea regulilor.** Demonstrația prin API a arătat că retrimiterea unei aprobări primea 403 `NOT_ASSIGNED` în loc de 409. Remediere: în `checkTransition`, verificarea etapei trimise se face înaintea verificării repartizării. Rezultat: 409 `STAGE_MISMATCH`, verificat prin test și prin rularea din nou a demonstrației.
3. **Numere din documentație.** Tabelul cu numărul de teste pe fișier a fost scris întâi aproximativ. La verificarea cu `jest --json`, trei valori erau greșite și au fost corectate.

**M3**
1. **E2E: confirmarea apărea înaintea recitirii datelor.** Testul E2E a arătat că, după o acțiune, mesajul de confirmare era afișat înainte ca pagina să recitească cererea de la server, deci pentru scurt timp confirmarea stătea lângă date vechi. Starea actuală a codului (verificabilă): `handleDone` din `client/src/pages/RequestDetailPage.jsx` face întâi `await load()` și abia apoi `setNotice(text)`. E2E: 3/3 la 2026-12-15.
2. **Simulatorul a corectat un caz greșit de trecere între ani.** Testul cu simulatorul local a găsit un calcul greșit al primei zile lucrătoare la trecerea dintre ani. Starea actuală (verificabilă): `firstWorkingDayAfter` din `server/src/services/holidays.js` cere sărbătorile pentru anul **fiecărei** zile verificate, iar testul „la trecerea dintre ani se cer ambii ani” trece.

> Punctele 1–2 sunt consemnate din sesiunea M3 anterioară; detaliile exacte ale rulărilor de atunci nu mai sunt disponibile în această sesiune. Punctele 3–6 sunt din sesiunea de finalizare, 2026-12-15.

3. **Rularea pe alt calculator (2026-12-15).** Arhiva M3 a fost reverificată pe un calculator cu Node v24.18.0 (nu v26.14.0, ca în rapoartele anterioare): `npm ci` fără erori, 195/195, E2E 3/3, coverage identic (97,67% / 93,18%). Concluzie: `engines: node >=22` este realist.
4. **Port ocupat, mesaj înșelător.** Pe calculatorul nou, portul 3000 era folosit de altă aplicație. Serverul scria totuși „Server pornit pe http://localhost:3000” și se oprea fără eroare: în Express 5, eroarea `listen` (`EADDRINUSE`) ajunge ca argument în callback, iar `server.js` îl ignora. Remediere: callback-ul verifică `err`, scrie „Serverul nu a putut porni pe portul 3000: EADDRINUSE” și iese cu codul 1. Verificat manual (fișierul e exclus din coverage).
5. **ZAP nu raportează tot ce provoacă.** Scanarea activă a produs 4 răspunsuri 500 la `/api/auth/login` (octet NUL în e-mail → SQLite taie interogarea), dar ZAP nu a ridicat nicio alertă, pentru că răspunsul 500 era generic. Problema s-a văzut doar în jurnalul serverului. Remediere cu test scris întâi (5 din 6 teste noi au picat înainte de remediere), apoi a doua scanare: 0 erori 500. Detalii: `packages/SEC.md` §5.4, Z1.
6. **Configurarea ZAP.** Trei încercări au eșuat din motive de unealtă, nu de aplicație: `zap.bat` nu suportă spații în cale; variabilele `${VAR}` nu sunt înlocuite în URL-ul de verificare a autentificării; AJAX spider-ul nu are proxy în modul `-cmd`. Fiecare este notată în `SEC.md` §5.1, ca altcineva să nu le repete.
