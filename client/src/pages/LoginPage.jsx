import { useState } from 'react';
import { api } from '../api.js';
import { ErrorMessage } from '../components/Messages.jsx';

export default function LoginPage({ onLogin, notice }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api('/auth/login', { method: 'POST', body: { email, password } });
      onLogin(user);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <section className="card">
        <h1>Portal studențesc – cereri de adeverință</h1>
        {notice && <p className="message info" role="status">{notice}</p>}
        <form onSubmit={handleSubmit}>
          <label htmlFor="email">E-mail</label>
          <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <label htmlFor="password">Parolă</label>
          <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <ErrorMessage error={error} />
          <button type="submit" disabled={busy}>{busy ? 'Se verifică…' : 'Autentificare'}</button>
        </form>
      </section>
    </main>
  );
}
