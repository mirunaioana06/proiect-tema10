import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { ErrorMessage, Loading } from '../components/Messages.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import {
  PURPOSE_LABELS, STAGE_LABELS, STATUS_LABELS, formatDate,
} from '../labels.js';

const PAGE_SIZE = 10;
const TITLES = { APPLICANT: 'Cererile mele', REVIEWER: 'Cereri repartizate', ADMIN: 'Toate cererile' };
const SORTS = {
  '-createdAt': 'Data creării (cele mai noi)',
  createdAt: 'Data creării (cele mai vechi)',
  '-submittedAt': 'Data depunerii (cele mai noi)',
  submittedAt: 'Data depunerii (cele mai vechi)',
};

export default function RequestListPage({ user }) {
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('-createdAt');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  // Filtrarea, sortarea și paginarea se fac pe server (curs 09, slide-urile 14 și 16).
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ sort, limit: PAGE_SIZE, offset });
    if (status) params.set('status', status);
    setLoading(true);
    setError(null);
    api(`/requests?${params}`)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((err) => { if (!cancelled) setError(err); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [status, sort, offset]);

  // La schimbarea filtrului sau a sortării revenim la prima pagină.
  function changeStatus(value) { setStatus(value); setOffset(0); }
  function changeSort(value) { setSort(value); setOffset(0); }

  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <section>
      <div className="page-title">
        <h1>{TITLES[user.role]}</h1>
        {user.role === 'APPLICANT' && <Link className="button" to="/cereri/noua">Cerere nouă</Link>}
      </div>

      <form className="filters" onSubmit={(e) => e.preventDefault()}>
        <div>
          <label htmlFor="status">Stare</label>
          <select id="status" value={status} onChange={(e) => changeStatus(e.target.value)}>
            <option value="">Toate stările</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="sort">Ordonare</label>
          <select id="sort" value={sort} onChange={(e) => changeSort(e.target.value)}>
            {Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </form>

      {loading && <Loading />}
      <ErrorMessage error={error} />
      {!loading && !error && data?.items.length === 0 && (
        <p className="empty">Nu există cereri{status ? ` în starea „${STATUS_LABELS[status]}”` : ''}.</p>
      )}
      {!loading && !error && data?.items.length > 0 && (
        <>
          <p className="muted">{data.total} cereri găsite</p>
          <table className="requests">
            <thead>
              <tr>
                <th scope="col">Nr.</th>
                <th scope="col">Titlu</th>
                <th scope="col">Scop</th>
                <th scope="col">Stare</th>
                <th scope="col">Etapa curentă</th>
                {user.role !== 'APPLICANT' && <th scope="col">Solicitant</th>}
                <th scope="col">Creată</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.id}>
                  <td data-label="Nr.">{r.id}</td>
                  <td data-label="Titlu"><Link to={`/cereri/${r.id}`}>{r.title}</Link></td>
                  <td data-label="Scop">{PURPOSE_LABELS[r.purpose]}</td>
                  <td data-label="Stare"><StatusBadge status={r.status} /></td>
                  <td data-label="Etapa">{STAGE_LABELS[r.currentStage] || '—'}</td>
                  {user.role !== 'APPLICANT' && <td data-label="Solicitant">{r.applicant.displayName}</td>}
                  <td data-label="Creată">{formatDate(r.createdAt, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <nav className="pagination" aria-label="Paginare">
        <button type="button" className="secondary" disabled={loading || offset === 0} onClick={() => setOffset(offset - PAGE_SIZE)}>
          ← Pagina anterioară
        </button>
        <span>Pagina {page} din {pages}</span>
        <button type="button" className="secondary" disabled={loading || page >= pages} onClick={() => setOffset(offset + PAGE_SIZE)}>
          Pagina următoare →
        </button>
      </nav>
    </section>
  );
}
