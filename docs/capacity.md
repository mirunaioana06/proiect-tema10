# Profil de sarcină și capacitate

Stare: **M1 – ipoteze**. Testul de încărcare este **nerulat**. Nu există încă rezultate.

## Ipoteze (fișa temei nu fixează valori)

| Parametru | Valoare propusă | Justificare |
|---|---|---|
| Date | seed reproductibil (implementat în M2): 240 cereri, 2 solicitanți, 2 evaluatori, 1 admin; durată măsurată 3,4 s | ≥200 cereri și 3 roluri, conform temei §4; numărul de conturi urmează cerința M2 |
| Niveluri | 1, 5, 10 utilizatori virtuali simultani | ipoteza inițială a echipei. 10 utilizatori simultani depășesc ce așteptăm într-un secretariat de facultate la vârf |
| Mix | 70% listări (`GET /api/requests` cu filtru/paginare), 20% consultări (`GET /api/requests/:id`), 10% depuneri valide (creare + atașament 50 KB + depunere) | listarea e operația dominantă pentru toate rolurile |
| Durata | 10 s încălzire + **60 s** per nivel, 3 repetări | 60 s dau câteva mii de cereri la 10 VU, suficient pentru un p95 stabil. Repetările arată variația |
| Pauză între iterații | 1 s (`sleep(1)`) | simulează un utilizator real, nu un atac |
| Obiective | p95 < 500 ms la citiri, p95 < 1000 ms la depuneri, erori < 1% | o interfață pare promptă sub ~0,5 s. Depunerea include o scriere pe disc și o tranzacție |
| Excluderi | serviciul extern **nu** este apelat (aprobările nu fac parte din mix) | nu încărcăm un serviciu public |

## Instrument propus
k6 (binar separat, instalabil cu `winget install k6`), cu un script în `load/`. Nu este dependență a aplicației.

## Ce vom raporta (M3)
Mediul (CPU, RAM, sistem de operare, versiunea Node, mod producție), operații/s, p50, p95, rata erorilor, CPU și memoria procesului Node (Task Manager / `process.memoryUsage()`), capacitatea susținută estimată și blocajul probabil. Ipoteza de blocaj: **scrierile SQLite** sunt serializate, iar `scrypt` la autentificare consumă CPU.
