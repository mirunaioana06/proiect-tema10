# Profil de sarcină și capacitate (M3)

Stare: **rulat** pe 2026-12-14. Rezultatele brute sunt în `server/load/results/load-2026-12-14T21-51-04-774Z.json`.

## 1. Ipoteze stabilite înainte de rulare
Profilul este cel din M1. Fișa temei nu fixează valori, deci acestea sunt **ipoteze de proiect**.

| Parametru | Valoare | Justificare |
|---|---|---|
| Date | bază **separată** `server/data/load.sqlite`, recreată la fiecare rulare cu seed-ul de 240 de cereri (5 conturi) | nu atinge baza de lucru; aceleași date la fiecare rulare |
| Niveluri | 1, 5, 10 utilizatori virtuali simultani | ipoteza M1: un secretariat de facultate nu are mai mult de 10 utilizatori simultan |
| Mix | 70% listări (filtru de stare și pagină aleatoare), 20% consultări de detaliu, 10% ciorne noi **distincte** (`POST /api/requests`) | listarea este operația dominantă; ciornele sunt scrierea cea mai frecventă |
| Pauză | 1 s între operațiile unui utilizator | simulează o persoană reală, nu un atac |
| Durată | 10 s încălzire (nemăsurată) + **60 s măsurați** pe nivel | 60 s produc suficiente eșantioane pentru p95 la nivelurile mari |
| Obiective | p95 < 500 ms la citiri, p95 < 1000 ms la scrieri, erori ≤ 1% | o interfață pare promptă sub ~0,5 s; scrierea include o tranzacție cu audit |
| Serviciul extern | **oprit** (`HOLIDAYS_API_URL=off`) | nu se trimite trafic de test către Nager.Date |
| Autentificare | fiecare utilizator virtual se autentifică o dată (solicitant1/solicitant2, alternativ) și păstrează cookie-ul | login-ul cu scrypt nu face parte din mix |
| Reproductibilitate | sămânță fixă pentru alegerea operațiilor; server pornit de script în mod producție, port 3100, aceeași configurație la fiecare rulare | rulări comparabile pe aceeași mașină |

Suplimentar, după cele trei niveluri cerute, scriptul rulează un **nivel exploratoriu**: 10 utilizatori **fără pauză**, ca să aproximeze cât poate procesa serverul.

## 2. Instrument și comenzi
Un singur instrument, fără dependențe: `server/load/run-load.js` (Node + `fetch`). Resursele procesului server se citesc cu `Get-Process` (CPU total și working set) la începutul și la sfârșitul fiecărei măsurători.

Din folderul proiectului (durează ~4,5 minute):

```powershell
npm --prefix server run load
```

## 3. Mediul
| Element | Valoare |
|---|---|
| Procesor | 13th Gen Intel Core i7-13620H (16 fire logice) |
| Memorie | 15,7 GB |
| Sistem | Windows 11 Pro (10.0.26300) |
| Node.js | v26.14.0 |
| Mod | `NODE_ENV=production`, jurnal de cereri activ, sesiuni `MemoryStore` |
| Observație | generatorul de trafic rula **pe același calculator** cu serverul și concura pentru CPU |

## 4. Rezultate (rulare reală)

| Nivel | Pauză | Cereri/s | p50 (ms) | p95 (ms) | p95 citiri | p95 scrieri | Erori | CPU server* | RAM server | Obiective |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 utilizator | 1 s | 1,0 | 5,6 | 10,9 | 7,7 | 17,3 | 0% | 0,6% | 68 MB | îndeplinite |
| 5 utilizatori | 1 s | 4,9 | 9,0 | 14,7 | 13,3 | 19,6 | 0% | 1,7% | 85 MB | îndeplinite |
| 10 utilizatori | 1 s | 9,9 | 11,5 | 18,0 | 17,3 | 35,2 | 0% | 2,8% | 94 MB | îndeplinite |
| 10 fără pauză (exploratoriu) | 0 | 594,8 | 13,7 | 29,3 | 25,9 | 45,5 | 0% | 120% | 131 MB | îndeplinite |

\* CPU = secunde de procesor consumate de procesul Node / 60 s. Peste 100% înseamnă mai mult de un nucleu: firul principal JavaScript plus firele libuv în care rulează `sqlite3`.

## 5. Interpretare
- **Toate cele trei niveluri cerute își ating obiectivele cu o marjă mare**: p95 este de 18 ms față de obiectivul de 500 ms. La profilul cu pauză, debitul este limitat de utilizatori (≈1 cerere/s fiecare), nu de server.
- **Capacitatea susținută estimată**: la nivelul exploratoriu, serverul a procesat ≈595 cereri/s cu p95 de 29 ms și fără erori. Cu profilul de 1 cerere/s pe utilizator, asta corespunde **orientativ** la câteva sute de utilizatori simultani. **Maximul real nu a fost stabilit**: nu am crescut sarcina până la încălcarea obiectivelor, iar generatorul și serverul au împărțit același procesor.
- **Blocaj probabil**: firul principal Node (un singur fir JavaScript pentru JSON, rutare, validare) și **scrierile SQLite**, care sunt serializate (tranzacții `IMMEDIATE`, un singur scriitor). Indicii: CPU-ul serverului a trecut de un nucleu, iar p95 al scrierilor (45,5 ms) crește mai repede decât cel al citirilor. Login-ul (scrypt) ar fi un al doilea blocaj dacă ar intra în mix.
- **Nu comparăm** aceste cifre cu măsurători de pe alte calculatoare (fișa comună §5).

## 6. Limite
- O singură rulare pe nivel; variația între rulări nu este măsurată.
- Toți utilizatorii virtuali sunt solicitanți; operațiile evaluatorilor și ale administratorului nu sunt în mix.
- Fără încărcare de fișiere în mix (depunerea completă cu atașament nu este măsurată).
- Resursele sunt citite doar la începutul și la sfârșitul fiecărui nivel, nu continuu.
