import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { ErrorMessage, Loading } from '../components/Messages.jsx';
import { PURPOSE_LABELS } from '../labels.js';

const EMPTY = { title: '', purpose: 'BURSA', details: '' };

// Același formular controlat pentru creare (/cereri/noua) și editare (/cereri/:id/editare).
export default function RequestFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [fields, setFields] = useState(EMPTY);
  const [loading, setLoading] = useState(Boolean(id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!id) return;
    api(`/requests/${id}`)
      .then((r) => setFields({ title: r.title, purpose: r.purpose, details: r.details }))
      .catch(setError)
      .finally(() => setLoading(false));
  }, [id]);

  function update(name, value) {
    setFields((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // Trimitem doar câmpurile editabile; starea și proprietarul le stabilește serverul.
      const saved = await api(id ? `/requests/${id}` : '/requests', { method: id ? 'PUT' : 'POST', body: fields });
      navigate(`/cereri/${saved.id}`, { state: { notice: id ? 'Modificările au fost salvate.' : 'Ciorna a fost creată. Atașați documentele, apoi depuneți cererea.' } });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  if (loading) return <Loading />;

  return (
    <section className="card">
      <h1>{id ? `Editare cerere nr. ${id}` : 'Cerere nouă de adeverință'}</h1>
      <form onSubmit={handleSubmit}>
        <label htmlFor="title">Titlu</label>
        <input id="title" required minLength={5} maxLength={120} value={fields.title} onChange={(e) => update('title', e.target.value)} />

        <label htmlFor="purpose">Scopul adeverinței</label>
        <select id="purpose" value={fields.purpose} onChange={(e) => update('purpose', e.target.value)}>
          {Object.entries(PURPOSE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>

        <label htmlFor="details">Detalii (minimum 10 caractere la depunere)</label>
        <textarea id="details" rows={5} maxLength={2000} value={fields.details} onChange={(e) => update('details', e.target.value)} />

        <ErrorMessage error={error} />
        <div className="actions">
          <button type="submit" disabled={busy}>{busy ? 'Se salvează…' : 'Salvează ciorna'}</button>
          <Link className="button secondary" to={id ? `/cereri/${id}` : '/'}>Renunță</Link>
        </div>
      </form>
    </section>
  );
}
