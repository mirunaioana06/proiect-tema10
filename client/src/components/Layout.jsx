import { NavLink, Outlet } from 'react-router-dom';
import { ROLE_LABELS } from '../labels.js';

const MENUS = {
  APPLICANT: [['/', 'Cererile mele'], ['/cereri/noua', 'Cerere nouă']],
  REVIEWER: [['/', 'Cereri repartizate']],
  ADMIN: [['/', 'Toate cererile'], ['/raport', 'Raport pe stări']],
};

export default function Layout({ user, onLogout, busy }) {
  return (
    <>
      <header className="site-header">
        <div className="brand">
          <strong>Portal studențesc</strong>
          <span>Cereri de adeverință</span>
        </div>
        <nav aria-label="Meniu principal">
          <ul>
            {MENUS[user.role].map(([to, label]) => (
              <li key={to}><NavLink to={to} end>{label}</NavLink></li>
            ))}
          </ul>
        </nav>
        <div className="user-box">
          <span>{user.displayName} · {ROLE_LABELS[user.role]}</span>
          <button type="button" className="secondary" onClick={onLogout} disabled={busy}>Deconectare</button>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}
