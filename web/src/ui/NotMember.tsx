// Signed in, but this account has no role in the circle. Shows exactly what to fix in Firestore.
import { useState } from "react";
import { useApp } from "./context";
import { Icon } from "./icons";

export default function NotMember() {
  const { user, backend } = useApp();
  const [copied, setCopied] = useState(false);
  const path = `circles/${backend.circleId}/members/${user.uid}`;
  const why =
    user.memberProblem === "permission-denied"
      ? "Firestore refused to let this account read the circle. Either the member document below doesn't exist (the rules only allow members to read), or the rules aren't deployed."
      : user.memberProblem === "timeout"
        ? "Firestore didn't answer in time. Check the connection and that Firestore is enabled for this project."
        : "There is no member document for this account's user ID. Documents created with a placeholder ID (like <rama_uid>) don't count.";
  const isDiarist = user.email.startsWith("diarist");

  return (
    <main className="login-shell" id="main">
      <section className="card login" style={{ maxWidth: 620 }}>
        <span className="brand">
          <Icon name="anchor" size={30} /> Anchor
        </span>
        <h1>This account isn't in the family circle yet</h1>
        <p>
          Signed in as <strong>{user.email}</strong>.
        </p>
        <p className="banner warn">{why}</p>
        <div className="stack-sm">
          <strong>Fix (Role 1, Firebase console → Firestore):</strong>
          <ol style={{ margin: 0, paddingLeft: "1.2rem", display: "grid", gap: "0.4rem" }}>
            <li>
              Create this document (the ID must be exactly this user ID):
              <pre style={{ whiteSpace: "pre-wrap", background: "var(--tint)", padding: "0.6rem", borderRadius: 10, margin: "0.4rem 0" }}>{path}</pre>
            </li>
            <li>
              Fields: <code>role</code> = <code>{isDiarist ? "diarist" : "contributor"}</code>, <code>displayName</code> = <code>{isDiarist ? "Rama" : "Anya"}</code>
            </li>
            <li>Use the same user ID in recipientId/authorId of the seeded memory and preferences (the preferences document ID is the diarist's user ID).</li>
            <li>Deploy the rules: <code>firebase deploy --only firestore:rules</code></li>
          </ol>
        </div>
        <div className="row wrap">
          <button
            type="button"
            className="secondary"
            onClick={() => {
              navigator.clipboard?.writeText(user.uid).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : "Copy user ID"}
          </button>
          <button type="button" onClick={() => location.reload()}>
            I've fixed it, reload
          </button>
          <button type="button" className="ghost" onClick={() => backend.auth.signOut()}>
            Sign out
          </button>
        </div>
      </section>
    </main>
  );
}
