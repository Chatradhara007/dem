// Private, device-only diary for the Chrome demo.
//
// OWNERSHIP: Role 2 owns the real engine (shared/engine/*) and store (web/src/storage/localDiaryDb.ts).
// This file is a working interim implementation with the same behaviour the spec requires, so the web
// demo is never blocked. When Role 2's store exists and exports `createLocalDiary(uid)` returning this
// `LocalDiary` interface, `openLocalDiary` uses theirs automatically.
//
// Privacy: nothing in here touches the network. One IndexedDB database per signed-in uid (account isolation).
import seed from "@shared/fixtures/seedData.json";
import type { DiaryEntry, Entity, InferenceSource, MemoryFact, RecallAnswer, RecallQuery } from "@contracts";
import { newId } from "./time";

export type WhenChoice = "now" | "today" | "yesterday" | "unknown";

export interface CaptureInput {
  text: string;
  inputMode: "typed" | "voice";
  entityId?: string; // existing entity
  newEntityName?: string; // create a new item
  /** Empty = a plain memory ("Anya visited today"): saved as an entry with no location fact. */
  location: string;
  when: WhenChoice;
  confirmAlias?: string; // user confirmed "spectacles" means this entity
  zone: string;
  /** Demo seeding only: pretend the note was written at this time. */
  at?: string;
}

export interface LocalDiary {
  listEntities(): Promise<Entity[]>;
  listEntries(): Promise<DiaryEntry[]>;
  listFacts(): Promise<MemoryFact[]>;
  saveCapture(input: CaptureInput): Promise<{ entry: DiaryEntry; fact?: MemoryFact }>;
  recall(question: string, parsed: RecallQuery | null, source?: InferenceSource): Promise<RecallAnswer>;
  /** Manual fallback used when the on-device model is unavailable. */
  search(text: string): Promise<DiaryEntry[]>;
  seedDemo(zone: string): Promise<void>;
  clearAll(): Promise<void>;
}

// ---------------- tiny IndexedDB wrapper ----------------
type StoreName = "entities" | "entries" | "facts";

function openDb(uid: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(`anchor-private-${uid}`, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of ["entities", "entries", "facts"]) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function all<T>(db: IDBDatabase, store: StoreName): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, "readonly").objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

