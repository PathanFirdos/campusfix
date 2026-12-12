import { useState } from "react";
import { login } from "./api.js";
import { Banner } from "./Shell.jsx";

export default function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await login(email.trim(), password);
      onLogin(data.token, data.user);
    } catch (err) {
      setError(
        err.status === 429
          ? "Too many failed sign-ins. Wait 15 minutes and try again."
          : err.message
      );
      setBusy(false);
    }
  }

  return (
    <div className="shell">
      <Banner session={null} showSignIn={false} />
      <main className="centered">
      <section className="panel narrow">
        <h1>Sign in to CampusFix</h1>
        <p className="lead">Students and staff use the same sign-in.</p>
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="username" required
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="current-password" required
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? "Signing in" : "Sign in"}
          </button>
        </form>
        <p className="hint back"><a href="#">Back to home</a></p>
      </section>
      </main>
    </div>
  );
}
