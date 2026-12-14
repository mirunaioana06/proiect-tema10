# ADR 0001 – Auditul se scrie în aceeași tranzacție cu schimbarea de stare

- Stare: **Propus (M1)**. Experimentul este **nerulat**. Se completează în M2.
- Pachet: AUD

## Problema
Tema 10 cere ca auditul să se producă împreună cu schimbarea de stare. Dacă cele două scrieri sunt independente, un eșec între ele lasă o cerere schimbată fără urmă în jurnal.

## Alternative
1. Scriere în aceeași tranzacție Sequelize.
2. Scriere separată (întâi starea, apoi auditul).
3. Hook `afterUpdate` pe model.
4. Trigger SQLite.

Detalii și compromisuri: `docs/packages/AUD.md`.

## Alegerea
Varianta 1. Serviciul deschide `sequelize.transaction(async (t) => …)` și transmite `{ transaction: t }` la toate scrierile, inclusiv la `AuditEvent.create`.

## Experiment (planificat)
Test de integrare: `jest.spyOn(AuditEvent, 'create')` aruncă o eroare la aprobare. Se verifică răspunsul 500 și faptul că `status`, `decisions` și `audit_events` sunt neschimbate. Același scenariu pe varianta 2 trebuie să arate o stare schimbată fără eveniment.

## Rezultat
Nerulat. Se completează în M2 cu comanda și ieșirea testului.

## Limite
Integritatea nu e criptografică. Cine are acces la fișierul bazei de date poate modifica jurnalul. SQLite serializează scrierile, deci tranzacțiile lungi reduc capacitatea de scriere.
