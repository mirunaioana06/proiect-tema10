import HealthStatus from './components/HealthStatus.jsx';

export default function App() {
  return (
    <>
      <header className="site-header">
        <h1>Cereri de adeverință</h1>
        <p>Schelet M1 – verificarea legăturii React → Express → SQLite</p>
      </header>
      <main>
        <HealthStatus />
      </main>
    </>
  );
}
