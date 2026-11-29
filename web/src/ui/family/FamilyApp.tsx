// Family workspace (contributor role): desktop-first, sidebar navigation.
// Everything here is shared with the family circle; the diarist's private diary never appears.
import { useEffect, useState } from "react";
import type { CheckInPreference, Proposal, SharedMemory } from "@shared/contracts/types";
import { formatTime12 } from "../../services/time";
import { relativeDay } from "../../speech/recite";
import { CheckInPrefs, MemoryLibrary, SharedPlans } from "../CaregiverWorkspace";
import { useApp } from "../context";
import DiagnosticsDrawer from "../DiagnosticsDrawer";
import FamilyImporter from "../FamilyImporter";
import { useCollection, useDiarist } from "../hooks";
import { Icon, type IconName } from "../icons";

type Page = "overview" | "message" | "memories" | "checkins" | "plans";

export default function FamilyApp() {
  const { backend, user } = useApp();
  const diarist = useDiarist();
  const [page, setPage] = useState<Page>("overview");
  const [diagOpen, setDiagOpen] = useState(false);
  const memories = useCollection<SharedMemory>("sharedMemories") ?? [];
  const proposals = useCollection<Proposal>("proposals") ?? [];
  const [pref, setPref] = useState<CheckInPreference | null>(null);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    if (!diarist) return;
    return backend.live.watchPreference<CheckInPreference>(backend.circleId, diarist.uid, setPref);
  }, [backend, diarist]);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const waiting = memories.filter((m) => m.approvalStatus === "proposed" || m.approvalStatus === "revised").length;
  const pendingPlans = proposals.filter((p) => p.status === "pending").length;
  const name = diarist?.displayName ?? "your family member";

  const nav: { id: Page; icon: IconName; label: string; count?: number }[] = [
    { id: "overview", icon: "grid", label: "Overview" },
    { id: "message", icon: "message", label: "Family message" },
    { id: "memories", icon: "heart", label: "Memory book", count: waiting },
    { id: "checkins", icon: "bell", label: "Check-ins" },
    { id: "plans", icon: "calendar", label: "Shared plans", count: pendingPlans },
  ];

  return (
    <div className="f-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="f-side">
        <span className="brand">
          <Icon name="anchor" size={28} /> Anchor
        </span>
        <nav aria-label="Family workspace">
          {nav.map((n) => (
            <button key={n.id} type="button" aria-current={page === n.id ? "page" : undefined} onClick={() => setPage(n.id)}>
              <Icon name={n.icon} />
              {n.label}
              {!!n.count && <span className="count">{n.count}</span>}
            </button>
          ))}
        </nav>
        <div className="foot">
          <div className="row wrap">
            <span className={`badge ${backend.mode === "live" ? "badge-live" : "badge-fixture"}`}>{backend.mode === "live" ? "Live Firebase" : "Demo data"}</span>
            {!online && <span className="badge badge-offline">Offline</span>}
          </div>
          <button type="button" className="ghost" style={{ justifyContent: "flex-start" }} onClick={() => setDiagOpen(true)}>
            <Icon name="device" /> Diagnostics
          </button>
          <div className="me">
            <span className="avatar">{user.displayName[0]}</span>
            <span className="grow">
              {user.displayName}
              <small>Family contributor</small>
            </span>
            <button type="button" className="icon-btn" aria-label="Sign out" onClick={() => backend.auth.signOut()}>
              <Icon name="logout" />
            </button>
          </div>
        </div>
      </aside>

      <main id="main" className="f-main" key={page} tabIndex={-1}>
        {user.role === null && (
          <p className="banner warn" role="alert">
            This account isn't a member of the demo family circle. Shared panels will be empty.
          </p>
        )}
        {page === "overview" && (
          <Overview name={name} memories={memories} proposals={proposals} pref={pref} waiting={waiting} go={setPage} />
        )}
        {page === "message" && (
          <>
            <Head title="Family message" sub={`Turn a message into a visit plan for ${name}. You confirm the date and time; nothing is guessed.`} />
            <FamilyImporter />
          </>
        )}
        {page === "memories" && (
          <>
            <Head title="Memory book" sub={`People, places and routines you want ${name} to remember. ${name} approves each one.`} />
            <MemoryLibrary />
          </>
        )}
        {page === "checkins" && (
          <>
            <Head title="Check-ins" sub={`When Anchor gently checks in with ${name}. Quiet hours are always respected.`} />
            <div style={{ maxWidth: 640 }}>
              <CheckInPrefs />
            </div>
          </>
        )}
        {page === "plans" && (
          <>
            <Head title="Shared plans" sub={`Visits you proposed and whether ${name} has accepted them.`} />
            <SharedPlans />
          </>
        )}
      </main>
      <DiagnosticsDrawer open={diagOpen} onClose={() => setDiagOpen(false)} />
    </div>
  );
}

