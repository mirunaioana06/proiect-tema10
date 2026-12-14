# ADR 0002 – Autorizare prin rol și prin acces la obiect

- Stare: **Propus (M1)**. Experimentul este **nerulat**. Se completează în M2–M3.
- Pachet: SEC

## Problema
Verificarea rolului spune doar *ce fel* de utilizator face cererea. Nu spune dacă are voie la *această* cerere. Fără verificarea obiectului, un solicitant poate citi cererea altuia schimbând `id`-ul (IDOR), iar orice evaluator poate decide orice etapă.

## Alternative
1. Doar rolul (`requireRole`).
2. Rolul + accesul la obiect: proprietar, repartizare pe etapă, etapa curentă.

## Alegerea
Varianta 2. Rolul se verifică în middleware. Accesul la obiect se verifică în serviciu, prin:
- `findVisibleRequest(actor, id)`, care filtrează direct în interogare (solicitant: `applicantId = actor.id`; evaluator: există repartizare; admin: tot). Rezultatul este 404 dacă obiectul nu e vizibil;
- regula `decide()` din `domain/workflow.js`, care cere ca actorul să fie evaluatorul repartizat pentru etapa curentă.

## Experiment (planificat)
Scenariile S1–S10 din `docs/packages/SEC.md`, ca teste Supertest. Se rulează și pe o variantă cu verificare doar de rol, ca să se vadă diferența.

## Rezultat
Nerulat.

## Limite
Verificarea depinde de disciplina de a folosi `findVisibleRequest` în fiecare serviciu. Matricea de teste este plasa de siguranță. O rută nouă fără test poate scăpa.
