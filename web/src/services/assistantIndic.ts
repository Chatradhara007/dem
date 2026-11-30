// Telugu and Hindi conversation for Anchor. Same behaviour as the English brain (assistant.ts):
// short sentences, names not pronouns, say when something was told, never guess.
// Understanding is rule-based (Gemini Nano in Chrome doesn't support these languages yet),
// and runs entirely on this device. Phrases should be reviewed by a native speaker.
import type { Lang } from "../i18n";
import type { AssistantCtx, Reply } from "./assistant";
import { nowMinutes, toMinutes, upcomingVisits, type DayItem } from "./dayPlan";
import { todayInZone } from "./time";
import { semanticOverride } from "./semantic";

type L = Exclude<Lang, "en">;

// ---------------- words ----------------
const NUM: Record<L, Record<string, number>> = {
  hi: { एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, ग्यारह: 11, बारह: 12 },
  te: { ఒకటి: 1, ఒంటి: 1, రెండు: 2, మూడు: 3, నాలుగు: 4, ఐదు: 5, ఆరు: 6, ఏడు: 7, ఎనిమిది: 8, తొమ్మిది: 9, పది: 10, పదకొండు: 11, పన్నెండు: 12 },
};
const HOUR_WORD: Record<L, string> = { hi: "बजे", te: "గంటలకు|గంటలు|గంటకు|గంట" };
const PART: Record<L, { am: RegExp; pm: RegExp; noonish: RegExp }> = {
  hi: { am: /सुबह|सवेरे/, pm: /शाम|रात/, noonish: /दोपहर/ },
  te: { am: /ఉదయం|పొద్దున్న|పొద్దున/, pm: /సాయంత్రం|రాత్రి/, noonish: /మధ్యాహ్నం/ },
};
const WEEKDAYS: Record<L, string[]> = {
  hi: ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"],
  te: ["ఆదివారం", "సోమవారం", "మంగళవారం", "బుధవారం", "గురువారం", "శుక్రవారం", "శనివారం"],
};
const TOMORROW: Record<L, RegExp> = { hi: /कल|परसों/, te: /రేపు|ఎల్లుండి/ };
const DAY_AFTER: Record<L, RegExp> = { hi: /परसों/, te: /ఎల్లుండి/ };

