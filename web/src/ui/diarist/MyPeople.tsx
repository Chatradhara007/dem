// My people: faces first. Who they are (from the family memory book), when they're coming, one tap to call.
import { useEffect, useState } from "react";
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
import { findPerson, loadPeople, onPeopleChange, relationCore, removePerson, seedDemoFamily, updatePerson, upsertPerson } from "../../services/people";
import FamilyTree, { type TreePerson } from "./FamilyTree";
import AboutMe from "./AboutMe";
import { DEMO_ABOUT, loadAbout, saveAboutAll } from "../../services/profile";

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
  const [told, setTold] = useState(() => loadPeople(user.uid));
  useEffect(() => onPeopleChange(() => setTold(loadPeople(user.uid))), [user.uid]);

  const [view, setView] = useState<"tree" | "cards">("tree");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ name: string; relation: string; about: string; id?: string }>({ name: "", relation: "", about: "" });
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    const el = document.querySelector(adding ? ".add-person" : ".person-panel");
    el?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [picked, adding]);
  const [flash, setFlash] = useState("");
  const say = (msg: string) => { setFlash(msg); window.setTimeout(() => setFlash((f) => (f === msg ? "" : f)), 3500); };
  const openAdd = (preset: Partial<typeof form> = {}) => { setForm({ name: "", relation: "", about: "", ...preset, id: undefined }); setAdding(true); setPicked(null); };
  const openEdit = (p: { id: string; name: string; relation: string; about?: string }) => {
    setForm({ id: p.id, name: p.name, relation: relationCore(p.relation), about: p.about ?? "" }); setAdding(true); setPicked(null);
  };
  const normRel = (rel: string) => (/^(your|my)\b/i.test(rel) || /['’]s\b/.test(rel) ? rel.replace(/^my\b/i, "your") : `your ${rel}`);

  // Everyone in one list for the tree: people Rama told Anchor about, and family members.
  const treePeople: TreePerson[] = [
    ...told.map((p) => ({ key: p.id, name: p.name, relation: p.relation, about: p.about, source: "told" as const })),
    ...members
      .filter((m) => !told.some((p) => p.name.toLowerCase() === m.displayName.toLowerCase()))
      .map((m) => {
        const mem = familyMemories.find((f) => f.authorId === m.uid || f.value.toLowerCase().includes(m.displayName.toLowerCase()));
        const rel = mem?.value.match(/\byour ([a-z' -]+?)(?:[.,]|$)/i)?.[1];
        return { key: m.uid, name: m.displayName, relation: rel ? `your ${rel}` : "your family", about: mem?.value, photo: mem?.photoUrl ?? undefined, source: "family" as const };
      }),
  ];


  const pickedPerson = picked ? treePeople.find((p) => p.key === picked) : undefined;
  const removeTold = (id: string, name: string) => {
    if (!window.confirm(`Remove ${name} from your people?`)) return;
    removePerson(user.uid, id);
    setTold(loadPeople(user.uid));
    setPicked(null);
    say(`Removed ${name}.`);
  };
  const panel = pickedPerson && (
    <aside className="person-panel" aria-label={`${pickedPerson.name}`}>
      <span className="pb-photo pb-initial">{pickedPerson.name.replace(/^(Dr|Mrs|Mr|Ms)\.?\s+/i, "")[0]}</span>
      <div className="pp-text">
        <h3>{pickedPerson.name}</h3>
        <p>{relationCore(pickedPerson.relation).replace(/^\w/, (c) => c.toUpperCase())}{pickedPerson.about ? `. ${pickedPerson.about}` : ""}</p>
        {pickedPerson.source === "family" && <p className="pb-src">Family account. Editing adds your own note.</p>}
      </div>
      <div className="pp-acts">
        <button type="button" className="secondary" onClick={() => speak(`${pickedPerson.name} is ${pickedPerson.relation}.${pickedPerson.about ? ` ${pickedPerson.about}.` : ""}`, { id: `pick-${pickedPerson.key}` })}>
          <Icon name="speaker" size={24} /> {tr("hear")}
        </button>
        <button type="button" className="secondary" onClick={() => {
          if (pickedPerson.source === "told") openEdit({ id: pickedPerson.key, name: pickedPerson.name, relation: pickedPerson.relation, about: pickedPerson.about });
          else { const p = upsertPerson(user.uid, { name: pickedPerson.name, relation: pickedPerson.relation, about: pickedPerson.about }); setTold(loadPeople(user.uid)); openEdit(p); }
        }}>Edit</button>
        <button type="button" className="secondary" onClick={() => openAdd({ relation: `${pickedPerson.name}'s ` })}>+ Add {pickedPerson.name}'s relative</button>
        {pickedPerson.source === "told" && <button type="button" className="ghost danger" onClick={() => removeTold(pickedPerson.key, pickedPerson.name)}>Remove</button>}
        <button type="button" className="ghost" onClick={() => setPicked(null)} aria-label="Close">Close</button>
      </div>
    </aside>
  );
  const toolbar = (
    <>
    <AboutMe uid={user.uid} name={user.displayName} />
    <div className="people-tools">
      <div className="seg" role="tablist" aria-label="How to show your people">
        <button type="button" role="tab" aria-selected={view === "tree"} className={view === "tree" ? "on" : ""} onClick={() => setView("tree")}>Family tree</button>
        <button type="button" role="tab" aria-selected={view === "cards"} className={view === "cards" ? "on" : ""} onClick={() => setView("cards")}>Cards</button>
      </div>
      <button type="button" className="secondary" onClick={() => (adding && !form.id ? setAdding(false) : openAdd())}>
        + Add a person
      </button>
      {told.length < 3 && (
        <button type="button" className="ghost" onClick={() => { seedDemoFamily(user.uid); if (!Object.keys(loadAbout(user.uid)).length) saveAboutAll(user.uid, DEMO_ABOUT); }}>
          Load demo family
        </button>
      )}
      <p className="people-hint">Tap anyone to edit or remove them. You can also tell Anchor: “Rakshit is my aunt's son.”</p>
    </div>
    {flash && <p className="people-flash" role="status">{flash}</p>}
    </>
  );

  const addForm = adding && (
    <form
      className="add-person"
      aria-label={form.id ? "Edit person" : "Add a person"}
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.name.trim() || !form.relation.trim()) return say("Please fill in the name and who they are to you.");
        const relation = normRel(form.relation.trim());
        let saved;
        if (form.id) {
          const clash = findPerson(user.uid, form.name);
          if (clash && clash.id !== form.id) return say(`${clash.name} is already in your people.`);
          saved = updatePerson(user.uid, form.id, { name: form.name, relation, about: form.about });
        } else saved = upsertPerson(user.uid, { name: form.name, relation, about: form.about });
        setTold(loadPeople(user.uid));
        say(form.id ? `Saved changes to ${saved?.name}.` : `Added ${saved?.name}, ${saved?.relation}.`);
        setForm({ name: "", relation: "", about: "" });
        setAdding(false);
        if (saved) setPicked(saved.id);
      }}
    >
      <h3 className="ap-title">{form.id ? `Edit ${form.name || "person"}` : "Add a person"}</h3>
      <label>
        Name
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Rakshit" autoFocus />
      </label>
      <label>
        Who are they to you?
        <input list="relations" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} placeholder="aunt's son" />
        <datalist id="relations">
          {["wife", "husband", "son", "daughter", "grandson", "granddaughter", "brother", "sister", "cousin", "aunt", "uncle", "nephew", "niece", "daughter-in-law", "son-in-law", "friend", "neighbour", "doctor", "carer"].map((r) => <option key={r} value={r} />)}
        </datalist>
      </label>
      <label>
        Something to remember (optional)
        <input value={form.about} onChange={(e) => setForm({ ...form, about: e.target.value })} placeholder="He grew up with you" />
      </label>
      <div className="row">
        <button type="submit">{form.id ? "Save changes" : "Save"}</button>
        <button type="button" className="ghost" onClick={() => setAdding(false)}>Cancel</button>
      </div>
    </form>
  );

  if (members.length === 0 && told.length === 0)
    return (
      <>
        {toolbar}
        {addForm}
        <Empty icon="people" title="Your family will appear here" />
      </>
    );

  if (view === "tree")
    return (
      <>
        {toolbar}
        {addForm}
        {panel}
        <FamilyTree me={user.displayName} people={treePeople} picked={picked} onPick={(p) => { setAdding(false); setPicked(p.key); }} />
      </>
    );

  return (
    <>
    {toolbar}
    {addForm}
    <div className="people-grid">
      {told.map((p) => (
        <article key={p.id} className="person-big told">
          <span className="pb-photo pb-initial">{p.name[0]}</span>
          <h2>{p.name}</h2>
          <p className="pb-about">{p.relation.replace(/^\w/, (c) => c.toUpperCase())}{p.about ? `. ${p.about}` : ""}</p>
          <p className="pb-src">You told Anchor</p>
          <div className="pb-acts">
            <button type="button" className="secondary" onClick={() => speak(`${p.name} is ${p.relation}.${p.about ? ` ${p.about}.` : ""}`, { id: `told-${p.id}` })}>
              <Icon name="speaker" size={28} /> {tr("hear")}
            </button>
            <button type="button" className="secondary" onClick={() => openEdit(p)}>Edit</button>
            <button type="button" className="ghost danger" onClick={() => removeTold(p.id, p.name)}>Remove</button>
          </div>
        </article>
      ))}
      {members.filter((m) => !told.some((p) => p.name.toLowerCase() === m.displayName.toLowerCase())).map((m) => {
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
    </>
  );
}
