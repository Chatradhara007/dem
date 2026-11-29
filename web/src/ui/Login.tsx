import { useState, type FormEvent } from "react";
import type { Backend } from "../services";
import { friendlyError } from "../services/errors";
import { Icon } from "./icons";

const DEMO = [
  { name: "Rama", role: "The person keeping the diary", email: "diarist@anchor-demo.test", photo: "" },
  { name: "Anya", role: "Family — granddaughter", email: "guardian@anchor-demo.test", photo: "/photos/anya.svg" },
];

export default function Login({ backend, warning }: { backend: Backend; warning?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e?: FormEvent, override?: string) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await backend.auth.signIn(override ?? email, password);
    } catch (err) {
      const code = (err as { code?: string }).code ?? "";
      setError(code.startsWith("auth/") ? "Email or password is not right." : friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  const fixtures = backend.mode === "fixtures";

  return (
    <main className="login-shell" id="main">
      <section className="card login" aria-labelledby="login-title">
        <span className="brand">
          <Icon name="anchor" size={34} /> Anchor
        </span>
        <div className="stack-sm">
          <h1 id="login-title">Welcome</h1>
          <p className="tag">A private memory companion. Your diary stays on your device.</p>
        </div>
        {warning && <p className="banner warn">{warning}</p>}

        <div className="who-pick" role="group" aria-label="Demo accounts">
          {DEMO.map((d) => (
            <button
              key={d.email}
              type="button"
              aria-pressed={email === d.email}
              disabled={busy}
              onClick={() => {
                setEmail(d.email);
                // Fixture mode: one tap signs in. Live mode: fill the email, then the password.
                if (fixtures) submit(undefined, d.email);
              }}
            >
              {d.photo ? <img className="avatar" src={d.photo} alt="" /> : <span className="avatar">{d.name[0]}</span>}
              <span>
                {d.name}
                <small>{d.role}</small>
              </span>
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="stack">
          <label>
            Email
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {!fixtures && (
            <label>
              Password
              <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy || !email}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="small muted">
          Demo accounts are fictional. {fixtures ? "Running on demo data — no Firebase needed." : "Passwords are in the README."}
        </p>
      </section>
    </main>
  );
}
