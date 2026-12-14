import { useEffect, useState } from 'react';
import {
  BrowserRouter, Link, Navigate, Route, Routes, useLocation,
} from 'react-router-dom';
import { api } from './api.js';
import HealthStatus from './components/HealthStatus.jsx';
import Layout from './components/Layout.jsx';
import { Loading } from './components/Messages.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ReportPage from './pages/ReportPage.jsx';
import RequestDetailPage from './pages/RequestDetailPage.jsx';
import RequestFormPage from './pages/RequestFormPage.jsx';
import RequestListPage from './pages/RequestListPage.jsx';

function NotFound() {
  return <section className="card"><h1>Pagina nu există</h1><Link to="/">Înapoi la listă</Link></section>;
}

function RoleOnly({ user, role, children }) {
  return user.role === role ? children : <p className="message error" role="alert">Acces refuzat: pagina este doar pentru alt rol.</p>;
}

// Dacă nu există sesiune, orice adresă internă duce la autentificare; după login revenim acolo.
function LoginRoute({ user, onLogin, notice }) {
  const location = useLocation();
  if (user) return <Navigate to={location.state?.from || '/'} replace />;
  return <LoginPage onLogin={onLogin} notice={notice} />;
}

function Protected({ user, children }) {
  const location = useLocation();
  if (!user) return <Navigate to="/autentificare" replace state={{ from: location.pathname }} />;
  return children;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // La reîncărcare întrebăm serverul cine este autentificat (cookie-ul nu se poate citi din JS).
  useEffect(() => {
    api('/auth/me').then((r) => setUser(r.user)).catch(() => setUser(null)).finally(() => setChecking(false));
    const expired = () => { setUser(null); setNotice('Sesiunea a expirat. Autentificați-vă din nou.'); };
    window.addEventListener('session-expired', expired);
    return () => window.removeEventListener('session-expired', expired);
  }, []);

  async function logout() {
    setBusy(true);
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setBusy(false);
    setUser(null);
    setNotice('V-ați deconectat.');
  }

  function login(loggedIn) {
    setNotice('');
    setUser(loggedIn);
  }

  if (checking) return <main><Loading text="Se verifică sesiunea…" /></main>;

  const guard = (element) => <Protected user={user}>{element}</Protected>;

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/autentificare" element={<LoginRoute user={user} onLogin={login} notice={notice} />} />
        <Route path="/stare" element={<main><HealthStatus /></main>} />
        <Route element={guard(user && <Layout user={user} onLogout={logout} busy={busy} />)}>
          <Route path="/" element={user && <RequestListPage key={user.id} user={user} />} />
          <Route path="/cereri/noua" element={user && <RoleOnly user={user} role="APPLICANT"><RequestFormPage /></RoleOnly>} />
          <Route path="/cereri/:id" element={user && <RequestDetailPage user={user} />} />
          <Route path="/cereri/:id/editare" element={user && <RoleOnly user={user} role="APPLICANT"><RequestFormPage /></RoleOnly>} />
          <Route path="/raport" element={user && <RoleOnly user={user} role="ADMIN"><ReportPage /></RoleOnly>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
