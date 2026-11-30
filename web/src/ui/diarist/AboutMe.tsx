// "About you": Rama's basic facts. Read aloud, edit by hand, or add by telling Anchor
// ("my birthday is 12 March"). Updates live when Talk saves something.
import { useEffect, useState } from "react";
import { ABOUT_FIELDS, type About, loadAbout, onAboutChange, saveAboutAll } from "../../services/profile";
import { speak } from "../../speech/webSpeech";
import { Icon } from "../icons";

export default function AboutMe({ uid, name }: { uid: string; name: string }) {
  const [about, setAboutState] = useState<About>(() => loadAbout(uid));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<About>({});
  useEffect(() => onAboutChange(() => setAboutState(loadAbout(uid))), [uid]);
  const filled = ABOUT_FIELDS.filter(([k]) => about[k]);

  const spoken = filled.length
    ? `You are ${name}. ` + filled.map(([k, label]) => `${label}: ${about[k]}.`).join(" ")
    : `You are ${name}. Your family can add your birthday, address and doctor here.`;

  return (
    <section className="about-me">
      <div className="about-head">
        <span className="tn-face">{name[0]}</span>
        <div>
          <h2>About you, {name}</h2>
          <p className="about-sub">{filled.length ? "Anchor uses this to help you." : "Nothing here yet. Tell Anchor “my birthday is 12 March”, or tap Edit."}</p>
        </div>
        <div className="about-acts">
          <button type="button" className="secondary" onClick={() => speak(spoken, { id: "about-me" })}>
            <Icon name="speaker" size={24} /> Hear
          </button>
          <button type="button" className="ghost" onClick={() => { setDraft(about); setEditing((e) => !e); }}>
            {editing ? "Close" : "Edit"}
          </button>
        </div>
      </div>
      {!editing && filled.length > 0 && (
        <dl className="about-list">
          {filled.map(([k, label]) => (
            <div key={k}>
              <dt>{label}</dt>
              <dd>{about[k]}</dd>
            </div>
          ))}
        </dl>
      )}
      {editing && (
        <form
          className="about-form"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, (v ?? "").trim()]).filter(([, v]) => v)) as About;
            saveAboutAll(uid, clean);
            setEditing(false);
          }}
        >
          {ABOUT_FIELDS.map(([k, label]) => (
            <label key={k}>
              {label}
              <input value={draft[k] ?? ""} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
            </label>
          ))}
          <div className="row">
            <button type="submit">Save</button>
            <button type="button" className="ghost" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
