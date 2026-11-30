export type RecallIntent =
  | "CURRENT_LOCATION"
  | "PERSON_INFO"
  | "SCHEDULE"
  | "PAST_ACTIVITY"
  | "UNKNOWN"
  | "AMBIGUOUS";

export interface PrivateCaptureOutput {
  hasFactUpdate: boolean;
  entityMention?: string;
  attribute?: string;
  value?: string;
  isBackdatedReference: boolean;
  relativeDatePhrase?: string;
  hasReminder: boolean;
  reminderTitle?: string;
  datePhrase?: string;
  timePhrase?: string;
  needsAmPmClarification: boolean;
}

export interface PrivateRecallOutput {
  intent: RecallIntent;
  candidateEntityId?: string;
  entityMention?: string;
  timeReference?: string;
}

export interface FamilyDraftOutput {
  personName: string;
  proposedVisitTitle: string;
  dayOrDatePhrase: string;
  timePhrase?: string;
  isTimeUnresolved: boolean;
  clarificationQuestion?: string;
}

export const AI_PROMPTS = {
  privateCapture: (transcript: string) =>
    `Extract any item/person fact update and any reminder from this private diary note. ` +
    `If the note refers to a past day (e.g. "yesterday"), set isBackdatedReference=true and capture relativeDatePhrase. ` +
    `If a time like "five" lacks AM or PM, set needsAmPmClarification=true.\n` +
    `Note: "${transcript}"`,

  privateRecall: (question: string, candidateLines: string) =>
    `Classify this memory question and match it to one candidate ID if clearly matched. ` +
    `Return UNKNOWN if no candidate matches or AMBIGUOUS if multiple people/items could match.\n` +
    `Candidates:\n${candidateLines}\n` +
    `Question: "${question}"`,

  familyImporter: (messageText: string, todayIso: string) =>
    `Today is ${todayIso}. Draft one visit proposal from this fictional family message. ` +
    `Do NOT guess an exact clock time if the message is vague (e.g. "after lunch"); ` +
    `leave timePhrase empty, set isTimeUnresolved=true, and provide a short clarificationQuestion.\n` +
    `Message: "${messageText}"`,
} as const;