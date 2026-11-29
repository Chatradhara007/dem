import { useState, type FormEvent } from "react";
import type { Backend } from "../services";
import { friendlyError } from "../services/errors";

const DEMO = [
  { label: "Anya — family contributor", email: "anya@anchor-demo.test" },
  { label: "Rama — diarist", email: "rama@anchor-demo.test" },
];

export default function Login({ backend }: { backend: Backend }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await backend.auth.signIn(email, password);
    } catch (err) {
      const code = (err as { code?: string }).code ?? "";
      setError(code.startsWith("auth/") ? "Email or password is not right." : friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card login" aria-labelledby="login-title">
      <h1 id="login-title">Sign in to Anchor</h1>
      <p className="muted">
        Demo accounts are fictional. {backend.mode === "fixtures" ? "In fixture mode any password works." : "Passwords are in the README."}
      </p>

      <div className="row wrap" role="group" aria-label="Fill in a demo account">
        {DEMO.map((d) => (
          <button key={d.email} type="button" className="secondary" onClick={() => setEmail(d.email)}>
            {d.label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="stack">
        <label>
          Email
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required={backend.mode === "live"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </section>
  );
}
