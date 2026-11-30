// Languages for Rama's side of Anchor: English, Telugu, Hindi.
// The choice changes the screens, the voice Anchor listens for, and the voice it answers in.
// The family workspace stays in English.
// NOTE: Telugu and Hindi strings were written by the developer and should be checked by a native speaker.
import { useEffect, useState } from "react";

export type Lang = "en" | "te" | "hi";

export const LANGS: { id: Lang; label: string; speech: string; locale: string }[] = [
  { id: "en", label: "English", speech: "en-US", locale: "en-GB" },
  { id: "te", label: "తెలుగు", speech: "te-IN", locale: "te-IN" },
  { id: "hi", label: "हिन्दी", speech: "hi-IN", locale: "hi-IN" },
];

const KEY = "anchor-lang";
let current: Lang = (() => {
  try {
    const v = localStorage.getItem(KEY);
    return v === "te" || v === "hi" ? v : "en";
  } catch {
    return "en";
  }
})();
const listeners = new Set<(l: Lang) => void>();

export function getLang(): Lang {
  return current;
}
export function setLang(l: Lang) {
  current = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* storage blocked */
  }
  document.documentElement.lang = l;
  listeners.forEach((fn) => fn(l));
}
export function useLang(): Lang {
  const [l, set] = useState(current);
  useEffect(() => {
    listeners.add(set);
    return () => {
      listeners.delete(set);
    };
  }, []);
  return l;
}
export const speechLang = (l: Lang = current) => LANGS.find((x) => x.id === l)!.speech;
export const localeOf = (l: Lang = current) => LANGS.find((x) => x.id === l)!.locale;

type Dict = Record<string, string>;

const en: Dict = {
  goodMorning: "Good morning",
  goodAfternoon: "Good afternoon",
  goodEvening: "Good evening",
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
  night: "Night",
  next: "Next",
  visit: "Visit",
  nothingNext: "Nothing else today",
  noVisits: "No visits planned",
  talk: "Talk",
  tapTalk: "Tap and talk to me",
  myDay: "My day",
  people: "People",
  myPeople: "My people",
  things: "Things",
  myThings: "My things",
  help: "Help",
  helpMe: "Help me",
  home: "Home",
  diary: "My diary",
  settings: "Settings",
  askPlans: "My plans today",
  askVisitors: "Who is coming?",
  askGlasses: "Where are my glasses?",
  askDay: "What day is it?",
  askPlansQ: "What do I need to do today?",
  askVisitorsQ: "Who is coming to see me?",
  askGlassesQ: "Where are my glasses?",
  askDayQ: "What day is it today?",
  hello: "Hello {name}. Ask me anything.",
  listening: "I'm listening…",
  thinking: "Thinking…",
  gettingReady: "Getting ready…",
  tapToStop: "Tap to stop",
  orType: "…or type here",
  again: "Again",
  seeNote: "See note",
  open: "Open",
  done: "Done",
  later: "Later",
  yes: "Yes",
  no: "No",
  hear: "Hear",
  call: "Call",
  addNumber: "Add number",
  save: "Save",
  language: "Language",
  theme: "Colours",
  tellWhereThings: "Tell me where you put things",
  tellWhereHint: "Tap Talk and say: “My glasses are on the table.”",
  followUp: "I'm listening… you can ask something else, or say “stop”.",
  didntHear: "I didn't hear anything. Tap the microphone and speak.",
  voiceReady: "Getting voice ready on this computer (one time only)…",
  voiceNotReady: "Listening on this computer isn't ready in this Chrome yet.",
  onlineOffer: "You can still talk: Chrome can turn your voice into words online. Only the words are saved, and only here.",
  useOnline: "Use online voice typing",
  typeInstead: "Type instead",
  noVoiceInput: "Voice isn't available in this browser. You can type instead.",
  noVoice: "This computer has no {lang} voice, so answers are shown as text.",
  useOnlineVoice: "Use an online voice",
  familyWants: "{name} wants you to remember:",
  visiting: "Visiting {when}",
  today: "Today",
  tomorrow: "Tomorrow",
  readMyDay: "Read my day to me",
  planToday: "Plan for today",
  youAreSafe: "You are safe, {name}.",
  readAgain: "Read this to me again",
  allDone: "All done",
  canRest: "You can rest, or tell me about your day.",
  earlier: "Earlier",
  everyDay: "Every day",
  youTold: "You told Anchor",
  familyVisit: "Family visit",
  editItems: "Add or change items",
  addEveryDay: "Add to every day",
  timeLabel: "Time",
  whatLabel: "What",
  close: "Close",
  add: "Add",

};

