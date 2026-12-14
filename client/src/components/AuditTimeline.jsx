import { useEffect, useState } from 'react';
import { api } from '../api.js';
import {
  ACTION_LABELS, ROLE_LABELS, STAGE_LABELS, STATUS_LABELS, formatDate,
} from '../labels.js';
import { ErrorMessage, Loading } from './Messages.jsx';

// Cronologia AUD (doar administrator; serverul refuză celelalte roluri).
export default function AuditTimeline({ requestId, version }) {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api(`/requests/${requestId}/audit`).then((r) => setEvents(r.events)).catch(setError);
  }, [requestId, version]);

  if (error) return <ErrorMessage error={error} />;
  if (!events) return <Loading text="Se încarcă cronologia…" />;

  return (
    <table className="timeline">
      <caption>Cronologia cererii ({events.length} evenimente, în ordinea înregistrării)</caption>
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">Moment</th>
          <th scope="col">Actor</th>
          <th scope="col">Acțiune</th>
          <th scope="col">Etapă</th>
          <th scope="col">Stare înainte → după</th>
          <th scope="col">Rezultat</th>
        </tr>
      </thead>
      <tbody>
        {events.map((e, i) => (
          <tr key={e.id} className={e.outcome === 'REFUZAT' ? 'refused' : ''}>
            <td data-label="#">{i + 1}</td>
            <td data-label="Moment">{formatDate(e.at)}</td>
            <td data-label="Actor">{e.actor ? `${e.actor.displayName} (${ROLE_LABELS[e.actor.role]})` : 'sistem'}</td>
            <td data-label="Acțiune">
              {ACTION_LABELS[e.action] || e.action}
              {e.details?.attemptedAction ? ` (${e.details.attemptedAction}, ${e.details.code})` : ''}
            </td>
            <td data-label="Etapă">{STAGE_LABELS[e.stage] || '—'}</td>
            <td data-label="Stări">
              {e.toStatus ? `${STATUS_LABELS[e.fromStatus] || '—'} → ${STATUS_LABELS[e.toStatus]}` : '—'}
            </td>
            <td data-label="Rezultat">{e.outcome === 'SUCCES' ? 'Succes' : 'Refuzat'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