const RX: Record<L, Record<string, RegExp>> = {
  hi: {
    stop: /^(बस|रुको|बंद करो|ठीक है बस|अलविदा|बस करो)/,
    repeat: /(फिर से (बोलो|बताओ|कहो)|दोबारा|क्या कहा|सुनाई नहीं)/,
    thanks: /(धन्यवाद|शुक्रिया)/,
    greeting: /^(नमस्ते|नमस्कार|हेलो|राम राम|प्रणाम)\s*[।.!]?$/,
    time: /(कितने बजे|क्या समय|समय क्या|टाइम क्या|कितना बजा)/,
    date: /(कौन ?सा दिन|क्या तारीख|तारीख क्या|कौन ?सा महीना|कौन ?सा साल|सुबह है या शाम|दिन है या रात)/,
    help: /(मदद|डर लग|घबरा|मैं कहाँ हूँ|मैं कहां हूं|मैं कौन हूँ|समझ नहीं आ रहा|उलझन|परेशान हूँ)/,
    self: /(मेरा नाम क्या|मेरा नाम बताओ)/,
    call: /(फ़ोन करो|फोन करो|फ़ोन लगाओ|फोन लगाओ|कॉल करो|से बात करनी है|से बात कराओ)/,
    feeling: /(अकेला|अकेली|उदास|भूख|थक गया|थक गई|थकान|प्यास|ठंड लग|गर्मी लग|दर्द|तबीयत)/,
    cancel: /(रद्द|कैंसल)/,
    checkDone: /(क्या मैंने|मैंने .* (ली|लिया|खाया|की|किया) क्या|क्या मैं .* चुका|क्या मैं .* चुकी)/,
    done: /(खा लिया|खा ली|ले ली|ले लिया|कर ली|कर लिया|खा चुका|खा चुकी|ले चुका|ले चुकी|हो गया|हो गई)/,
    eventWords: /(डॉक्टर|डाक्टर|अपॉइंटमेंट|अपोइंटमेंट|मिलने|जाना है|आएगा|आएगी|आएंगे|आने वाला|आने वाली|बैंक|मंदिर|दवा|दवाई|याद दिला|मीटिंग)/,
    todo: /(याद दिला|करना है|लाना है|खरीदना है)/,
    visitors: /(कौन आ रहा|कौन आने वाला|मिलने कौन|कब आएगा|कब आएगी|कब आएंगे|आ रहा है क्या|आ रही है क्या|कोई आ रहा)/,
    happened: /(मैंने (आज|कल) क्या (किया|बताया|कहा)|क्या हुआ|मैंने क्या बताया)/,
    plans: /(क्या करना है|आज क्या है|अगला क्या|आज का प्लान|आज की योजना|क्या करना चाहिए|अब क्या|आज क्या करना)/,
    who: /^(.+?)\s+कौन (है|हैं)/,
    where: /(कहाँ|कहां|कहा है|किधर|कहीं|मिल नहीं रह|दिख नहीं रह|खो गया|खो गई|खो गए|ढूंढ|ढूँढ)/,
    question: /(\?|क्या|कब|कौन|कैसे|क्यों|कहाँ|कहां|किधर|कितने|कितना)/,
    negation: /(नहीं|ना)\b/,
    possessive: /^(मेरा|मेरी|मेरे|हमारा|हमारी|हमारे|मैंने)\s+/,
    postposition: /(पर|में|के नीचे|के ऊपर|के पास|के अंदर|के पीछे|के बगल में)$/,
    verbs: /\s*(है|हैं|रखा है|रखी है|रखे हैं|रखा|रखी|रखे|पड़ा है|पड़ी है|पड़े हैं|नहीं है|नहीं हैं)\s*[।.!]?\s*$/,
    fillers: /(मुझे|याद रखना|याद रखो|याद रखिए|कि|है|हैं|मेरा|मेरी|मेरे|आज|कल|परसों|बजे|सुबह|शाम|दोपहर|रात|को|से)/g,
  },
  te: {
    stop: /^(ఆపు|చాలు|ఆపండి|సరే చాలు|వెళ్ళొస్తా)/,
    repeat: /(మళ్ళీ చెప్పు|మళ్లీ చెప్పు|మళ్ళీ చెప్పండి|ఏమన్నావు|వినిపించలేదు)/,
    thanks: /(ధన్యవాదాలు|థాంక్స్|థ్యాంక్స్)/,
    greeting: /^(నమస్కారం|నమస్తే|హలో)\s*[.!]?$/,
    time: /(టైం ఎంత|టైమ్ ఎంత|సమయం ఎంత|ఎన్ని గంటలు|ఎన్ని గంటలైంది)/,
    date: /(ఏ రోజు|ఈ రోజు ఏమిటి|తేదీ ఎంత|తేదీ|ఏ నెల|ఏ సంవత్సరం|ఉదయమా|రాత్రా)/,
    help: /(సహాయం|భయం|భయంగా|నేను ఎక్కడ ఉన్నాను|నేను ఎవరు|అర్థం కావడం లేదు|గందరగోళం|కంగారు)/,
    self: /(నా పేరు ఏమిటి|నా పేరేంటి|నా పేరు ఏంటి)/,
    call: /(ఫోన్ చేయి|ఫోన్ చెయ్యి|ఫోన్ చేయండి|కాల్ చేయి|తో మాట్లాడాలి)/,
    feeling: /(ఒంటరిగా|బాధగా|ఆకలి|అలసట|అలసిపోయాను|దాహం|చలి|వేడిగా|నొప్పి|ఒంట్లో బాగాలేదు)/,
    cancel: /(రద్దు|క్యాన్సిల్)/,
    checkDone: /(వేసుకున్నానా|తిన్నానా|చేశానా|తీసుకున్నానా|చేసానా)/,
    done: /(తిన్నాను|వేసుకున్నాను|తీసుకున్నాను|చేశాను|చేసాను|అయిపోయింది|ముగించాను)/,
    eventWords: /(డాక్టర్|అపాయింట్‌మెంట్|అపాయింట్మెంట్|వెళ్ళాలి|వెళ్లాలి|వస్తారు|వస్తుంది|వస్తాడు|బ్యాంక్|గుడి|మందులు|గుర్తు చేయి|మీటింగ్)/,
    todo: /(గుర్తు చేయి|చేయాలి|కొనాలి|తేవాలి)/,
    visitors: /(ఎవరు వస్తున్నారు|ఎప్పుడు వస్తారు|ఎప్పుడు వస్తుంది|ఎప్పుడు వస్తాడు|వస్తున్నారా|ఎవరైనా వస్తున్నారా|ఎవరు వస్తారు)/,
    happened: /(నేను (ఈ రోజు|నిన్న) ఏం (చేశాను|చెప్పాను)|ఏం జరిగింది|నేను ఏం చెప్పాను)/,
    plans: /(ఏం చేయాలి|ఈ రోజు ఏముంది|తరువాత ఏమిటి|తర్వాత ఏంటి|ఇప్పుడు ఏం చేయాలి|ఈ రోజు పనులు)/,
    who: /^(.+?)\s+ఎవరు/,
    where: /(ఎక్కడ|కనిపించడం లేదు|కనిపించట్లేదు|కనబడటం లేదు|పోయింది|పోయాయి|వెతుకుతున్నాను)/,
    question: /(\?|ఏ |ఎవరు|ఎప్పుడు|ఎలా|ఎందుకు|ఏం|ఏమిటి|ఎక్కడ|ఎంత|ఉందా|ఉన్నాయా|ఏంటి)/,
    negation: /(లేవు|లేదు)/,
    possessive: /^(నా|మా|నేను)\s+/,
    postposition: /(లో|మీద|కింద|పైన|దగ్గర|వెనుక|పక్కన|లోపల)$/,
    verbs: /\s*(ఉన్నాయి|ఉంది|ఉన్నది|పెట్టాను|పెట్టా|ఉంచాను|లేవు|లేదు)\s*[.!]?\s*$/,
    fillers: /(నాకు|గుర్తుంచుకో|గుర్తుంచుకోండి|ఈ రోజు|ఇవాళ|రేపు|ఎల్లుండి|గంటలకు|గంటకు|ఉదయం|సాయంత్రం|మధ్యాహ్నం|రాత్రి|ఉంది|ఉన్నాయి)/g,
  },
};

const ITEM_WORDS: Record<L, RegExp> = {
  hi: /(चश्म|ऐनक|चाबी|चाबियाँ|चाबियां|फ़ोन|फोन|मोबाइल|बटुआ|पर्स|रिमोट|दवा|दवाई|बैग|थैला)/,
  te: /(కళ్ళద్దాలు|కళ్లద్దాలు|అద్దాలు|తాళాలు|తాళం|ఫోన్|మొబైల్|పర్సు|రిమోట్|మందులు|బ్యాగ్|సంచి)/,
};

const ICON_WORDS: Record<L, Record<string, string[]>> = {
  hi: {
    breakfast: ["नाश्ता"],
    lunch: ["दोपहर का खाना", "खाना"],
    dinner: ["रात का खाना", "खाना"],
    walk: ["सैर", "टहल"],
    book: ["पढ़"],
    pill: ["दवा", "दवाई", "गोली", "गोलियाँ"],
  },
  te: {
    breakfast: ["అల్పాహారం", "టిఫిన్"],
    lunch: ["మధ్యాహ్న భోజనం", "భోజనం", "అన్నం"],
    dinner: ["రాత్రి భోజనం", "భోజనం"],
    walk: ["నడక", "వాకింగ్"],
    book: ["చదవ"],
    pill: ["మందు", "మందులు", "మాత్ర", "మాత్రలు", "టాబ్లెట్"],
  },
};