const hi: Dict = {
  goodMorning: "सुप्रभात",
  goodAfternoon: "नमस्ते",
  goodEvening: "शुभ संध्या",
  morning: "सुबह",
  afternoon: "दोपहर",
  evening: "शाम",
  night: "रात",
  next: "अगला",
  visit: "मुलाक़ात",
  nothingNext: "आज और कुछ नहीं",
  noVisits: "कोई मुलाक़ात तय नहीं",
  talk: "बात करें",
  tapTalk: "दबाइए और मुझसे बात कीजिए",
  myDay: "मेरा दिन",
  people: "लोग",
  myPeople: "मेरे लोग",
  things: "चीज़ें",
  myThings: "मेरी चीज़ें",
  help: "मदद",
  helpMe: "मेरी मदद करो",
  home: "होम",
  diary: "मेरी डायरी",
  settings: "सेटिंग्स",
  askPlans: "आज क्या करना है",
  askVisitors: "कौन आ रहा है?",
  askGlasses: "मेरा चश्मा कहाँ है?",
  askDay: "आज कौन सा दिन है?",
  askPlansQ: "आज मुझे क्या करना है?",
  askVisitorsQ: "मुझसे मिलने कौन आ रहा है?",
  askGlassesQ: "मेरा चश्मा कहाँ है?",
  askDayQ: "आज कौन सा दिन है?",
  hello: "नमस्ते {name}। मुझसे कुछ भी पूछिए।",
  listening: "मैं सुन रहा हूँ…",
  thinking: "सोच रहा हूँ…",
  gettingReady: "तैयार हो रहा हूँ…",
  tapToStop: "रोकने के लिए दबाइए",
  orType: "…या यहाँ लिखिए",
  again: "फिर से",
  seeNote: "नोट देखें",
  open: "खोलें",
  done: "हो गया",
  later: "बाद में",
  yes: "हाँ",
  no: "नहीं",
  hear: "सुनें",
  call: "फ़ोन करें",
  addNumber: "नंबर जोड़ें",
  save: "सेव करें",
  language: "भाषा",
  theme: "रंग",
  tellWhereThings: "बताइए आपने चीज़ें कहाँ रखीं",
  tellWhereHint: "बात करें दबाइए और कहिए: “मेरा चश्मा मेज़ पर है।”",
  followUp: "मैं सुन रहा हूँ… कुछ और पूछिए, या “बस” कहिए।",
  didntHear: "मुझे कुछ सुनाई नहीं दिया। माइक दबाकर बोलिए।",
  voiceReady: "इस कंप्यूटर पर आवाज़ तैयार हो रही है (सिर्फ़ एक बार)…",
  voiceNotReady: "इस Chrome में अभी कंप्यूटर पर सुनने की सुविधा तैयार नहीं है।",
  onlineOffer: "आप फिर भी बोल सकते हैं: Chrome आपकी आवाज़ को ऑनलाइन शब्दों में बदल सकता है। सिर्फ़ शब्द सेव होते हैं, और सिर्फ़ यहीं।",
  useOnline: "ऑनलाइन वॉइस टाइपिंग चालू करें",
  typeInstead: "लिखकर बताइए",
  noVoiceInput: "इस ब्राउज़र में आवाज़ से बात नहीं हो सकती। आप लिखकर बता सकते हैं।",
  noVoice: "इस कंप्यूटर पर {lang} आवाज़ नहीं है, इसलिए जवाब लिखकर दिखाए जाएँगे।",
  useOnlineVoice: "ऑनलाइन आवाज़ इस्तेमाल करें",
  familyWants: "{name} चाहती हैं कि आप याद रखें:",
  visiting: "{when} आ रहे हैं",
  today: "आज",
  tomorrow: "कल",
  readMyDay: "मेरा दिन पढ़कर सुनाओ",
  planToday: "आज की योजना",
  youAreSafe: "{name}, आप सुरक्षित हैं।",
  readAgain: "फिर से पढ़कर सुनाओ",
  allDone: "सब हो गया",
  canRest: "आप आराम कर सकते हैं, या मुझे अपने दिन के बारे में बताइए।",
  earlier: "पहले",
  everyDay: "रोज़",
  youTold: "आपने बताया",
  familyVisit: "परिवार से मुलाक़ात",
  editItems: "जोड़ें या बदलें",
  addEveryDay: "रोज़ के लिए जोड़ें",
  timeLabel: "समय",
  whatLabel: "क्या",
  close: "बंद करें",
  add: "जोड़ें",

};