function putMany(db: IDBDatabase, items: { store: StoreName; value: unknown }[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const stores = [...new Set(items.map((i) => i.store))];
    const tx = db.transaction(stores, "readwrite");
    for (const i of items) tx.objectStore(i.store).put(i.value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function clearStores(db: IDBDatabase): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["entities", "entries", "facts"], "readwrite");
    for (const s of ["entities", "entries", "facts"] as StoreName[]) tx.objectStore(s).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------------- pure helpers (mirror shared/engine behaviour) ----------------
export function namesOf(e: Entity): string[] {
  return [e.displayName, ...e.aliases].map((n) => n.toLowerCase());
}

function mentions(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Unicode-aware word edges so Telugu and Hindi names match too (\\b only knows ASCII).
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escaped}(?![\\p{L}\\p{M}\\p{N}])`, "iu").test(text);
}

/** Entities whose confirmed name or alias appears in the text. */
/** Everyday words people use for the same thing, plus singular/plural. Applied when matching only. */
const SYNONYMS: string[][] = [
  ["glasses", "specs", "spectacles", "eyeglasses", "reading glasses", "spects", "चश्मा", "चश्में", "ऐनक", "కళ్ళద్దాలు", "కళ్లద్దాలు", "అద్దాలు"],
  ["keys", "key", "house keys", "car keys", "चाबी", "चाबियाँ", "चाबियां", "తాళాలు", "తాళం చెవి", "తాళంచెవి", "తాళంచెవులు"],
  ["phone", "mobile", "cell phone", "cellphone", "smartphone", "फ़ोन", "फोन", "मोबाइल", "ఫోన్", "మొబైల్"],
  ["wallet", "purse", "बटुआ", "पर्स", "పర్సు"],
  ["remote", "tv remote", "remote control", "रिमोट", "రిమోట్"],
  ["medicine", "medicines", "tablets", "pills", "दवा", "दवाई", "गोली", "మందులు", "మాత్రలు"],
  ["television", "tv", "telly"],
];
function expandedNames(e: Entity): string[] {
  const out = new Set<string>();
  for (const n of namesOf(e)) {
    out.add(n);
    out.add(n.endsWith("s") ? n.slice(0, -1) : `${n}s`);
    for (const group of SYNONYMS) if (group.includes(n)) group.forEach((g) => out.add(g));
  }
  return [...out].filter((n) => n.length > 1);
}

export function matchEntities(text: string, entities: Entity[]): Entity[] {
  const direct = entities.filter((e) => namesOf(e).some((n) => mentions(text, n)));
  if (direct.length) return direct;
  return entities.filter((e) => expandedNames(e).some((n) => mentions(text, n)));
}

/** "My glasses are in the handbag." -> "in the handbag" */
export function guessLocation(text: string): string {
  const m = text.match(/\b(in|on|under|inside|behind|beside|next to|near|at)\b\s+(.+?)[.!?]*$/i);
  return m ? `${m[1].toLowerCase()} ${m[2].trim()}` : "";
}

/** "my glasses are on the television" -> "glasses" (used when the on-device model isn't ready). */
export function guessItem(text: string): string {
  const m = text.match(/\b(?:my|the|our)\s+([a-z][a-z ]{1,30}?)\s+(?:is|are|was|were)\s+(?:not\s+|no longer\s+)?(?:in|on|under|inside|behind|beside|next to|near|at)\b/i);
  if (m) return m[1].trim().toLowerCase();
  const put = text.match(/\b(?:put|left|kept|placed)\s+(?:my|the|our)\s+([a-z][a-z ]{1,30}?)\s+(?:in|on|under|inside|behind|beside|next to|near|at)\b/i);
  return put ? put[1].trim().toLowerCase() : "";
}

export function guessWhen(text: string): WhenChoice {
  if (/\byesterday\b/i.test(text)) return "yesterday";
  if (/\b(today|this morning|this afternoon|this evening|earlier)\b/i.test(text)) return "today";
  return "now";
}

function eventTimeFor(when: WhenChoice, recordedAt: Date): { eventTime?: string; precision: DiaryEntry["eventTimePrecision"] } {
  switch (when) {
    case "now":
      return { eventTime: recordedAt.toISOString(), precision: "exact" };
    case "today": {
      // Day-level: anchor at the start of today so a "just now" note the same day still wins.
      const d = new Date(recordedAt);
      d.setHours(0, 0, 0, 0);
      return { eventTime: d.toISOString(), precision: "day" };
    }
    case "yesterday": {
      const d = new Date(recordedAt);
      d.setDate(d.getDate() - 1);
      d.setHours(12, 0, 0, 0);
      return { eventTime: d.toISOString(), precision: "day" };
    }
    default:
      return { precision: "unknown" };
  }
}

/** Ordering key: known event time wins; unknown-date notes rank below every dated note. */
function factOrder(f: MemoryFact): number {
  return f.eventTime ? Date.parse(f.eventTime) : -Infinity;
}

function sentenceFor(entity: Entity, value: string): string {
  if (entity.kind === "person") return `${entity.displayName}: ${value}.`;
  const verb = /s$/i.test(entity.displayName) ? "are" : "is";
  return `Your ${entity.displayName} ${verb} ${value}.`;
}

// ---------------- implementation ----------------
export function createInterimLocalDiary(uid: string): LocalDiary {
  const dbp = openDb(uid);

  async function ensureEntities(db: IDBDatabase) {
    const existing = await all<Entity>(db, "entities");
    if (existing.length === 0) {
      await putMany(
        db,
        (seed.entities as Entity[]).map((e) => ({ store: "entities" as const, value: e })),
      );
    }
  }

  const api: LocalDiary = {
    async listEntities() {
      const db = await dbp;
      await ensureEntities(db);
      return all<Entity>(db, "entities");
    },
    async listEntries() {
      const db = await dbp;
      return (await all<DiaryEntry>(db, "entries")).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
    },
    async listFacts() {
      const db = await dbp;
      return all<MemoryFact>(db, "facts");
    },

    async saveCapture(input) {
      const db = await dbp;
      await ensureEntities(db);
      const entities = await all<Entity>(db, "entities");
      const recorded = input.at ? new Date(input.at) : new Date();
      const writes: { store: StoreName; value: unknown }[] = [];

      const { eventTime, precision } = eventTimeFor(input.when, recorded);
      const entry: DiaryEntry = {
        id: newId("entry"),
        ownerId: uid,
        originalText: input.text.trim(),
        authorId: uid,
        recordedAt: recorded.toISOString(),
        eventTime,
        eventTimePrecision: precision,
        zone: input.zone,
        inputMode: input.inputMode,
      };

      // Plain memory: no item and no place -> keep the words only.
      const location = input.location.trim();
      if (!location) {
        await putMany(db, [{ store: "entries", value: entry }]);
        return { entry };
      }

      let entity = entities.find((e) => e.id === input.entityId);
      if (!entity) {
        const name = (input.newEntityName ?? "").trim();
        if (!name) throw new Error("Choose what this note is about.");
        entity = { id: newId("item"), displayName: name, kind: "item", aliases: [] };
        writes.push({ store: "entities", value: entity });
      }
      const alias = input.confirmAlias?.trim().toLowerCase();
      if (alias && !namesOf(entity).includes(alias)) {
        entity = { ...entity, aliases: [...entity.aliases, alias] };
        writes.push({ store: "entities", value: entity });
      }

      const prior = (await all<MemoryFact>(db, "facts"))
        .filter((f) => f.entityId === entity!.id && f.attribute === "location")
        .sort((a, b) => factOrder(b) - factOrder(a))[0];
      const fact: MemoryFact = {
        id: newId("fact"),
        entityId: entity.id,
        attribute: "location",
        value: location,
        sourceEntryId: entry.id,
        eventTime,
        confirmedAt: recorded.toISOString(),
        supersedesId: prior && factOrder(prior) <= factOrder({ eventTime } as MemoryFact) ? prior.id : undefined,
        revision: 1,
      };
      writes.push({ store: "entries", value: entry }, { store: "facts", value: fact });
      await putMany(db, writes);
      return { entry, fact };
    },

    async recall(question, parsed, source) {
      const db = await dbp;
      await ensureEntities(db);
      const [entities, facts, entries] = await Promise.all([
        all<Entity>(db, "entities"),
        all<MemoryFact>(db, "facts"),
        all<DiaryEntry>(db, "entries"),
      ]);

      // 1. Resolve the entity: model's candidate only if it is a real id we passed; else confirmed names.
      let matches: Entity[] = [];
      const byModel = parsed?.candidateEntityId ? entities.find((e) => e.id === parsed.candidateEntityId) : undefined;
      if (byModel) matches = [byModel];
      else matches = matchEntities(question, entities);
      if (matches.length === 0 && parsed?.entityMention) matches = matchEntities(parsed.entityMention, entities);

      if (matches.length === 0) {
        return { status: "unknown", answerText: "I could not find that in this diary.", olderFacts: [], inferenceSource: source };
      }
      if (matches.length > 1) {
        return {
          status: "ambiguous",
          answerText: `Did you mean ${matches.map((m) => m.displayName).join(" or ")}?`,
          candidates: matches,
          olderFacts: [],
          inferenceSource: source,
        };
      }

      // 2. Newest confirmed fact by event time (backdated notes cannot override newer events).
      const entity = matches[0];
      const ordered = facts.filter((f) => f.entityId === entity.id).sort((a, b) => factOrder(b) - factOrder(a) || b.confirmedAt.localeCompare(a.confirmedAt));
      if (ordered.length === 0) {
        return { status: "unknown", answerText: `I have no notes about your ${entity.displayName} yet.`, olderFacts: [], inferenceSource: source };
      }
      const [latest, ...older] = ordered;
      const entry = entries.find((e) => e.id === latest.sourceEntryId);
      return {
        status: "found",
        answerText: sentenceFor(entity, latest.value),
        fact: latest,
        sourceQuote: entry ? { text: entry.originalText, authorLabel: "You wrote this", recordedAt: entry.recordedAt } : undefined,
        olderFacts: older,
        inferenceSource: source,
      };
    },

    async search(text) {
      const db = await dbp;
      const STOP = new Set(["the", "and", "did", "was", "were", "what", "when", "where", "who", "how", "why", "are", "is", "my", "about", "with", "have", "has", "had", "you", "your", "that", "this", "for", "from", "put", "last", "ago", "any"]);
      const words = text.toLowerCase().replace(/'s\b/g, "").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w));
      const entities = await all<Entity>(db, "entities");
      const aliasWords = matchEntities(text, entities).flatMap(namesOf);
      // "rakshits" / "rakshit's" should find notes about "rakshit".
      const stems = words.map((w) => w.replace(/'?s$/, "")).filter((w) => w.length > 2);
      const terms = [...new Set([...words, ...stems, ...aliasWords])];
      const entries = await all<DiaryEntry>(db, "entries");
      return entries
        .filter((e) => terms.some((t) => e.originalText.toLowerCase().includes(t)))
        .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
    },

    async seedDemo(zone) {
      const db = await dbp;
      await ensureEntities(db);
      const today = new Date();
      for (const d of seed.diary) {
        const recorded = new Date(today);
        recorded.setDate(recorded.getDate() + d.dayOffset);
        recorded.setHours(d.dayOffset === 0 ? Math.max(today.getHours() - (d.id === "entry-3" ? 0 : 1), 0) : 18, 0, 0, 0);
        const event = new Date(today);
        event.setDate(event.getDate() + d.eventDayOffset);
        event.setHours(d.eventDayOffset === 0 ? Math.max(today.getHours() - 1, 0) : 12, 0, 0, 0);
        const entry: DiaryEntry = {
          id: d.id,
          ownerId: uid,
          originalText: d.text,
          authorId: uid,
          recordedAt: recorded.toISOString(),
          eventTime: event.toISOString(),
          eventTimePrecision: d.eventDayOffset === 0 ? "exact" : "day",
          zone,
          inputMode: "typed",
        };
        const fact: MemoryFact = {
          id: `fact-${d.id}`,
          entityId: d.entityId,
          attribute: "location",
          value: d.location,
          sourceEntryId: d.id,
          eventTime: entry.eventTime,
          confirmedAt: entry.recordedAt,
          revision: 1,
        };
        await putMany(db, [
          { store: "entries", value: entry },
          { store: "facts", value: fact },
        ]);
      }
    },

    async clearAll() {
      const db = await dbp;
      await clearStores(db);
    },
  };
  return api;
}

// ---------------- pick Role 2's store when it exists ----------------
const role2 = import.meta.glob("../storage/localDiaryDb.ts");

export async function openLocalDiary(uid: string): Promise<{ diary: LocalDiary; implementation: "role2" | "interim" }> {
  const loader = role2["../storage/localDiaryDb.ts"];
  if (loader) {
    try {
      const mod = (await loader()) as { createLocalDiary?: (uid: string) => LocalDiary };
      if (typeof mod.createLocalDiary === "function") return { diary: mod.createLocalDiary(uid), implementation: "role2" };
    } catch (err) {
      console.warn("Role 2 local diary failed to load, using interim store", err);
    }
  }
  return { diary: createInterimLocalDiary(uid), implementation: "interim" };
}