function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="f-head">
      <div className="stack-sm">
        <h1>{title}</h1>
        <p className="muted">{sub}</p>
      </div>
    </div>
  );
}

function Overview({
  name,
  memories,
  proposals,
  pref,
  waiting,
  go,
}: {
  name: string;
  memories: SharedMemory[];
  proposals: Proposal[];
  pref: CheckInPreference | null;
  waiting: number;
  go: (p: Page) => void;
}) {
  const { user } = useApp();
  const zone = pref?.zone ?? "Asia/Kolkata";
  const next = [...proposals]
    .filter((p) => p.status !== "rejected")
    .sort((a, b) => (a.startDate + a.scheduledTime).localeCompare(b.startDate + b.scheduledTime))[0];
  const approved = memories.filter((m) => m.approvalStatus === "approved").length;

  return (
    <>
      <div className="f-head">
        <div className="stack-sm">
          <p className="muted" style={{ fontWeight: 650 }}>
            Hello, {user.displayName}
          </p>
          <h1>Caring for {name}</h1>
        </div>
        <button type="button" onClick={() => go("message")}>
          <Icon name="message" /> Plan a visit from a message
        </button>
      </div>

      <div className="stat-row">
        <button type="button" className="stat" onClick={() => go("plans")}>
          <span className="k">
            <Icon name="calendar" size={18} /> Next plan
          </span>
          <span className="v">{next ? next.title : "Nothing planned"}</span>
          <span className="s">
            {next
              ? `${relativeDay(next.startDate, zone).replace(/^on /, "")} at ${formatTime12(next.scheduledTime)} · ${next.status === "accepted" ? `${name} accepted` : `waiting for ${name}`}`
              : "Paste a family message to plan one"}
          </span>
        </button>
        <button type="button" className="stat" onClick={() => go("memories")}>
          <span className="k">
            <Icon name="heart" size={18} /> Memory book
          </span>
          <span className="v">{approved} approved</span>
          <span className="s">{waiting ? `${waiting} waiting for ${name}` : "Nothing waiting"}</span>
        </button>
        <button type="button" className="stat" onClick={() => go("checkins")}>
          <span className="k">
            <Icon name="bell" size={18} /> Check-ins
          </span>
          <span className="v">
            {pref?.enabled ? (pref.mode === "fixed" ? (pref.times ?? []).map(formatTime12).join(" · ") : `Every ${pref.intervalMinutes} min`) : "Off"}
          </span>
          <span className="s">{pref ? `Quiet ${formatTime12(pref.quietHours.start)} – ${formatTime12(pref.quietHours.end)}` : "Not set"}</span>
        </button>
      </div>

      <section className="card stack">
        <h2>What you can and can't see</h2>
        <div className="privacy-explainer">
          <div className="shared">
            <strong>
              <Icon name="people" size={18} /> Shared with the family
            </strong>
            <span>Memory book entries {name} approved, check-in times, and visit plans.</span>
          </div>
          <div className="private">
            <strong>
              <Icon name="lock" size={18} /> Private to {name}
            </strong>
            <span>The diary, photos and voice notes. They stay on {name}'s device and are understood by the on-device model only.</span>
          </div>
        </div>
      </section>
    </>
  );
}
