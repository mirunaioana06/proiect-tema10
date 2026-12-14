// Formularele de acțiune de pe pagina unei cereri. Fiecare blochează butonul cât timp
// cererea e în curs (fără trimiteri duble) și cere confirmare pentru pașii ireversibili.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { STAGE_LABELS } from '../labels.js';
import { ErrorMessage } from './Messages.jsx';

function useAction(onDone) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function run(operation, successText, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return false;
    setBusy(true);
    setError(null);
    try {
      await operation();
      await onDone(successText);
      return true;
    } catch (err) {
      setError(err);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function UploadForm({ requestId, onDone }) {
  const [file, setFile] = useState(null);
  const [inputKey, setInputKey] = useState(0);
  const { busy, error, run } = useAction(onDone);

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData();
    form.append('file', file);
    const ok = await run(() => api(`/requests/${requestId}/attachments`, { method: 'POST', form }), `Fișierul „${file.name}” a fost atașat.`);
    if (ok) { setFile(null); setInputKey((k) => k + 1); }
  }

  return (
    <form onSubmit={handleSubmit} className="inline-form">
      <label htmlFor="file">Atașează un document (PDF, PNG sau JPEG, maximum 2 MB)</label>
      <input key={inputKey} id="file" type="file" accept=".pdf,.png,.jpg,.jpeg" required onChange={(e) => setFile(e.target.files[0] || null)} />
      <ErrorMessage error={error} />
      <button type="submit" disabled={busy || !file}>{busy ? 'Se încarcă…' : 'Încarcă documentul'}</button>
    </form>
  );
}

export function SubmitButton({ requestId, onDone }) {
  const { busy, error, run } = useAction(onDone);
  return (
    <div>
      <ErrorMessage error={error} />
      <button
        type="button"
        disabled={busy}
        onClick={() => run(
          () => api(`/requests/${requestId}/submission`, { method: 'POST', body: {} }),
          'Cererea a fost depusă. Așteaptă repartizarea unui evaluator.',
          'Depuneți cererea? După depunere nu o mai puteți modifica decât dacă vi se cer clarificări.',
        )}
      >
        {busy ? 'Se depune…' : 'Depune cererea'}
      </button>
    </div>
  );
}

export function AnswerForm({ requestId, clarification, onDone }) {
  const [answer, setAnswer] = useState('');
  const { busy, error, run } = useAction(onDone);
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => api(`/requests/${requestId}/clarifications/${clarification.id}`, { method: 'PUT', body: { answer } }),
          'Răspunsul a fost trimis. Cererea revine în evaluare la aceeași etapă.');
      }}
    >
      <p><strong>Întrebarea evaluatorului:</strong> {clarification.question}</p>
      <label htmlFor="answer">Răspunsul dumneavoastră</label>
      <textarea id="answer" rows={3} required minLength={5} value={answer} onChange={(e) => setAnswer(e.target.value)} />
      <ErrorMessage error={error} />
      <button type="submit" disabled={busy}>{busy ? 'Se trimite…' : 'Trimite răspunsul'}</button>
    </form>
  );
}

export function ClarificationForm({ request, onDone }) {
  const [question, setQuestion] = useState('');
  const { busy, error, run } = useAction(onDone);
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => api(`/requests/${request.id}/clarifications`, { method: 'POST', body: { stage: request.currentStage, question } }),
          'Clarificările au fost solicitate.');
      }}
    >
      <label htmlFor="question">Ce trebuie clarificat?</label>
      <textarea id="question" rows={3} required minLength={5} value={question} onChange={(e) => setQuestion(e.target.value)} />
      <ErrorMessage error={error} />
      <button type="submit" className="secondary" disabled={busy}>{busy ? 'Se trimite…' : 'Solicită clarificări'}</button>
    </form>
  );
}

export function DecisionForm({ request, onDone }) {
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction(onDone);
  const finalStage = request.currentStage === 'DECIZIE_FINALA';
  const approveLabel = finalStage ? 'Aprobă final cererea' : 'Aprobă etapa 1 (trimite la decizia finală)';

  function decide(outcome) {
    const text = outcome === 'RESPINS'
      ? 'Respingeți cererea? Decizia este definitivă.'
      : finalStage
        ? 'Aprobați final cererea? Decizia este definitivă.'
        : 'Aprobați verificarea documentelor? Cererea va aștepta repartizarea pentru decizia finală.';
    const success = outcome === 'RESPINS' ? 'Cererea a fost respinsă.'
      : finalStage ? 'Cererea a fost aprobată final.' : 'Etapa 1 a fost aprobată. Cererea așteaptă repartizarea pentru decizia finală.';
    // stage = etapa văzută pe ecran: dacă între timp s-a schimbat, serverul răspunde 409.
    run(() => api(`/requests/${request.id}/decisions`, { method: 'POST', body: { stage: request.currentStage, outcome, reason } }), success, text);
  }

  return (
    <form className="inline-form" onSubmit={(e) => e.preventDefault()}>
      <p className="muted">
        {finalStage
          ? 'Decizia finală: aprobarea face cererea „Aprobată”.'
          : 'Etapa 1: aprobarea NU aprobă cererea, ci o trimite la etapa „Decizia finală”.'}
      </p>
      <label htmlFor="reason">Motivarea deciziei (obligatorie, minimum 10 caractere)</label>
      <textarea id="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      <ErrorMessage error={error} />
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => decide('APROBAT')}>{approveLabel}</button>
        <button type="button" className="danger" disabled={busy} onClick={() => decide('RESPINS')}>Respinge cererea</button>
      </div>
    </form>
  );
}

export function AssignForm({ request, onDone }) {
  const [reviewers, setReviewers] = useState([]);
  const [reviewerId, setReviewerId] = useState('');
  const [loadError, setLoadError] = useState(null);
  const { busy, error, run } = useAction(onDone);

  useEffect(() => {
    api('/users?role=REVIEWER').then((r) => setReviewers(r.items)).catch(setLoadError);
  }, []);

  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        const name = reviewers.find((r) => r.id === Number(reviewerId))?.displayName;
        run(() => api(`/requests/${request.id}/assignments`, { method: 'POST', body: { stage: request.currentStage, reviewerId: Number(reviewerId) } }),
          `${name} a fost repartizat(ă) pentru ${STAGE_LABELS[request.currentStage]}.`,
          `Repartizați pe ${name} pentru ${STAGE_LABELS[request.currentStage]}?`);
      }}
    >
      <label htmlFor="reviewer">Evaluator pentru {STAGE_LABELS[request.currentStage]}</label>
      <select id="reviewer" required value={reviewerId} onChange={(e) => setReviewerId(e.target.value)}>
        <option value="">Alegeți evaluatorul…</option>
        {reviewers.map((r) => <option key={r.id} value={r.id}>{r.displayName}</option>)}
      </select>
      <ErrorMessage error={loadError || error} />
      <button type="submit" disabled={busy || !reviewerId}>{busy ? 'Se repartizează…' : 'Repartizează'}</button>
    </form>
  );
}
