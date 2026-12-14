# Rezumatul jurnalului serverului în timpul scanărilor ZAP

Generat din jurnalul real al serverului (`METODĂ /cale cod durată`), pornit doar pentru scanare (port 3100, bază `zap-scan.sqlite`). Jurnalul complet nu este comis (`*.log` în `.gitignore`); nu conține corpuri de cereri, cookie-uri sau parole.

## Scanarea „înainte” (cod vechi)

| Apariții | Metodă | Cod |
|---:|---|---|
| 845 | POST | 401 |
| 801 | GET | 400 |
| 736 | GET | 200 |
| 373 | PUT | 200 |
| 373 | POST | 201 |
| 224 | POST | 422 |
| 211 | PUT | 422 |
| 133 | GET | 401 |
| 102 | GET | 404 |
| 75 | POST | 200 |
| 64 | POST | 404 |
| 61 | GET | 301 |
| 36 | PUT | 401 |
| 20 | GET | 403 |
| 6 | POST | 500 |
| 4 | POST | 400 |
| 1 | HEAD | 200 |

Linii `[eroare]`: 6

- 2 × `[eroare] POST /api/auth/login: SequelizeDatabaseError: SQLITE_ERROR: unrecognized token: "'"`
- 2 × `[eroare] POST /api/auth/login: SequelizeDatabaseError: SQLITE_ERROR: unrecognized token: "'''""`
- 1 × `[eroare] POST /api/auth/login: SequelizeDatabaseError: SQLITE_ERROR: unrecognized token: "'a"`
- 1 × `[eroare] POST /api/auth/login: SequelizeDatabaseError: SQLITE_ERROR: unrecognized token: "'a''"`

## Scanarea „după” (cu remedierea Z1)

| Apariții | Metodă | Cod |
|---:|---|---|
| 790 | GET | 400 |
| 632 | GET | 200 |
| 424 | POST | 401 |
| 372 | POST | 201 |
| 362 | PUT | 200 |
| 222 | POST | 422 |
| 211 | PUT | 422 |
| 121 | GET | 401 |
| 85 | GET | 404 |
| 65 | POST | 404 |
| 60 | GET | 301 |
| 35 | PUT | 401 |
| 34 | POST | 200 |
| 20 | POST | 400 |
| 15 | GET | 403 |
| 1 | PUT | 409 |

Linii `[eroare]`: 0


## Ce conțin jurnalele în afară de traficul ZAP
- „Înainte”: și prima încercare de scanare (oprită la pornirea scanării active, vezi `SEC.md` §5.1) și **2 cereri manuale** ale agentului care au reprodus Z1 (liniile cu `'a` și `'a''`; e-mailurile trimise au fost `a\u0000x` și `a'\u0000`). Din cele 6 erori 500, **4 sunt provocate de ZAP** și 2 de reproducerea manuală.
- „După”: și verificarea manuală a remedierii (aceleași două cereri → 400, plus `' OR '1'='1` → 401) și verificarea pașilor din `docs/demo-script.md` prin API (de ex. singurul `PUT 409` = editare după aprobare).
