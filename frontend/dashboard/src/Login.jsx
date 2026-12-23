import { useState } from "react";
import { login, register } from "./api.js";
import { Banner } from "./Shell.jsx";

const TRAIL = ["Submitted", "Assigned", "In progress", "Resolved", "Closed"];
const EMPTY = { name: "", email: "", password: "", department: "" };

// One card for both screens: mode is "login" or "signup".
export default function Login({ onLogin, mode }) {
  const creating = mode === "signup";
  const [type, setType] = useState("student");
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const label = type === "student" ? "Student" : "Faculty";

  const field = (key) => ({
    id: key,
    required: true,
    value: form[key],
    onChange: (e) => setForm({ ...form, [key]: e.target.value }),
  });

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const email = form.email.trim();
      const data = creating
        ? await register({ ...form, email, user_type: type })
        : await login(email, form.password);
      onLogin(data.token, data.user);
    } catch (err) {
      setError(
        !creating && err.status === 429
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
        <section className="auth-card">
          <div className="auth-art">
            <h2>Report it. Follow it. Confirm it is fixed.</h2>
            <ol>
              {TRAIL.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </div>
          <div className="auth-form">
            <div className="auth-tabs" role="group" aria-label="I am">
              {["student", "faculty"].map((t) => (
                <button key={t} type="button" aria-pressed={type === t}
                  onClick={() => { setType(t); setError(""); }}>
                  {t === "student" ? "Student" : "Faculty"}
                </button>
              ))}
            </div>
            <h1>{creating ? `Create ${label.toLowerCase()} profile` : `${label} sign-in`}</h1>
            <form onSubmit={handleSubmit}>
              {creating && (
                <div className="field">
                  <label htmlFor="name">Full name</label>
                  <input {...field("name")} autoComplete="name" minLength={2} maxLength={80} />
                </div>
              )}
              <div className="field">
                <label htmlFor="email">Email</label>
                <input {...field("email")} type="email" autoComplete="username" />
              </div>
              <div className="field">
                <label htmlFor="password">Password</label>
                <input {...field("password")} type="password"
                  autoComplete={creating ? "new-password" : "current-password"}
                  minLength={creating ? 8 : undefined} />
              </div>
              {creating && (
                <div className="field">
                  <label htmlFor="department">Department</label>
                  <select {...field("department")}>
                    <option value="">Choose a department</option>
                    <option>CSE</option>
                    <option>IT</option>
                    <option>ENTC</option>
                  </select>
                </div>
              )}
              {error && <p className="error" role="alert">{error}</p>}
              <button className="btn primary" type="submit" disabled={busy}>
                {creating ? "Create profile" : "Sign in"}
              </button>
            </form>
            <p className="hint back">
              {creating
                ? <>Already have a profile? <a href="#login">Sign in</a></>
                : <>New here? <a href="#signup">Create profile</a></>}
            </p>
            <p className="hint"><a href="#">Back to home</a></p>
          </div>
        </section>
      </main>
    </div>
  );
}
