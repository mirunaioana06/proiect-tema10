import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, attachmentUrl } from '../api.js';
import {
  AnswerForm, AssignForm, ClarificationForm, DecisionForm, SubmitButton, UploadForm,
} from '../components/Actions.jsx';
import AuditTimeline from '../components/AuditTimeline.jsx';
import { ErrorMessage, Loading, SuccessMessage } from '../components/Messages.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import {
  OUTCOME_LABELS, PURPOSE_LABELS, STAGE_LABELS, formatDate, formatDay,
} from '../labels.js';

const EDITABLE = ['CIORNA', 'CLARIFICARI_SOLICITATE'];

function PickupInfo({ request }) {
  if (request.status !== 'APROBATA') return null;
  return request.suggestedPickupDate
    ? <p className="message success">Adeverința poate fi ridicată începând cu <strong>{formatDay(request.suggestedPickupDate)}</strong> (prima zi lucrătoare după aprobare).</p>
    : <p className="message info">Estimarea datei de ridicare este momentan indisponibilă.</p>;
}

/** Ce acțiuni arătăm. Interfața doar ascunde butoanele inutile; serverul verifică oricum. */
function ActionPanel({ user, request, onDone }) {
  const assignment = request.assignments.find((a) => a.stage === request.currentStage);
  const openClarification = request.clarifications.find((c) => c.answer === null);
  const owner = user.role === 'APPLICANT' && request.applicant.id === user.id;
  const panels = [];

  if (owner && EDITABLE.includes(request.status)) {
    panels.push(<Link key="edit" className="button secondary" to={`/cereri/${request.id}/editare`}>Editează câmpurile cererii</Link>);
    panels.push(<UploadForm key="upload" requestId={request.id} onDone={onDone} />);
  }
  if (owner && request.status === 'CIORNA') panels.push(<SubmitButton key="submit" requestId={request.id} onDone={onDone} />);
  if (owner && request.status === 'CLARIFICARI_SOLICITATE' && openClarification) {
    panels.push(<AnswerForm key="answer" requestId={request.id} clarification={openClarification} onDone={onDone} />);
  }
  if (user.role === 'REVIEWER' && request.status === 'IN_EVALUARE' && assignment?.reviewer.id === user.id) {
    panels.push(<DecisionForm key="decide" request={request} onDone={onDone} />);
    panels.push(<ClarificationForm key="clarify" request={request} onDone={onDone} />);
  }
  if (user.role === 'REVIEWER' && request.status === 'IN_EVALUARE' && assignment?.reviewer.id !== user.id) {
    panels.push(<p key="info" className="muted">Nu sunteți evaluatorul desemnat pentru etapa curentă; puteți doar consulta cererea.</p>);
  }
  if (user.role === 'ADMIN' && request.status === 'DEPUSA') {
    panels.push(<AssignForm key="assign" request={request} onDone={onDone} />);
  }
  if (['APROBATA', 'RESPINSA'].includes(request.status)) {
    panels.push(<p key="final" className="muted">Cererea are o decizie finală și nu mai poate fi modificată.</p>);
  }
  if (panels.length === 0) return null;
  return <section className="card"><h2>Acțiuni disponibile</h2>{panels}</section>;
}

export default function RequestDetailPage({ user }) {
  const { id } = useParams();
  const location = useLocation();
  const [request, setRequest] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [version, setVersion] = useState(0);

  const load = useCallback(() => {
    setError(null);
    return api(`/requests/${id}`).then(setRequest).catch(setError);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // După fiecare acțiune recitim datele de pe server și abia apoi arătăm confirmarea,
  // ca mesajul și starea afișată să nu se contrazică.
  async function handleDone(text) {
    await load();
    setVersion((v) => v + 1);
    setNotice(text);
  }

  if (error && !request) return <><ErrorMessage error={error} /><Link to="/">Înapoi la listă</Link></>;
  if (!request) return <Loading />;

  return (
    <article className="detail">
      <p><Link to="/">← Înapoi la listă</Link></p>
      <div className="page-title">
        <h1>Cererea nr. {request.id}: {request.title}</h1>
        <StatusBadge status={request.status} />
      </div>
      <SuccessMessage text={notice} />
      <ErrorMessage error={error} />
      <PickupInfo request={request} />

      <section className="card">
        <dl className="facts">
          <dt>Stare</dt><dd><StatusBadge status={request.status} /></dd>
          <dt>Etapa curentă</dt><dd>{STAGE_LABELS[request.currentStage] || 'Nedepusă'}</dd>
          <dt>Solicitant</dt><dd>{request.applicant.displayName}</dd>
          <dt>Scop</dt><dd>{PURPOSE_LABELS[request.purpose]}</dd>
          <dt>Creată</dt><dd>{formatDate(request.createdAt)}</dd>
          <dt>Depusă</dt><dd>{formatDate(request.submittedAt)}</dd>
          <dt>Detalii</dt><dd className="pre">{request.details || '—'}</dd>
        </dl>
      </section>

      <ActionPanel user={user} request={request} onDone={handleDone} />

      <section className="card">
        <h2>Documente atașate</h2>
        {request.attachments.length === 0 ? <p className="empty">Nu există documente atașate.</p> : (
          <ul>
            {request.attachments.map((a) => (
              <li key={a.id}>
                <a href={attachmentUrl(request.id, a.id)}>{a.originalName}</a> ({Math.ceil(a.sizeBytes / 1024)} KB, {formatDate(a.createdAt)})
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Decizii și motivări</h2>
        {request.decisions.length === 0 ? <p className="empty">Nu există încă decizii.</p> : (
          <ul className="decisions">
            {request.decisions.map((d) => (
              <li key={d.id}>
                <strong>{STAGE_LABELS[d.stage]}: {OUTCOME_LABELS[d.outcome]}</strong> – {d.reviewer.displayName}, {formatDate(d.createdAt)}
                <blockquote>{d.reason}</blockquote>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Clarificări</h2>
        {request.clarifications.length === 0 ? <p className="empty">Nu s-au cerut clarificări.</p> : (
          <ul>
            {request.clarifications.map((c) => (
              <li key={c.id}>
                <p><strong>Întrebare ({STAGE_LABELS[c.stage]}):</strong> {c.question}</p>
                <p><strong>Răspuns:</strong> {c.answer ?? 'în așteptare'}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Evaluatori repartizați</h2>
        {request.assignments.length === 0 ? <p className="empty">Niciun evaluator repartizat.</p> : (
          <ul>
            {request.assignments.map((a) => <li key={a.id}>{STAGE_LABELS[a.stage]}: {a.reviewer.displayName}</li>)}
          </ul>
        )}
      </section>

      {user.role === 'ADMIN' && (
        <section className="card">
          <h2>Jurnal de audit</h2>
          <AuditTimeline requestId={request.id} version={version} />
        </section>
      )}
    </article>
  );
}
