// Basic facts about Rama: birthday, address, phone, emergency contact, doctor, medicines…
// Kept on this device, shown in My People ("About you"), given to the AI, and added by voice
// only after Rama says yes.
export const ABOUT_FIELDS = [
  ["birthday", "Birthday"],
  ["address", "Home address"],
  ["phone", "Phone number"],
  ["emergency", "In an emergency, call"],
  ["doctor", "Doctor"],
  ["medicines", "Medicines"],
  ["allergies", "Allergies"],
  ["blood_group", "Blood group"],
  ["languages", "Languages"],
  ["other", "Also remember"],
] as const;
export type AboutField = (typeof ABOUT_FIELDS)[number][0];
export type About = Partial<Record<AboutField, string>>;

const key = (uid: string) => `anchor-about-${uid}`;
const EVENT = "anchor-about";

export const isAboutField = (f: unknown): f is AboutField => ABOUT_FIELDS.some(([k]) => k === f);
export const aboutLabel = (f: AboutField) => ABOUT_FIELDS.find(([k]) => k === f)![1];

export function loadAbout(uid: string): About {
  try {
    const v = JSON.parse(localStorage.getItem(key(uid)) ?? "{}");
    return v && typeof v === "object" ? (Object.fromEntries(Object.entries(v).filter(([k, x]) => isAboutField(k) && typeof x === "string")) as About) : {};
  } catch {
    return {};
  }
}

export function setAbout(uid: string, field: AboutField, value: string) {
  const a = loadAbout(uid);
  const v = value.trim().slice(0, 300);
  if (v) a[field] = v;
  else delete a[field];
  try { localStorage.setItem(key(uid), JSON.stringify(a)); } catch { /* storage blocked */ }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function saveAboutAll(uid: string, a: About) {
  try { localStorage.setItem(key(uid), JSON.stringify(a)); } catch { /* storage blocked */ }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function onAboutChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

export const DEMO_ABOUT: About = {
  birthday: "12 March 1948",
  address: "Flat 4B, Lakeview Apartments, Road No. 2, Banjara Hills, Hyderabad",
  phone: "+91 98480 12345",
  emergency: "Ravi (your son), +91 98490 67890",
  doctor: "Dr. Mehta, City Clinic, +91 40 2345 6789",
  medicines: "BP tablet at 9 AM; sugar tablet after lunch and after dinner",
  allergies: "Penicillin",
  blood_group: "B+",
  languages: "Telugu, Hindi, English",
};

/** Does a sentence talk about Rama's own basic facts? (cheap check before asking the AI) */
export function mentionsAbout(raw: string): boolean {
  return /\b(birthday|born|address|live at|live in|phone|number|emergency|doctor|medicine|tablet|pill|allerg|blood group|my age|years old)\b|जन्मदिन|पता|फ़ोन|फोन|डॉक्टर|दवा|పుట్టినరోజు|చిరునామా|ఫోన్|డాక్టర్|మందు/i.test(raw);
}
