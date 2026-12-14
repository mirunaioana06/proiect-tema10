import { useEffect, useState } from 'react';
import { apiGet } from '../api.js';

// Trei stări de afișare: încărcare, eroare, rezultat.
export default function HealthStatus() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError('');
    try {
      setHealth(await apiGet('/health'));
    } catch (err) {
      setHealth(null);
      setError(err.message || 'Serverul nu răspunde.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <section className="card" aria-live="polite">
      <h2>Starea serverului</h2>
      {loading && <p>Se verifică conexiunea…</p>}
      {!loading && error && <p className="error">Eroare: {error}</p>}
      {!loading && health && (
        <dl className="facts">
          <dt>API Express</dt>
          <dd>{health.status === 'ok' ? 'funcționează' : health.status}</dd>
          <dt>Baza de date</dt>
          <dd>
            {health.database.connected ? 'conectată' : 'deconectată'} ({health.database.engine}{' '}
            {health.database.version})
          </dd>
          <dt>Ora serverului</dt>
          <dd>{new Date(health.time).toLocaleString('ro-RO')}</dd>
        </dl>
      )}
      <button type="button" onClick={load} disabled={loading}>
        Verifică din nou
      </button>
    </section>
  );
}
