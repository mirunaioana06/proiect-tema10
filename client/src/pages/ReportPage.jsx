import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorMessage, Loading } from '../components/Messages.jsx';
import { STATUS_LABELS } from '../labels.js';

export default function ReportPage() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/reports/status-counts').then(setReport).catch(setError);
  }, []);

  if (error) return <ErrorMessage error={error} />;
  if (!report) return <Loading />;

  return (
    <section className="card">
      <h1>Raport: cereri pe stări</h1>
      <table className="report">
        <thead><tr><th scope="col">Stare</th><th scope="col">Număr de cereri</th></tr></thead>
        <tbody>
          {Object.entries(report.counts).map(([status, count]) => (
            <tr key={status}><td>{STATUS_LABELS[status]}</td><td>{count}</td></tr>
          ))}
        </tbody>
        <tfoot><tr><th scope="row">Total</th><td>{report.total}</td></tr></tfoot>
      </table>
    </section>
  );
}
