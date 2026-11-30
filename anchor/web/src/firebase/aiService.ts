import { getGenerativeModel, InferenceMode, Schema } from "firebase/ai";
import { ai } from "./init";

export type NanoReadiness = "ready" | "downloading" | "unavailable";
export type InferenceRoute = "ON_DEVICE" | "IN_CLOUD";

export async function getNanoReadiness(): Promise<NanoReadiness> {
  const LM = (globalThis as unknown as { LanguageModel?: { availability: () => Promise<string> } }).LanguageModel;
  if (!LM) return "unavailable";
  const status = await LM.availability();
  if (status === "available") return "ready";
  if (status === "downloading" || status === "downloadable") return "downloading";
  return "unavailable";
}

export async function preloadNanoFromUserGesture(onProgress?: (percent: number) => void): Promise<NanoReadiness> {
  const LM = (
    globalThis as unknown as {
      LanguageModel?: { create: (opts: unknown) => Promise<{ destroy: () => void }> };
    }
  ).LanguageModel;
  if (!LM) return "unavailable";
  const session = await LM.create({
    monitor(m: EventTarget) {
      m.addEventListener("downloadprogress", (e: Event) => {
        const loaded = (e as unknown as { loaded?: number }).loaded ?? 0;
        onProgress?.(Math.round(loaded * 100));
      });
    },
  });
  session.destroy();
  return "ready";
}

// 1. Private Diary Capture — ONLY_ON_DEVICE (never leaves the device)
const captureSchema = Schema.object({
  properties: {
    hasFactUpdate: Schema.boolean(),
    entityMention: Schema.string(),
    attribute: Schema.string(),
    value: Schema.string(),
    hasReminder: Schema.boolean(),
    reminderTitle: Schema.string(),
    datePhrase: Schema.string(),
    timePhrase: Schema.string(),
    needsAmPmClarification: Schema.boolean(),
  },
  optionalProperties: ["entityMention", "attribute", "value", "reminderTitle", "datePhrase", "timePhrase"],
});

const privateCaptureModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,
  onDeviceParams: { promptOptions: { responseConstraint: captureSchema } },
});

export async function interpretPrivateCapture(transcript: string) {
  const res = await privateCaptureModel.generateContent(
    `Extract any item/person fact update and any reminder from this diary note. If a time like "five" lacks AM/PM, set needsAmPmClarification=true.\nNote: "${transcript}"`
  );
  return {
    draft: JSON.parse(res.response.text()),
    inferenceSource: res.response.inferenceSource as InferenceRoute,
  };
}

// 2. Private Diary Recall — ONLY_ON_DEVICE (returns intent + candidate ID)
const recallSchema = Schema.object({
  properties: {
    intent: Schema.enumString({
      enum: ["CURRENT_LOCATION", "PERSON_INFO", "SCHEDULE", "PAST_ACTIVITY", "UNKNOWN", "AMBIGUOUS"],
    }),
    candidateEntityId: Schema.string(),
    entityMention: Schema.string(),
    timeReference: Schema.string(),
  },
  optionalProperties: ["candidateEntityId", "entityMention", "timeReference"],
});

const privateRecallModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,
  onDeviceParams: { promptOptions: { responseConstraint: recallSchema } },
});

export async function interpretPrivateRecall(
  question: string,
  candidates: Array<{ id: string; label: string; aliases: string[] }>
) {
  const bounded = candidates
    .slice(0, 20)
    .map((c) => `${c.id}: ${c.label} (${c.aliases.join(", ")})`)
    .join("\n");
  const res = await privateRecallModel.generateContent(
    `Match this question to one candidate ID if clearly matched, or return UNKNOWN/AMBIGUOUS.\nCandidates:\n${bounded}\nQuestion: "${question}"`
  );
  return {
    parsed: JSON.parse(res.response.text()),
    inferenceSource: res.response.inferenceSource as InferenceRoute,
  };
}

// 3. Approved Family Message Importer — PREFER_ON_DEVICE (Nano + Cloud Gemini fallback)
const familyDraftSchema = Schema.object({
  properties: {
    personName: Schema.string(),
    proposedVisitTitle: Schema.string(),
    dayOrDatePhrase: Schema.string(),
    timePhrase: Schema.string(),
    isTimeUnresolved: Schema.boolean(),
    clarificationQuestion: Schema.string(),
  },
  optionalProperties: ["timePhrase", "clarificationQuestion"],
});

const familyImporterModel = getGenerativeModel(ai, {
  mode: InferenceMode.PREFER_ON_DEVICE,
  inCloudParams: {
    // gemini-2.5-* is deprecated and rerouted from Dec 1 2026 (the judging window). Model comes from .env.
    model: import.meta.env.VITE_CLOUD_MODEL || "gemini-3.5-flash-lite",
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: familyDraftSchema,
    },
  },
  onDeviceParams: { promptOptions: { responseConstraint: familyDraftSchema } },
});

export async function draftFromFamilyMessage(messageText: string, todayIso: string) {
  const res = await familyImporterModel.generateContent(
    `Today is ${todayIso}. Draft one visit proposal from this fictional family message. Leave timePhrase empty and set isTimeUnresolved=true if exact time is not confirmed.\nMessage: "${messageText}"`
  );
  return {
    draft: JSON.parse(res.response.text()),
    inferenceSource: res.response.inferenceSource as InferenceRoute,
  };
}