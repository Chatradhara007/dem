// People Rama tells Anchor about ("Rakshit is my aunt's son"). Kept on this device, added only
// after Rama says yes, and shown in My People. Every screen listening for "anchor-people" updates.
export interface Person {
  id: string;
  name: string;
  relation: string; // "your aunt's son", "your neighbour"
  about?: string; // "comes on Sundays"
  addedAt: string;
}

const key = (uid: string) => `anchor-people-${uid}`;
const EVENT = "anchor-people";

export function loadPeople(uid: string): Person[] {
  try {
    const v = JSON.parse(localStorage.getItem(key(uid)) ?? "[]");
    return Array.isArray(v) ? v.filter((p) => p && typeof p.name === "string") : [];
  } catch {
    return [];
  }
}

function save(uid: string, list: Person[]) {
  try { localStorage.setItem(key(uid), JSON.stringify(list)); } catch { /* storage full or private mode */ }
  window.dispatchEvent(new CustomEvent(EVENT));
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function findPerson(uid: string, name: string): Person | undefined {
  return loadPeople(uid).find((p) => same(p.name, name));
}

/** Add, or update the person with the same name. */
export function upsertPerson(uid: string, p: { name: string; relation: string; about?: string }): Person {
  const list = loadPeople(uid);
  const name = p.name.trim().replace(/^\w/, (c) => c.toUpperCase()).slice(0, 40);
  const relation = p.relation.trim().slice(0, 80);
  const about = p.about?.trim().slice(0, 160) || undefined;
  const old = list.find((x) => same(x.name, name));
  const person: Person = old ? { ...old, relation, about: about ?? old.about } : { id: `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name, relation, about, addedAt: new Date().toISOString() };
  save(uid, old ? list.map((x) => (x.id === old.id ? person : x)) : [...list, person]);
  return person;
}

/** Change a person's name, relation or note. A rename also fixes links like "Ravi's son". */
export function updatePerson(uid: string, id: string, patch: { name?: string; relation?: string; about?: string }): Person | undefined {
  const list = loadPeople(uid);
  const old = list.find((p) => p.id === id);
  if (!old) return undefined;
  const name = patch.name?.trim() ? patch.name.trim().replace(/^\w/, (c) => c.toUpperCase()).slice(0, 40) : old.name;
  const next: Person = {
    ...old,
    name,
    relation: patch.relation?.trim() ? patch.relation.trim().slice(0, 80) : old.relation,
    about: patch.about === undefined ? old.about : patch.about.trim().slice(0, 160) || undefined,
  };
  const esc = old.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const renamed = !same(old.name, name);
  save(uid, list.map((p) => {
    if (p.id === id) return next;
    if (renamed) return { ...p, relation: p.relation.replace(new RegExp(`^(your\\s+)?${esc}(['’]s\\b)`, "i"), `$1${name}$2`) };
    return p;
  }));
  return next;
}

export function removePerson(uid: string, id: string) {
  save(uid, loadPeople(uid).filter((p) => p.id !== id));
}

/** Re-render when the people list changes anywhere in the app. */
export function onPeopleChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

/** "yes" / "no" in English, Hindi and Telugu, for confirmations. */
export function yesNo(text: string): "yes" | "no" | null {
  const t = text.trim().toLowerCase().replace(/[.!?।,]/g, " ");
  if (/^(yes|yeah|yep|yup|sure|ok|okay|correct|right|that's right|please do|do it|go ahead|haan|han|ha|ji|ji haan|हाँ|हां|जी|जी हाँ|ठीक है|सही|avunu|అవును|సరే|ఔను)(?=\s|$)/.test(t)) return "yes";
  if (/^(no|nope|nah|don't|do not|cancel|wrong|not right|nahi|nahin|नहीं|ना|గాదు|కాదు|వద్దు|వద్ధు)(?=\s|$)/.test(t)) return "no";
  return null;
}

// ---------------- Family tree ----------------
// Where a person sits relative to Rama: +2 grandparents … 0 Rama's own generation … −2 grandchildren.
// "circle" = friends, neighbours, doctor, carers: shown beside the family.
const GEN: [RegExp, number][] = [
  [/great[- ]?grand(son|daughter|child)|परपोत|ముని ?మనవ/, -3],
  [/grand(son|daughter|child|kid)|पोत[ाी]|नात[िी]न?|नाती|మనవ(డు|రాలు)/, -2],
  [/\b(son|daughter|child|kid|nephew|niece)(-in-law)?\b|बेट[ाी]|बहू|दामाद|भतीज|भांज|కొడుకు|కూతురు|కోడలు|అల్లుడు/, -1],
  [/grand(mother|father|ma|pa|parent)|दाद[ाी]|नान[ाी]|అమ్మమ్మ|నాయనమ్మ|తాత/, 2],
  [/\b(mother|father|mom|mum|dad|parent|aunt|aunty|auntie|uncle)(-in-law)?\b|माँ|मां|पिता|चाच[ाी]|मामा|मामी|मौसी|बुआ|फूफा|సమ్మ|అమ్మ|నాన్న|అత్త|మామ|బాబాయి|పిన్ని/, 1],
  [/\b(wife|husband|spouse|partner|brother|sister|sibling|cousin)(-in-law)?\b|पत्नी|पति|भाई|बहन|భార్య|భర్త|అన్న|తమ్ముడు|అక్క|చెల్లి/, 0],
];
const CIRCLE = /\b(friend|neighbou?r|doctor|nurse|carer|caregiver|helper|maid|cook|driver|teacher|colleague|physio)\b|दोस्त|पड़ोसी|डॉक्टर|స్నేహితు|పొరుగు|డాక్టర్/;
const DELTA: [RegExp, number][] = [
  [/\b(son|daughter|child|kid)\b|बेट[ाी]|కొడుకు|కూతురు/, -1],
  [/\b(mother|father|mom|dad|parent)\b|माँ|पिता|అమ్మ|నాన్న/, 1],
];

export interface Place { gen: number; circle: boolean; via?: string }

/** "your aunt's son" -> one generation below the aunt, connected through the aunt. */
export function placeOf(relation: string): Place {
  const r = relation.toLowerCase().replace(/^(your|my|आपके?|आपकी|మీ)\s+/, "").trim();
  if (CIRCLE.test(r)) return { gen: 0, circle: true };
  const m = r.match(/^(.+?)['’]s\s+(.+)$/); // "aunt's son", "ravi's wife"
  if (m) {
    const base = genOf(m[1]);
    const d = DELTA.find(([rx]) => rx.test(m[2]))?.[1] ?? 0;
    return { gen: (base ?? 0) + d, circle: false, via: m[1].trim() };
  }
  return { gen: genOf(r) ?? 0, circle: false };
}
function genOf(r: string): number | undefined {
  return GEN.find(([rx]) => rx.test(r))?.[1];
}
/** Short word for a relation ("your aunt's son" -> "aunt's son"). */
export const relationCore = (relation: string) => relation.replace(/^(your|my)\s+/i, "").trim();

/** A small, realistic family for demos. */
export const DEMO_FAMILY: { name: string; relation: string; about?: string }[] = [
  { name: "Sita", relation: "your wife", about: "You have been married for 52 years" },
  { name: "Lakshmi", relation: "your sister", about: "She lives in Chennai and calls on Sundays" },
  { name: "Kamala", relation: "your aunt", about: "She is 94 and lives in Vizag" },
  { name: "Rakshit", relation: "your aunt's son", about: "Your cousin, he grew up with you" },
  { name: "Ravi", relation: "your son", about: "He is an engineer in Bengaluru" },
  { name: "Priya", relation: "Ravi's wife", about: "She is a teacher" },
  { name: "Meera", relation: "your daughter", about: "She lives nearby and visits on Wednesdays" },
  { name: "Kiran", relation: "Ravi's son", about: "He is 12 and loves cricket" },
  { name: "Mrs. Rao", relation: "your neighbour", about: "She lives next door and has a spare key" },
  { name: "Dr. Mehta", relation: "your doctor", about: "Check-ups every month at City Clinic" },
];

export function seedDemoFamily(uid: string) {
  for (const p of DEMO_FAMILY) if (!findPerson(uid, p.name)) upsertPerson(uid, p);
}

// ---------------- Spotting "X is my aunt's son" ----------------
const NOT_NAMES = /^(it|this|that|he|she|they|there|here|everything|nothing|today|tomorrow|what|who|where|my|the|a|an|i|you|glasses|keys|phone|wallet)$/i;
/** English only: a sentence that clearly says who a person is. Used if the AI forgot to offer adding them. */
export function spotPerson(raw: string): { name: string; relation: string } | null {
  const t = raw.trim().replace(/[.!]+$/, "").replace(/^(also|and|so|ok|okay)\s+/i, "");
  // "add another family member ravi's son whose name is veera"
  const w = t.match(/^(?:please\s+)?(?:add|put|save)\s+(?:another\s+|a\s+new\s+|a\s+|my\s+)?(?:family member|person|relative|member)?\s*(?:,\s*)?(?:my\s+)?([a-z][\w.]*?)'?s\s+([a-z-]+(?:-in-law)?)\s*,?\s+(?:whose|whos|who's)\s+name\s+is\s+([a-z][\w.]*)$/i);
  if (w && !NOT_NAMES.test(w[3])) {
    const base = w[1].toLowerCase();
    const relation = ["aunt", "uncle", "brother", "sister", "son", "daughter", "cousin"].includes(base) ? `your ${base}'s ${w[2]}` : `${w[1].replace(/^\w/, (c) => c.toUpperCase())}'s ${w[2]}`;
    return { name: w[3].replace(/^\w/, (c) => c.toUpperCase()), relation };
  }
  const m =
    t.match(/^(?:please\s+|can you\s+)?(?:add|put|save)\s+(?:another\s+|a\s+new\s+|a\s+|my\s+)?(?:family member|person|relative|member)?\s*(?:called|named)?\s*([A-Z]?[a-z][\w.]*)\s*(?:,|who is|who's|as|-|is)?\s*(?:my|your)\s+([a-z' -]{3,40})$/i) ||
    t.match(/^([A-Z]?[a-z][\w.]*) is my ([a-z' -]{3,40})$/i);
  if (!m || NOT_NAMES.test(m[1])) return null;
  const relation = m[2].trim().replace(/\s+(to|in)\s+.*$/, "");
  const p = placeOf(relation);
  if (!p.circle && genOf(relation.replace(/^.*['’]s\s+/, "")) === undefined) return null;
  return { name: m[1].replace(/^\w/, (c) => c.toUpperCase()), relation: `your ${relation.replace(/\baunts\b/, "aunt's").replace(/\buncles\b/, "uncle's")}` };
}

/** Does the sentence talk about a family member or someone close? (cheap check before asking the AI) */
export function mentionsRelation(raw: string): boolean {
  const t = raw.toLowerCase();
  return /family member|relative|\bfamily\b|परिवार|కుటుంబ/.test(t) || GEN.some(([rx]) => rx.test(t)) || CIRCLE.test(t);
}