/** Default routine titles, said in the person's language. */
const ROUTINE_NAMES: Record<string, Record<L, string>> = {
  "r-breakfast": { hi: "नाश्ता", te: "అల్పాహారం" },
  "r-read": { hi: "पढ़ना", te: "చదవడం" },
  "r-lunch": { hi: "दोपहर का खाना", te: "మధ్యాహ్న భోజనం" },
  "r-walk": { hi: "थोड़ी सैर", te: "కాసేపు నడక" },
  "r-dinner": { hi: "रात का खाना", te: "రాత్రి భోజనం" },
};
export function itemName(i: DayItem, l: Lang): string {
  if (l === "en") return i.title;
  if (ROUTINE_NAMES[i.id]) return ROUTINE_NAMES[i.id][l];
  if (i.kind === "checkin") return l === "hi" ? "बातचीत" : "పలకరింపు";
  return i.title;
}

// ---------------- time & day ----------------
const LOCALE: Record<L, string> = { hi: "hi-IN", te: "te-IN" };
function part(h: number, l: L): string {
  if (l === "hi") return h < 5 ? "रात" : h < 12 ? "सुबह" : h < 16 ? "दोपहर" : h < 20 ? "शाम" : "रात";
  return h < 5 ? "రాత్రి" : h < 12 ? "ఉదయం" : h < 16 ? "మధ్యాహ్నం" : h < 20 ? "సాయంత్రం" : "రాత్రి";
}
export function sayTime(hhmm: string, l: L): string {
  const [H, M] = hhmm.split(":").map(Number);
  const h12 = H % 12 === 0 ? 12 : H % 12;
  const mm = M ? `:${String(M).padStart(2, "0")}` : "";
  return l === "hi" ? `${part(H, l)} ${h12}${mm} बजे` : `${part(H, l)} ${h12}${mm} గంటలకు`;
}
function nowHHMM(zone: string, now: Date): string {
  const m = nowMinutes(zone, now);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
function dayWord(iso: string, zone: string, now: Date, l: L): string {
  const today = todayInZone(zone, now);
  const tomorrow = todayInZone(zone, new Date(now.getTime() + 86400000));
  if (iso === today) return l === "hi" ? "आज" : "ఈ రోజు";
  if (iso === tomorrow) return l === "hi" ? "कल" : "రేపు";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(LOCALE[l], { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

export function parseClockIndic(raw: string, l: L): { time: string; guessed: boolean } | null {
  let t = raw;
  for (const [w, n] of Object.entries(NUM[l])) t = t.replace(new RegExp(`(^|\\s)${w}(?=\\s)`, "g"), `$1${n}`);
  const m = t.match(new RegExp(`(साढ़े\\s*)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*(${HOUR_WORD[l]})`));
  if (!m) return null;
  let h = Number(m[2]);
  let min = m[3] ? Number(m[3]) : m[1] ? 30 : 0;
  if (h > 23 || min > 59) return null;
  let guessed = false;
  if (h <= 12) {
    const p = PART[l];
    if (p.am.test(t)) h = h % 12;
    else if (p.noonish.test(t)) h = h === 12 ? 12 : h + 12;
    else if (p.pm.test(t)) h = (h % 12) + 12;
    else {
      h = h === 12 ? 12 : h <= 7 ? h + 12 : h;
      guessed = true;
    }
  }
  return { time: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`, guessed };
}

export function parseDayIndic(raw: string, zone: string, now: Date, l: L): string {
  const plus = (d: number) => todayInZone(zone, new Date(now.getTime() + d * 86400000));
  if (DAY_AFTER[l].test(raw)) return plus(2);
  if (TOMORROW[l].test(raw)) return plus(1);
  const wd = WEEKDAYS[l].findIndex((d) => raw.includes(d));
  if (wd >= 0) {
    const todayIdx = new Date(now.toLocaleString("en-US", { timeZone: zone })).getDay();
    return plus((wd - todayIdx + 7) % 7);
  }
  return plus(0);
}

/** "मेरा चश्मा मेज़ पर है" -> { item: "चश्मा", place: "मेज़ पर", negated } */
export function parseItemStatement(raw: string, l: L): { item: string; place: string; negated: boolean } | null {
  const r = RX[l];
  const negated = r.negation.test(raw);
  let t = raw.trim().replace(/[?।.!]+$/, "").replace(/^(याद रखो|याद रखना|याद रखिए|गुर्तुंचुको|గుర్తుంచుకో|గుర్తుంచుకోండి)[,\s]*(कि\s+)?/, "");
  t = t.replace(r.verbs, "").trim();
  t = t.replace(r.possessive, "").trim();
  const words = t.split(/\s+/);
  if (words.length < 2) return null;
  const place = words.slice(1).join(" ");
  const lastWord = words[words.length - 1];
  // A place needs a postposition: "मेज़ पर", "बैग में", "టేబుల్ మీద", "బ్యాగులో".
  if (!r.postposition.test(place) && !r.postposition.test(lastWord)) return null;
  return { item: words[0], place, negated };
}

/** "मेरा चश्मा कहाँ है" -> "चश्मा" */
function itemInQuestion(raw: string, l: L): string {
  const r = RX[l];
  const t = raw.replace(r.possessive, "").replace(/[?।.!]/g, "").trim();
  const idx = l === "hi" ? t.search(/कहाँ|कहां|कहा है|किधर|कहीं|मिल नहीं|दिख नहीं|खो गय|खो गए|ढूं|ढूँ/) : t.search(/ఎక్కడ|కనిపించ|కనబడ|పోయి|వెతుకు/);
  return (idx > 0 ? t.slice(0, idx) : t).trim();
}

function itemFor(text: string, items: DayItem[], l: L): DayItem | undefined {
  return items.find((i) => (ICON_WORDS[l][i.icon] ?? []).some((w) => text.includes(w)) || text.includes(itemName(i, l)));
}

// ---------------- phrases ----------------
const P = {
  hi: {
    stop: (n: string) => `ठीक है, ${n}। जब भी ज़रूरत हो, मैं यहीं हूँ।`,
    thanks: (n: string) => `आपका स्वागत है, ${n}।`,
    greeting: (n: string, p: string) => `${p === "सुबह" ? "सुप्रभात" : "नमस्ते"}, ${n}। बताइए, मैं कैसे मदद करूँ?`,
    nothingYet: "मैंने अभी कुछ नहीं कहा। आप मुझसे कुछ भी पूछ सकते हैं।",
    time: (time: string) => `अभी ${time} हैं।`,
    date: (d: string) => `आज ${d} है।`,
    safe: (n: string) => `${n}, आप सुरक्षित हैं।`,
    next: (what: string, time: string) => `अगला: ${what}, ${time}।`,
    after: (list: string) => `उसके बाद: ${list}।`,
    nothingToday: "आज और कुछ तय नहीं है। आप आराम कर सकते हैं।",
    callOffer: (who: string) => `क्या आप ${who} को फ़ोन करना चाहेंगे? बस कहिए: ${who} को फ़ोन करो।`,
    calling: (who: string) => `ठीक है। ${who} को फ़ोन कर रहा हूँ।`,
    noOneToCall: "अभी फ़ोन करने के लिए कोई नहीं है। आपका परिवार खुद को Anchor में जोड़ सकता है।",
    wellDone: (n: string, what: string) => `बहुत बढ़िया, ${n}। ${what} हो गया।`,
    allDoneToday: "आज के लिए सब हो गया।",
    noted: "ठीक है, मैंने आपकी डायरी में लिख लिया।",
    remembered: (item: string, place: string) => `ठीक है, मैं याद रखूँगा। ${item} ${place} है।`,
    rememberedNot: (item: string, place: string) => `ठीक है। ${item} ${place} नहीं है। जब मिले, मुझे बता दीजिए कहाँ है।`,
    itemAnswer: (item: string, place: string) => `${item} ${place} है।`,
    itemNot: (item: string, place: string) => `${item} ${place} नहीं है। जब मिले, मुझे बता दीजिए।`,
    toldWhen: (day: string, time: string) => `आपने मुझे ${day} ${time} बताया था।`,
    youTold: (q: string) => `आपने मुझे बताया था: “${q}”`,
    dontKnowItem: "मुझे अभी नहीं पता। जब मिल जाए, बस बता दीजिए कहाँ है, मैं याद रखूँगा।",
    dontKnow: "मुझे इसके बारे में पक्का नहीं पता। आप अपने दिन, परिवार, या चीज़ें कहाँ रखीं, इनके बारे में पूछ सकते हैं।",
    event: (n: string, title: string, when: string) => `ठीक है, ${n}। ${title} — ${when}। मैं याद दिला दूँगा।`,
    eventPast: "यह समय आज निकल चुका है। अगर कोई और दिन था, तो फिर से बताइए।",
    eventGuess: "अगर समय कुछ और था, तो फिर से बताइए।",
    inMyDay: "यह 'मेरा दिन' में है।",
    visit: (title: string, when: string, ok: boolean) => `${title}, ${when}।${ok ? "" : " यह अभी पक्का नहीं है।"}`,
    noVisits: "अभी कोई मुलाक़ात तय नहीं है।",
    notThatDay: (when: string) => `${when} नहीं।`,
    isDone: (what: string) => `हाँ। आज ${what} हो चुका है।`,
    notYet: (what: string, time: string) => `अभी नहीं। ${what} ${time} है।`,
    notTicked: (what: string, time: string) => `${what} अभी नहीं हुआ है। यह ${time} था।`,
    todo: (what: string) => `ठीक है, मैं याद रखूँगा: ${what}।`,
    todoTime: "अगर आप समय बताएँगे, तो मैं याद भी दिला दूँगा।",
    cancelled: (what: string, when: string) => `ठीक है। मैंने ${what} (${when}) हटा दिया।`,
    cantFind: "यह मुझे आपकी योजना में नहीं मिला।",
    hungry: (meal?: string) => (meal ? `${meal} है।` : "थोड़ा हल्का नाश्ता और एक गिलास पानी ले लीजिए।"),
    thirsty: "एक गिलास पानी पी लीजिए।",
    tired: (n: string) => `आराम करना ठीक है, ${n}। किसी आरामदायक जगह बैठ जाइए।`,
    lonely: (n: string) => `मैं आपके साथ हूँ, ${n}।`,
    unwell: (n: string) => `मुझे दुख है कि आपकी तबीयत ठीक नहीं है, ${n}।`,
    serious: "अगर तकलीफ़ ज़्यादा है, तो तुरंत मदद बुलाइए।",
    feel: (n: string) => `बताने के लिए धन्यवाद, ${n}। मैं आपके साथ हूँ।`,
    name: (n: string) => `आपका नाम ${n} है।`,
    whoUnknown: (who: string) => `मैं अभी ${who} को नहीं जानता। आपका परिवार उन्हें मेमोरी बुक में जोड़ सकता है।`,
    told: (k: number, which: string) => `${which} आपने मुझे ${k} बात${k === 1 ? "" : "ें"} बताईं।`,
    toldNothing: (which: string) => `${which} आपने मुझे कुछ नहीं बताया। आप अभी बता सकते हैं।`,
    usual: (list: string) => `आपका रोज़ का दिन वैसा ही रहेगा: ${list}।`,
    nothingSpecial: (when: string) => `${when} कुछ ख़ास तय नहीं है।`,
  },
  te: {
    stop: (n: string) => `సరే, ${n}. మీకు అవసరమైనప్పుడు నేను ఇక్కడే ఉంటాను.`,
    thanks: (n: string) => `పర్వాలేదు, ${n}.`,
    greeting: (n: string, p: string) => `${p === "ఉదయం" ? "శుభోదయం" : "నమస్కారం"}, ${n}. చెప్పండి, ఎలా సహాయం చేయను?`,
    nothingYet: "నేను ఇంకా ఏమీ చెప్పలేదు. నన్ను ఏదైనా అడగవచ్చు.",
    time: (time: string) => `ఇప్పుడు ${time}.`.replace("గంటలకు", "అయింది"),
    date: (d: string) => `ఈ రోజు ${d}.`,
    safe: (n: string) => `${n}, మీరు సురక్షితంగా ఉన్నారు.`,
    next: (what: string, time: string) => `తరువాత: ${what}, ${time}.`,
    after: (list: string) => `ఆ తరువాత: ${list}.`,
    nothingToday: "ఈ రోజు ఇంకేమీ లేదు. మీరు విశ్రాంతి తీసుకోవచ్చు.",
    callOffer: (who: string) => `${who}కి ఫోన్ చేయమంటారా? అలా అయితే చెప్పండి: ${who}కి ఫోన్ చేయి.`,
    calling: (who: string) => `సరే. ${who}కి ఫోన్ చేస్తున్నాను.`,
    noOneToCall: "ఫోన్ చేయడానికి ఇంకా ఎవరూ లేరు. మీ కుటుంబం Anchorలో చేరవచ్చు.",
    wellDone: (n: string, what: string) => `చాలా బాగుంది, ${n}. ${what} అయిపోయింది.`,
    allDoneToday: "ఈ రోజుకి అన్నీ అయిపోయాయి.",
    noted: "సరే, మీ డైరీలో రాసుకున్నాను.",
    remembered: (item: string, place: string) => `సరే, గుర్తుంచుకుంటాను. ${item} ${place} ఉన్నాయి.`,
    rememberedNot: (item: string, place: string) => `సరే. ${item} ${place} లేవు. దొరికినప్పుడు ఎక్కడ ఉన్నాయో చెప్పండి.`,
    itemAnswer: (item: string, place: string) => `${item} ${place} ఉన్నాయి.`,
    itemNot: (item: string, place: string) => `${item} ${place} లేవు. దొరికినప్పుడు చెప్పండి.`,
    toldWhen: (day: string, time: string) => `మీరు ${day} ${time} చెప్పారు.`,
    youTold: (q: string) => `మీరు నాకు చెప్పింది: “${q}”`,
    dontKnowItem: "నాకు ఇంకా తెలియదు. దొరికినప్పుడు ఎక్కడ ఉందో చెప్పండి, నేను గుర్తుంచుకుంటాను.",
    dontKnow: "దాని గురించి నాకు సరిగ్గా తెలియదు. మీ పనులు, మీ కుటుంబం, లేదా వస్తువులు ఎక్కడ పెట్టారో అడగవచ్చు.",
    event: (n: string, title: string, when: string) => `సరే, ${n}. ${title} — ${when}. నేను గుర్తు చేస్తాను.`,
    eventPast: "ఈ రోజు ఆ సమయం దాటిపోయింది. వేరే రోజు అయితే మళ్ళీ చెప్పండి.",
    eventGuess: "సమయం వేరే అయితే మళ్ళీ చెప్పండి.",
    inMyDay: "ఇది 'నా రోజు'లో ఉంది.",
    visit: (title: string, when: string, ok: boolean) => `${title}, ${when}.${ok ? "" : " ఇది ఇంకా ఖరారు కాలేదు."}`,
    noVisits: "ఇప్పుడు ఎవరూ రావడానికి ప్లాన్ లేదు.",
    notThatDay: (when: string) => `${when} కాదు.`,
    isDone: (what: string) => `అవును. ఈ రోజు ${what} అయిపోయింది.`,
    notYet: (what: string, time: string) => `ఇంకా లేదు. ${what} ${time}.`,
    notTicked: (what: string, time: string) => `${what} ఇంకా అవ్వలేదు. అది ${time} ఉంది.`,
    todo: (what: string) => `సరే, గుర్తుంచుకుంటాను: ${what}.`,
    todoTime: "సమయం చెబితే గుర్తు కూడా చేస్తాను.",
    cancelled: (what: string, when: string) => `సరే. ${what} (${when}) తీసేశాను.`,
    cantFind: "అది మీ పనుల్లో కనిపించలేదు.",
    hungry: (meal?: string) => (meal ? `${meal} ఉంది.` : "కొంచెం తేలికపాటి టిఫిన్, ఒక గ్లాసు నీళ్ళు తీసుకోండి."),
    thirsty: "ఒక గ్లాసు నీళ్ళు తాగండి.",
    tired: (n: string) => `విశ్రాంతి తీసుకోవడం మంచిదే, ${n}. సౌకర్యంగా కూర్చోండి.`,
    lonely: (n: string) => `నేను మీతోనే ఉన్నాను, ${n}.`,
    unwell: (n: string) => `మీకు ఒంట్లో బాగాలేదని బాధగా ఉంది, ${n}.`,
    serious: "తీవ్రంగా ఉంటే, వెంటనే సహాయం కోసం పిలవండి.",
    feel: (n: string) => `చెప్పినందుకు ధన్యవాదాలు, ${n}. నేను మీతోనే ఉన్నాను.`,
    name: (n: string) => `మీ పేరు ${n}.`,
    whoUnknown: (who: string) => `నాకు ఇంకా ${who} తెలియదు. మీ కుటుంబం వారిని మెమరీ బుక్‌లో చేర్చవచ్చు.`,
    told: (k: number, which: string) => `${which} మీరు నాకు ${k} విషయాలు చెప్పారు.`,
    toldNothing: (which: string) => `${which} మీరు నాకు ఏమీ చెప్పలేదు. ఇప్పుడు చెప్పవచ్చు.`,
    usual: (list: string) => `మీ రోజువారీ పనులు అలాగే ఉంటాయి: ${list}.`,
    nothingSpecial: (when: string) => `${when} ప్రత్యేకంగా ఏమీ లేదు.`,
  },
};

export type IndicIntent =
  | "stop"
  | "routineAdd"
  | "itemTime"
  | "repeat"
  | "thanks"
  | "greeting"
  | "time"
  | "date"
  | "help"
  | "self"
  | "call"
  | "feeling"
  | "cancel"
  | "checkDone"
  | "done"
  | "event"
  | "todo"
  | "visitors"
  | "happened"
  | "dayFor"
  | "plans"
  | "who"
  | "where"
  | "question"
  | "remember";

export function detectIntentIndic(raw: string, l: L): IndicIntent {
  const r = RX[l];
  const t = raw.trim();
  const q = r.question.test(t);
  if (r.stop.test(t)) return "stop";
  if (r.repeat.test(t)) return "repeat";
  if (r.thanks.test(t) && t.length < 25) return "thanks";
  if (r.greeting.test(t)) return "greeting";
  if (r.time.test(t)) return "time";
  if (r.date.test(t)) return "date";
  if (r.help.test(t)) return "help";
  if (r.self.test(t)) return "self";
  if (r.call.test(t)) return "call";
  if (r.feeling.test(t) && !parseItemStatement(t, l)) return "feeling";
  if (r.cancel.test(t)) return "cancel";
  if (r.checkDone.test(t)) return "checkDone";
  if (!q && r.done.test(t)) return "done";
  if (!q && parseClockIndic(t, l) && r.eventWords.test(t)) return "event";
  if (r.visitors.test(t)) return "visitors";
  if (r.happened.test(t)) return "happened";
  if (q && (TOMORROW[l].test(t) || WEEKDAYS[l].some((d) => t.includes(d)))) return "dayFor";
  if (r.plans.test(t)) return "plans";
  if (q && r.who.test(t) && !r.where.test(t)) return "who";
  if (r.where.test(t)) return "where";
  if (!q && parseItemStatement(t, l)) return "remember";
  // Mentions a familiar thing (glasses, keys…) but says no place: they're asking for it.
  if (!parseItemStatement(t, l) && ITEM_WORDS[l].test(t)) return "where";
  if (!q && r.todo.test(t)) return "todo";
  if (q) return "question";
  return "remember";
}

// ---------------- the brain ----------------
export async function respondIndic(raw: string, ctx: AssistantCtx, l: L): Promise<Reply> {
  const now = ctx.now ?? new Date();
  const p = P[l];
  const u = ctx.understood ?? null;
  // A short answer with a time completes a plan waiting for its time ("किस समय?" -> "शाम 4 बजे").
  if (ctx.pending && !u?.intent?.match(/^(stop|cancel)$/)) {
    const c = u?.time ? { time: u.time, guessed: false } : parseClockIndic(raw, l);
    if (c && raw.trim().split(/\s+/).length <= 6) {
      const pend = ctx.pending;
      ctx.setPending?.(null);
      const entryId = await ctx.saveNote(`${pend.title} ${pend.date} ${c.time}`);
      ctx.addEvent({ date: pend.date, time: c.time, title: pend.title, sourceEntryId: entryId });
      return { intent: "event", text: P[l].event(ctx.name, pend.title, `${dayWord(pend.date, ctx.zone, now, l)} ${sayTime(c.time, l)}`), entryId, action: { type: "open", screen: "day" } };
    }
    ctx.setPending?.(null);
  }
  const ruled = detectIntentIndic(raw, l);
  const intent = (u?.intent ?? semanticOverride(raw, l, ruled as never) ?? ruled) as ReturnType<typeof detectIntentIndic>;
  const { zone, name } = ctx;
  const mins = nowMinutes(zone, now);
  const plan = ctx.items.filter((i) => i.kind !== "checkin");
  const ahead = plan.filter((i) => ctx.states[i.id]?.status !== "done" && toMinutes(i.time) >= mins - 30);
  const visits = upcomingVisits(ctx.proposals, ctx.uid, zone, now);
  const familyNames = [...new Set([...ctx.members.filter((m) => m.uid !== ctx.uid).map((m) => m.displayName), ...ctx.family.map((f) => f.authorName)])];
  const say = (i: DayItem) => itemName(i, l);
  const told = (iso: string) => {
    const key = todayInZone(zone, new Date(iso));
    const hm = new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: zone });
    return p.toldWhen(dayWord(key, zone, now, l), sayTime(hm, l));
  };
  const visitLine = (v: (typeof visits)[number]) => p.visit(v.title, `${dayWord(v.startDate, zone, now, l)} ${sayTime(v.scheduledTime, l)}`, v.status === "accepted");
  const base = { intent: intent as Reply["intent"] };

  switch (intent) {
    case "stop":
      return { ...base, text: p.stop(name), action: { type: "stop" } };
    case "repeat":
      return { ...base, text: ctx.lastReply ?? p.nothingYet };
    case "thanks":
      return { ...base, text: p.thanks(name) };
    case "greeting":
      return { ...base, text: p.greeting(name, part(Math.floor(mins / 60), l)) };
    case "time":
      return { ...base, text: p.time(sayTime(nowHHMM(zone, now), l)) };
    case "date":
      return { ...base, text: p.date(now.toLocaleDateString(LOCALE[l], { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: zone })) };
    case "help": {
      const lines = [p.safe(name), p.date(now.toLocaleDateString(LOCALE[l], { weekday: "long", day: "numeric", month: "long", timeZone: zone }))];
      const person = ctx.family.find((f) => f.category === "person");
      if (person) lines.push(person.value);
      if (ahead[0]) lines.push(p.next(say(ahead[0]), sayTime(ahead[0].time, l)));
      if (familyNames[0]) lines.push(p.callOffer(familyNames[0]));
      return { ...base, text: lines.join(" ") };
    }
    case "self":
      return { ...base, text: p.name(name) };
    case "call": {
      const who = familyNames.find((n) => `${u?.person ?? ""} ${raw}`.toLowerCase().includes(n.toLowerCase())) ?? familyNames[0];
      if (!who) return { ...base, text: p.noOneToCall };
      const m = ctx.members.find((x) => x.displayName === who);
      return { ...base, text: p.calling(who), action: { type: "call", name: who, uid: m?.uid } };
    }
    case "feeling": {
      const who = familyNames[0];
      const meal = plan.find((i) => ["breakfast", "lunch", "dinner"].includes(i.icon) && ctx.states[i.id]?.status !== "done" && toMinutes(i.time) >= mins - 60);
      if (/भूख|ఆకలి/.test(raw)) return { ...base, text: p.hungry(meal ? `${say(meal)} ${sayTime(meal.time, l)}` : undefined) };
      if (/प्यास|దాహం/.test(raw)) return { ...base, text: p.thirsty };
      if (/थक|అలస/.test(raw)) return { ...base, text: p.tired(name), note: ahead[0] ? p.next(say(ahead[0]), sayTime(ahead[0].time, l)) : undefined };
      if (/अकेल|उदास|ఒంటరి|బాధ/.test(raw)) return { ...base, text: `${p.lonely(name)}${who ? ` ${p.callOffer(who)}` : ""}`, note: visits[0] ? visitLine(visits[0]) : undefined };
      if (/दर्द|तबीयत|నొప్పి|బాగాలేదు/.test(raw)) return { ...base, text: `${p.unwell(name)}${who ? ` ${p.callOffer(who)}` : ""}`, note: p.serious };
      return { ...base, text: p.feel(name) };
    }
    case "cancel": {
      const ev = ctx.events.find((e) => raw.includes(e.title) || e.title.split(/\s+/).some((w) => w.length > 2 && raw.includes(w))) ?? [...ctx.events].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
      if (!ev) return { ...base, text: p.cantFind };
      ctx.removeEvent(ev.id);
      return { ...base, text: p.cancelled(ev.title, `${dayWord(ev.date, zone, now, l)} ${sayTime(ev.time, l)}`), action: { type: "open", screen: "day" } };
    }
    case "checkDone": {
      const hit = itemFor(raw, plan, l);
      if (!hit) return { ...base, text: p.dontKnow };
      if (ctx.states[hit.id]?.status === "done") return { ...base, text: p.isDone(say(hit)) };
      if (toMinutes(hit.time) > mins) return { ...base, text: p.notYet(say(hit), sayTime(hit.time, l)) };
      return { ...base, text: p.notTicked(say(hit), sayTime(hit.time, l)) };
    }
    case "done": {
      const hit = itemFor(raw, plan, l);
      if (hit) {
        ctx.markDone(hit.id);
        const next = ahead.find((i) => i.id !== hit.id);
        return { ...base, text: p.wellDone(name, say(hit)), note: next ? p.next(say(next), sayTime(next.time, l)) : p.allDoneToday };
      }
      const entryId = await ctx.saveNote(raw);
      return { ...base, text: p.noted, entryId };
    }
    case "event": {
      const clock = u?.time ? { time: u.time, guessed: false } : parseClockIndic(raw, l);
      const date = u?.date ?? parseDayIndic(raw, zone, now, l);
      let title = u?.title ?? raw.replace(RX[l].fillers, " ").replace(/\d{1,2}([:.]\d{2})?/g, " ").replace(/[?।.!,]/g, " ").replace(/\s+/g, " ").trim();
      if (!title || title.length > 50) title = l === "hi" ? "अपॉइंटमेंट" : "అపాయింట్‌మెంట్";
      if (!clock) {
        ctx.setPending?.({ title, date });
        return { ...base, text: l === "hi" ? `ठीक है। ${title}, ${dayWord(date, zone, now, l)}। किस समय?` : `సరే. ${title}, ${dayWord(date, zone, now, l)}. ఏ సమయానికి?` };
      }
      const entryId = await ctx.saveNote(raw);
      ctx.addEvent({ date, time: clock.time, title, sourceEntryId: entryId });
      const past = date === todayInZone(zone, now) && toMinutes(clock.time) < mins;
      return {
        ...base,
        text: p.event(name, title, `${dayWord(date, zone, now, l)} ${sayTime(clock.time, l)}`),
        note: past ? p.eventPast : clock.guessed ? p.eventGuess : p.inMyDay,
        entryId,
        action: { type: "open", screen: "day" },
      };
    }
    case "todo": {
      const entryId = await ctx.saveNote(raw);
      return { ...base, text: p.todo(raw.replace(/[?।.!]+$/, "")), note: p.todoTime, entryId };
    }
    case "visitors": {
      const person = familyNames.find((n) => raw.toLowerCase().includes(n.toLowerCase()));
      const list = person ? visits.filter((v) => v.title.toLowerCase().includes(person.toLowerCase())) : visits;
      if (!list.length) return { ...base, text: p.noVisits, note: familyNames[0] ? p.callOffer(familyNames[0]) : undefined };
      const askedToday = /आज|ఈ రోజు|ఇవాళ/.test(raw);
      if (askedToday && !list.some((v) => v.startDate === todayInZone(zone, now)))
        return { ...base, text: `${p.notThatDay(dayWord(todayInZone(zone, now), zone, now, l))} ${visitLine(list[0])}`, action: { type: "open", screen: "day" } };
      return { ...base, text: list.slice(0, 2).map(visitLine).join(" "), action: { type: "open", screen: "day" } };
    }
    case "happened": {
      const yesterday = /कल|నిన్న/.test(raw);
      const day = todayInZone(zone, new Date(now.getTime() - (yesterday ? 86400000 : 0)));
      const which = dayWord(day, zone, now, l) === "कल" || yesterday ? (l === "hi" ? "कल" : "నిన్న") : l === "hi" ? "आज" : "ఈ రోజు";
      const list = ctx.entries.filter((e) => todayInZone(zone, new Date(e.recordedAt)) === day).slice(0, 3);
      if (!list.length) return { ...base, text: p.toldNothing(which) };
      return { ...base, text: `${p.told(list.length, which)} ${list.map((e) => `“${e.originalText}”`).join(" ")}`, action: { type: "open", screen: "diary" } };
    }
    case "dayFor": {
      const target = parseDayIndic(raw, zone, now, l);
      const when = dayWord(target, zone, now, l);
      const evs = ctx.events.filter((e) => e.date === target).sort((a, b) => a.time.localeCompare(b.time));
      const v = visits.filter((x) => x.startDate === target);
      const parts = [...evs.map((e) => `${e.title}, ${sayTime(e.time, l)}।`.replace("।", l === "te" ? "." : "।")), ...v.map(visitLine)];
      if (!parts.length) parts.push(p.nothingSpecial(when));
      const routine = plan.filter((i) => i.kind === "routine").slice(0, 3);
      if (routine.length) parts.push(p.usual(routine.map((i) => `${say(i)} ${sayTime(i.time, l)}`).join(", ")));
      return { ...base, text: parts.join(" ") };
    }
    case "plans": {
      const asked = parseClockIndic(raw, l);
      if (asked) {
        const at = plan.filter((i) => Math.abs(toMinutes(i.time) - toMinutes(asked.time)) <= 30);
        return at.length ? { ...base, text: p.next(say(at[0]), sayTime(at[0].time, l)) } : { ...base, text: p.nothingToday };
      }
      if (!ahead.length) return { ...base, text: p.nothingToday, note: visits[0] ? visitLine(visits[0]) : undefined };
      const [first, ...rest] = ahead;
      const lines = [p.next(say(first), sayTime(first.time, l))];
      if (rest.length) lines.push(p.after(rest.slice(0, 3).map((i) => `${say(i)} ${sayTime(i.time, l)}`).join(", ")));
      return { ...base, text: lines.join(" "), action: { type: "open", screen: "day" } };
    }
    case "who": {
      const who = (raw.match(RX[l].who)?.[1] ?? "").replace(RX[l].possessive, "").trim();
      const mem = ctx.family.find((f) => who && f.value.toLowerCase().includes(who.toLowerCase())) ?? (familyNames.some((n) => n === who) ? ctx.family[0] : undefined);
      if (mem) return { ...base, text: mem.value, action: { type: "open", screen: "people" } };
      const note = ctx.entries.find((e) => who && e.originalText.includes(who));
      if (note) return { ...base, text: p.youTold(note.originalText), note: told(note.recordedAt), entryId: note.id };
      return { ...base, text: p.whoUnknown(who || "…") };
    }
    case "routineAdd": {
      const c = u?.time ? { time: u.time, guessed: false } : parseClockIndic(raw, l);
      const title = u?.title;
      if (!c || !title || !ctx.addRoutine) {
        const entryId = await ctx.saveNote(raw);
        return { ...base, intent: "remember", text: p.noted, entryId };
      }
      ctx.addRoutine(c.time, title);
      return { ...base, text: l === "hi" ? `ठीक है, ${name}। ${title}, हर दिन ${sayTime(c.time, l)}।` : `సరే, ${name}. ${title}, ప్రతి రోజు ${sayTime(c.time, l)}.`, action: { type: "open", screen: "day" } };
    }
    case "itemTime": {
      const hit = (u?.title && itemFor(u.title, plan, l)) || itemFor(raw, plan, l) || (u?.title ? plan.find((i) => i.title.toLowerCase().includes(u.title!.toLowerCase())) : undefined);
      if (hit) return { ...base, text: l === "hi" ? `${say(hit)}: ${sayTime(hit.time, l)}।` : `${say(hit)}: ${sayTime(hit.time, l)}.` };
      return { ...base, text: l === "hi" ? "उसका समय अभी मेरे पास नहीं है। आप बता दीजिए, जैसे: मैं रोज़ रात 10 बजे सोता हूँ।" : "దానికి సమయం ఇంకా నా దగ్గర లేదు. చెప్పండి, ఉదాహరణకు: నేను రోజూ రాత్రి 10 గంటలకు పడుకుంటాను." };
    }
    case "where": {
      const item = u?.item ?? itemInQuestion(raw, l);
      const a = await ctx.recallItem(item || raw);
      if (a.status === "found" && a.fact) {
        const ent = ctx.entities.find((e) => e.id === a.fact!.entityId);
        const nm = item || ent?.displayName || "";
        const neg = /^not\s+/i.test(a.fact.value);
        const place = a.fact.value.replace(/^not\s+/i, "");
        return {
          ...base,
          text: neg ? p.itemNot(nm, place) : p.itemAnswer(nm, place),
          note: a.sourceQuote ? told(a.sourceQuote.recordedAt) : undefined,
          entryId: a.fact.sourceEntryId,
        };
      }
      const found = await ctx.search(item || raw);
      if (found.length) return { ...base, text: p.youTold(found[0].originalText), note: told(found[0].recordedAt), entryId: found[0].id };
      return { ...base, text: p.dontKnowItem };
    }
    case "question": {
      const r = await ctx.reason?.(raw).catch(() => null);
      if (r) return { ...base, text: r.text, entryId: r.entryId, via: r.source };
      const found = await ctx.search(raw);
      if (found.length) return { ...base, text: p.youTold(found[0].originalText), note: told(found[0].recordedAt), entryId: found[0].id };
      return { ...base, text: p.dontKnow };
    }
    case "remember":
    default: {
      const s = u?.item && u.place ? { item: u.item, place: u.place.replace(/^not\s+/i, ""), negated: !!u.negated } : parseItemStatement(raw, l);
      if (!s && raw.trim().split(/\s+/).length < 3)
        return { ...base, intent: "repeat", text: l === "hi" ? `माफ़ कीजिए ${name}, मैं पूरा सुन नहीं पाया। क्या आप फिर से कहेंगे?` : `క్షమించండి ${name}, నాకు పూర్తిగా వినిపించలేదు. మళ్ళీ చెబుతారా?` };
      if (s && ctx.saveItem) {
        const { entryId } = await ctx.saveItem(raw, s.item, s.negated ? `not ${s.place}` : s.place);
        return { ...base, intent: "remember", text: s.negated ? p.rememberedNot(s.item, s.place) : p.remembered(s.item, s.place), entryId };
      }
      const entryId = await ctx.saveNote(raw);
      return { ...base, intent: "remember", text: p.noted, entryId };
    }
  }
}
