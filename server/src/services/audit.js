// Pachetul AUD: scrierea și citirea jurnalului. Nu există funcții de modificare sau ștergere.
import { AuditEvent, User } from '../models/index.js';

/** Scrie un eveniment. Primește tranzacția celui care schimbă starea, ca să fie atomic. */
export function recordAudit({
  actor, requestId, action, stage = null, fromStatus = null, toStatus = null,
  outcome = 'SUCCES', details = null, at = new Date(),
}, transaction) {
  return AuditEvent.create({
    at,
    actorId: actor?.id ?? null,
    actorRole: actor?.role ?? null,
    action,
    entityType: 'Request',
    entityId: requestId,
    stage,
    fromStatus,
    toStatus,
    outcome,
    details,
  }, { transaction });
}

/**
 * Încercările refuzate (403/409) nu schimbă starea, deci nu au o tranzacție de însoțit.
 * Le scriem separat; dacă scrierea eșuează, refuzul rămâne valabil (limită documentată).
 */
export async function recordRefusal(actor, requestId, attemptedAction, code, at = new Date()) {
  try {
    await recordAudit({
      actor, requestId, action: 'OPERATIE_REFUZATA', outcome: 'REFUZAT',
      details: { attemptedAction, code }, at,
    });
  } catch {
    // intenționat ignorat: jurnalizarea unui refuz nu trebuie să transforme 403 în 500
  }
}

/** Cronologia unei cereri, în ordinea inserării (id crescător = ordine stabilă). */
export async function getTimeline(requestId) {
  const events = await AuditEvent.findAll({
    where: { entityType: 'Request', entityId: requestId },
    order: [['id', 'ASC']],
    include: [{ model: User, as: 'actor', attributes: ['id', 'displayName'] }],
  });
  return events.map((e) => ({
    id: e.id,
    at: e.at,
    actor: e.actor ? { id: e.actor.id, displayName: e.actor.displayName, role: e.actorRole } : null,
    action: e.action,
    stage: e.stage,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    outcome: e.outcome,
    details: e.details,
  }));
}
