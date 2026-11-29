// My people: faces first. Who they are (from the family memory book), when they're coming, one tap to call.
import { useState } from "react";
import type { Member } from "@contracts";
import { formatTime12 } from "../../services/time";
import { relativeDay } from "../../speech/recite";
import { speak } from "../../speech/webSpeech";
import { useApp } from "../context";
import { useCollection } from "../hooks";
import { useT } from "../../i18n";
import { Icon } from "../icons";
import { useDay } from "./MyDay";
import { Empty } from "./parts";
import { useDiarist } from "./store";

function phoneKey(uid: string, contact: string) {
  return `anchor-phone-${uid}-${contact}`;
}
function getPhone(uid: string, contact: string): string {
  try {
    return localStorage.getItem(phoneKey(uid, contact)) ?? "";
  } catch {
    return "";
  }
}

export default function MyPeople() {
  const { user } = useApp();
  const { familyMemories, zone } = useDiarist();
  const { visits } = useDay();
  const members = (useCollection<Member>("members") ?? []).filter((m) => m.uid !== user.uid);
  const [editing, setEditing] = useState<string | null>(null);
  const tr = useT();
  const [num, setNum] = useState("");
  const [, bump] = useState(0);

  if (members.length === 0) return <Empty icon="people" title="Your family will appear here" />;

  return (
    <div className="people-grid">
      {members.map((m) => {
        const mems = familyMemories.filter((f) => f.authorId === m.uid || f.value.toLowerCase().includes(m.displayName.toLowerCase()));
        const photo = mems.find((f) => f.photoUrl)?.photoUrl;
        const about = mems[0]?.value ?? "";
        const first = about.split(/(?<=\.)\s/)[0];
        const visit = visits.find((v) => v.title.toLowerCase().includes(m.displayName.toLowerCase()));
        const phone = getPhone(user.uid, m.uid);
        const spoken = [about || `This is ${m.displayName}.`, visit ? `${visit.title} ${relativeDay(visit.startDate, zone)} at ${formatTime12(visit.scheduledTime)}.` : ""].join(" ");
        return (
          <article key={m.uid} className="person-big">
            {photo ? <img className="pb-photo" src={photo} alt={m.displayName} /> : <span className="pb-photo pb-initial">{m.displayName[0]}</span>}
            <h2>{m.displayName}</h2>
            {first && <p className="pb-about">{first}</p>}
            {visit && (
              <p className="pb-visit">
                <Icon name="calendar" size={22} /> {tr("visiting", { when: `${relativeDay(visit.startDate, zone).replace(/^on /, "")}, ${formatTime12(visit.scheduledTime)}` })}
              </p>
            )}
            <div className="pb-acts">
              <button type="button" className="secondary" onClick={() => speak(spoken, { id: `person-${m.uid}` })}>
                <Icon name="speaker" size={28} /> {tr("hear")}
              </button>
              {phone ? (
                <a className="btn call-btn" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>
                  <Icon name="phone" size={28} /> {tr("call")}
                </a>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setNum("");
                    setEditing(m.uid);
                  }}
                >
                  <Icon name="phone" size={24} /> {tr("addNumber")}
                </button>
              )}
            </div>
            {editing === m.uid && (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    localStorage.setItem(phoneKey(user.uid, m.uid), num.trim());
                  } catch {
                    /* storage blocked */
                  }
                  setEditing(null);
                  bump((n) => n + 1);
                }}
              >
                <label className="grow">
                  <span className="sr-only">Phone number for {m.displayName}</span>
                  <input type="tel" value={num} onChange={(e) => setNum(e.target.value)} placeholder="+91 …" autoFocus />
                </label>
                <button type="submit">{tr("save")}</button>
              </form>
            )}
          </article>
        );
      })}
    </div>
  );
}