const te: Dict = {
  goodMorning: "శుభోదయం",
  goodAfternoon: "నమస్కారం",
  goodEvening: "శుభ సాయంత్రం",
  morning: "ఉదయం",
  afternoon: "మధ్యాహ్నం",
  evening: "సాయంత్రం",
  night: "రాత్రి",
  next: "తరువాత",
  visit: "రాక",
  nothingNext: "ఈ రోజు ఇంకేమీ లేదు",
  noVisits: "ఎవరూ రావడం లేదు",
  talk: "మాట్లాడండి",
  tapTalk: "నొక్కి నాతో మాట్లాడండి",
  myDay: "నా రోజు",
  people: "మనుషులు",
  myPeople: "నా వాళ్ళు",
  things: "వస్తువులు",
  myThings: "నా వస్తువులు",
  help: "సహాయం",
  helpMe: "నాకు సహాయం చేయి",
  home: "హోమ్",
  diary: "నా డైరీ",
  settings: "సెట్టింగ్స్",
  askPlans: "ఈ రోజు ఏం చేయాలి",
  askVisitors: "ఎవరు వస్తున్నారు?",
  askGlasses: "నా కళ్ళద్దాలు ఎక్కడ?",
  askDay: "ఈ రోజు ఏ రోజు?",
  askPlansQ: "ఈ రోజు నేను ఏం చేయాలి?",
  askVisitorsQ: "నన్ను చూడటానికి ఎవరు వస్తున్నారు?",
  askGlassesQ: "నా కళ్ళద్దాలు ఎక్కడ ఉన్నాయి?",
  askDayQ: "ఈ రోజు ఏ రోజు?",
  hello: "నమస్కారం {name}. నన్ను ఏదైనా అడగండి.",
  listening: "వింటున్నాను…",
  thinking: "ఆలోచిస్తున్నాను…",
  gettingReady: "సిద్ధమవుతోంది…",
  tapToStop: "ఆపడానికి నొక్కండి",
  orType: "…లేదా ఇక్కడ టైప్ చేయండి",
  again: "మళ్ళీ",
  seeNote: "నోట్ చూడండి",
  open: "తెరవండి",
  done: "అయిపోయింది",
  later: "తర్వాత",
  yes: "అవును",
  no: "వద్దు",
  hear: "వినండి",
  call: "ఫోన్ చేయండి",
  addNumber: "నంబర్ జోడించండి",
  save: "సేవ్ చేయండి",
  language: "భాష",
  theme: "రంగులు",
  tellWhereThings: "వస్తువులు ఎక్కడ పెట్టారో చెప్పండి",
  tellWhereHint: "మాట్లాడండి నొక్కి చెప్పండి: “నా కళ్ళద్దాలు టేబుల్ మీద ఉన్నాయి.”",
  followUp: "వింటున్నాను… ఇంకేమైనా అడగండి, లేదా “ఆపు” అనండి.",
  didntHear: "నాకు ఏమీ వినిపించలేదు. మైక్ నొక్కి మాట్లాడండి.",
  voiceReady: "ఈ కంప్యూటర్‌లో వాయిస్ సిద్ధమవుతోంది (ఒక్కసారి మాత్రమే)…",
  voiceNotReady: "ఈ Chromeలో కంప్యూటర్‌లోనే వినే సౌకర్యం ఇంకా సిద్ధంగా లేదు.",
  onlineOffer: "మీరు ఇంకా మాట్లాడవచ్చు: Chrome మీ మాటలను ఆన్‌లైన్‌లో అక్షరాలుగా మార్చగలదు. అక్షరాలు మాత్రమే, ఇక్కడ మాత్రమే సేవ్ అవుతాయి.",
  useOnline: "ఆన్‌లైన్ వాయిస్ టైపింగ్ వాడండి",
  typeInstead: "టైప్ చేయండి",
  noVoiceInput: "ఈ బ్రౌజర్‌లో మాట్లాడే సౌకర్యం లేదు. మీరు టైప్ చేయవచ్చు.",
  noVoice: "ఈ కంప్యూటర్‌లో {lang} వాయిస్ లేదు, కాబట్టి జవాబులు అక్షరాలుగా చూపిస్తాము.",
  useOnlineVoice: "ఆన్‌లైన్ వాయిస్ వాడండి",
  familyWants: "{name} మీరు గుర్తుంచుకోవాలని కోరుకుంటున్నారు:",
  visiting: "{when} వస్తున్నారు",
  today: "ఈ రోజు",
  tomorrow: "రేపు",
  readMyDay: "నా రోజు చదివి వినిపించు",
  planToday: "ఈ రోజు పనులు",
  youAreSafe: "{name}, మీరు సురక్షితంగా ఉన్నారు.",
  readAgain: "మళ్ళీ చదివి వినిపించు",
  allDone: "అన్నీ అయిపోయాయి",
  canRest: "మీరు విశ్రాంతి తీసుకోవచ్చు, లేదా మీ రోజు గురించి నాకు చెప్పండి.",
  earlier: "ఇంతకు ముందు",
  everyDay: "ప్రతి రోజు",
  youTold: "మీరు చెప్పారు",
  familyVisit: "కుటుంబ సందర్శన",
  editItems: "జోడించండి లేదా మార్చండి",
  addEveryDay: "ప్రతి రోజుకి జోడించండి",
  timeLabel: "సమయం",
  whatLabel: "ఏమిటి",
  close: "మూసివేయండి",
  add: "జోడించండి",

};

const DICTS: Record<Lang, Dict> = { en, te, hi };

export function t(key: keyof typeof en, vars: Record<string, string> = {}, l: Lang = current): string {
  const raw = DICTS[l][key] ?? en[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}

/** Re-renders the caller when the language changes, and returns a bound t(). */
export function useT() {
  const l = useLang();
  return (key: keyof typeof en, vars: Record<string, string> = {}) => t(key, vars, l);
}
