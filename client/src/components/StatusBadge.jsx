import { STATUS_LABELS } from '../labels.js';

// Starea apare ca text; culoarea doar o întărește (nu e singura informație).
export default function StatusBadge({ status }) {
  return <span className={`badge badge-${status.toLowerCase()}`}>{STATUS_LABELS[status]}</span>;
}
