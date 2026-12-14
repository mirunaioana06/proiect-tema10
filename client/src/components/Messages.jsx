// Mesaje afișate prin text: eroare (cu detaliile de validare) și succes.
const FIELD_LABELS = {
  title: 'Titlu', purpose: 'Scop', details: 'Detalii', attachments: 'Atașamente',
  reason: 'Motivare', question: 'Întrebare', answer: 'Răspuns', stage: 'Etapă', reviewerId: 'Evaluator',
};

export function ErrorMessage({ error }) {
  if (!error) return null;
  return (
    <div className="message error" role="alert">
      <p>{error.message}</p>
      {error.details?.length > 0 && (
        <ul>
          {error.details.map((d) => (
            <li key={`${d.field}-${d.message}`}>{FIELD_LABELS[d.field] || d.field}: {d.message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SuccessMessage({ text }) {
  if (!text) return null;
  return <p className="message success" role="status">{text}</p>;
}

export function Loading({ text = 'Se încarcă…' }) {
  return <p className="loading" role="status">{text}</p>;
}
