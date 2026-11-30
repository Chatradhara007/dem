// Today Board: like a dementia day-clock on the kitchen wall.
// What day it is, what part of the day, what's next, who's visiting, and one big Talk button.
import { useEffect, useState } from "react";
import type { SharedMemory } from "@contracts";
import { localeOf, useLang, useT } from "../../i18n";
import { itemName, sayTime } from "../../services/assistantIndic";
import { friendlyError } from "../../services/errors";
import { formatTime12 } from "../../services/time";
import { partOfDay, relativeDay } from "../../speech/recite";
import { useApp } from "../context";
import { Icon } from "../icons";
import { iconFor, useDay } from "./MyDay";
import { SpeakButton } from "./parts";
import { useDiarist } from "./store";
import { askChips } from "./Talk";

export default function Home() {
  const { user } = useApp();
  const { zone, go, pendingMemories, familyMemories } = useDiarist();
  const { next, visits } = useDay();
  const lang = useLang();
  const tr = useT();
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(id);
  }, []);

  const pod = partOfDay(zone, now);
  const loc = localeOf(lang);
  const visit = visits[0];
  const time = (hhmm: string) => (lang === "en" ? formatTime12(hhmm) : sayTime(hhmm, lang));
  const visitWhen = visit ? `${lang === "en" ? relativeDay(visit.startDate, zone).replace(/^on /, "") : visit.startDate === new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(now) ? tr("today") : tr("tomorrow")} · ${time(visit.scheduledTime)}` : "";
  const visitorPhoto = visit ? familyMemories.find((m) => m.photoUrl && visit.title.toLowerCase().includes(m.authorName.toLowerCase()))?.photoUrl : undefined;
  const greet = pod === "morning" ? tr("goodMorning") : pod === "afternoon" ? tr("goodAfternoon") : tr("goodEvening");
  const podWord = tr(pod);

  return (
    <div className="board">
      <section className={`board-clock ${pod}`} aria-label="Today">
        <div className="bc-left">
          <p className="bc-hello">
            {greet}, {user.displayName}
          </p>
          <p className="bc-day">{now.toLocaleDateString(loc, { weekday: "long", timeZone: zone })}</p>
          <p className="bc-date">{now.toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric", timeZone: zone })}</p>
        </div>
        <div className="bc-right">
          <span className="bc-pod">
            <Icon name={pod === "night" || pod === "evening" ? "moon" : "sun"} size={40} /> {podWord}
          </span>
          <p className="bc-time">{now.toLocaleTimeString(lang === "en" ? "en-US" : loc, { hour: "numeric", minute: "2-digit", timeZone: zone })}</p>
        </div>
      </section>

      <section className="board-rows">
        <button type="button" className="board-row" onClick={() => go({ name: "day" })}>
          <span className="br-label">{tr("next")}</span>
          <span className="br-ic">
            <Icon name={next ? iconFor(next) : "moon"} size={36} />
          </span>
          <span className="br-what">{next ? itemName(next, lang) : tr("nothingNext")}</span>
          <span className="br-when">{next ? time(next.time) : ""}</span>
        </button>
        <button type="button" className="board-row" onClick={() => go({ name: "people" })}>
          <span className="br-label">{tr("visit")}</span>
          {visitorPhoto ? (
            <img className="br-photo" src={visitorPhoto} alt="" />
          ) : (
            <span className="br-ic">
              <Icon name="people" size={36} />
            </span>
          )}
          <span className="br-what">{visit ? visit.title : tr("noVisits")}</span>
          <span className="br-when">{visitWhen}</span>
        </button>
      </section>

      <button type="button" className="board-talk" onClick={() => go({ name: "talk", listen: true })}>
        <span className="bt-mic">
          <Icon name="mic" size={56} />
        </span>
        <span className="bt-label">{tr("tapTalk")}</span>
      </button>

      <div className="ask-chips">
        {askChips(lang).map((c) => (
          <button key={c.label} type="button" onClick={() => go({ name: "talk", ask: c.ask })}>
            <Icon name={c.icon} size={28} />
            {c.label}
          </button>
        ))}
      </div>

      {pendingMemories.length > 0 && <FamilyAsks items={pendingMemories} />}
    </div>
  );
}

/** Family suggested something for the memory book; the person decides, with big yes/no. */
function FamilyAsks({ items }: { items: SharedMemory[] }) {
  const { backend } = useApp();
  const { toast } = useDiarist();
  const tr = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(m: SharedMemory, action: "approve" | "reject") {
    setBusy(m.id);
    setError(null);
    try {
      await backend.api.updateMemory(backend.circleId, m.id, { action, baseRevision: m.revision });
      toast(action === "approve" ? "✓" : "—");
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {items.map((m) => (
        <div key={m.id} className="family-ask">
          <div className="who">
            {m.photoUrl ? <img className="avatar lg" src={m.photoUrl} alt="" /> : <span className="avatar lg">{m.authorName[0]}</span>}
            <span className="fa-text">
              <strong>{tr("familyWants", { name: m.authorName })}</strong>
              {m.value}
            </span>
          </div>
          <div className="fa-acts">
            <SpeakButton id={`ask-${m.id}`} text={`${tr("familyWants", { name: m.authorName })} ${m.value}`} label={tr("hear")} className="secondary" />
            <button type="button" className="secondary" disabled={busy === m.id} onClick={() => decide(m, "reject")}>
              <Icon name="close" /> {tr("no")}
            </button>
            <button type="button" disabled={busy === m.id} onClick={() => decide(m, "approve")}>
              <Icon name="check" /> {tr("yes")}
            </button>
          </div>
        </div>
      ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
