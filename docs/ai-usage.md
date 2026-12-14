# Utilizarea instrumentelor AI

## Instrumente
| Instrument | Folosit pentru | Etapa |
|---|---|---|
| Claude Code (aplicația desktop Claude, model Claude Opus) | citirea fișelor și a slide-urilor, tabelul de corespondență, documentația M1, scheletul `server/` și `client/` | M1 |
| Claude Code (același) | modele, reguli, servicii, rute, seed, teste, documentația M2; rularea testelor și a demonstrației | M2 |

Echipa inspectează fiecare diferență înainte de commit (`git diff`) și rulează comenzile de verificare din README.

## Cazuri tehnice (câte unul per student)

> Se completează **de fiecare student**, cu un caz real. Nu inventăm cazuri, verificări sau rezultate.

### Student: _(nume)_
- **Cerința:**
- **Intervenția AI:**
- **Inspecția făcută de student:**
- **Problema găsită / verificarea:**
- **Remedierea:**
- **Rezultatul:**

## Observații tehnice consemnate de agent (nu sunt cazuri ale studenților)

Le puteți folosi ca punct de plecare doar dacă le reproduceți și le verificați voi.

**M1**
- Textul extras din `.pptx` nu conține codul din slide-urile demo, care sunt imagini.
- Cursul 11 folosește `create-react-app`, nu Vite. Vite vine din fișa comună.

**M2**
1. **Baza de test `:memory:` și concurența.** Prima rulare a testelor de integrare a dat erori 500 și 404 în cascadă, plus avertismentul „cannot rollback – no transaction is active”. Cauza: un helper de test era `async` și lansa o cerere în paralel cu alta. Cu SQLite `:memory:`, Sequelize pune toate tranzacțiile pe aceeași conexiune, deci s-au amestecat. Remediere: helperul nu mai e `async`, iar baza de test a devenit un fișier temporar per proces. Rezultat: testul cu 5 decizii simultane trece (exact una reușește).
2. **Ordinea regulilor.** Demonstrația prin API a arătat că retrimiterea unei aprobări primea 403 `NOT_ASSIGNED` în loc de 409. Remediere: în `checkTransition`, verificarea etapei trimise se face înaintea verificării repartizării. Rezultat: 409 `STAGE_MISMATCH`, verificat prin test și prin rularea din nou a demonstrației.
3. **Numere din documentație.** Tabelul cu numărul de teste pe fișier a fost scris întâi aproximativ. La verificarea cu `jest --json`, trei valori erau greșite și au fost corectate.
