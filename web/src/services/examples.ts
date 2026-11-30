// Examples of how people actually ask and tell things: [what Rama says, what she means].
// Used by the on-device meaning matcher (semantic.ts) and by the tests.

export const EN: [string, string][] = [
  // where is something
  ["Where are my glasses", "where"], ["where did i keep my specs", "where"], ["I can't find my keys", "where"],
  ["have you seen my wallet", "where"], ["do you know where my phone is", "where"], ["where's the remote", "where"],
  ["I lost my glasses again", "where"], ["my keys are missing", "where"], ["any idea where I put my purse", "where"],
  ["help me find my glasses", "where"], ["glasses?", "where"], ["where did I leave my phone", "where"],
  ["can you tell me where my keys are", "where"], ["I'm looking for my specs", "where"], ["where could my wallet be", "where"],
  // telling where something is
  ["My glasses are on the table", "remember"], ["the keys are in the drawer", "remember"], ["I left my phone in the bedroom", "remember"],
  ["my wallet is under the pillow", "remember"], ["I put the remote on the sofa", "remember"], ["I kept my specs near the TV", "remember"],
  ["remember that my keys are in the blue bowl", "remember"], ["glasses are in my handbag", "remember"], ["I've put my phone on the charger in the kitchen", "remember"],
  ["just so you know my purse is in the cupboard", "remember"], ["note that the remote is under the cushion", "remember"],
  // plans today
  ["What do I need to do today", "plans"], ["what are my plans", "plans"], ["what should I do now", "plans"],
  ["what's next", "plans"], ["what's my next task", "plans"], ["is there anything I need to do today", "plans"],
  ["what's happening today", "plans"], ["what am I doing this evening", "plans"], ["what's on my schedule", "plans"],
  ["anything else today", "plans"], ["do I have anything planned today", "plans"], ["what's left for today", "plans"],
  ["tell me my plan for today", "plans"], ["what do I have this afternoon", "plans"], ["read me my day", "plans"],
  ["what do I have at 4 pm", "plans"], ["is anything planned at 6 pm", "plans"],
  // other days
  ["plans for tommorow?", "dayFor"], ["what about tomorrow", "dayFor"], ["anything planned for tomorrow", "dayFor"],
  ["So tell me what all plans to have for tomorrow", "dayFor"], ["what's on for monday", "dayFor"], ["what am I doing on saturday", "dayFor"],
  ["could you tell me what I have tomorrow", "dayFor"], ["what does my tomorrow look like", "dayFor"], ["do I have anything on friday", "dayFor"],
  // visitors
  ["who's visiting me", "visitors"], ["is Anya coming today", "visitors"], ["when will Anya come", "visitors"],
  ["is anyone coming to see me tomorrow", "visitors"], ["on which day is Anya coming", "visitors"], ["will anybody visit me this week", "visitors"],
  ["when is my granddaughter coming", "visitors"], ["is someone coming over", "visitors"],
  // who is
  ["who is Anya", "who"], ["who is my granddaughter", "who"], ["tell me about my family", "who"], ["tell me about Anya", "who"],
  // self, date, time
  ["what is my name", "self"], ["where do I live", "self"], ["what's the time", "time"], ["what time is it now", "time"],
  ["what day is today", "date"], ["what's today's date", "date"], ["which month is it", "date"], ["is it morning or evening", "date"],
  ["what year is it", "date"], ["is it night now", "date"],
  // help & feelings
  ["I'm scared", "help"], ["I don't know where I am", "help"], ["help", "help"], ["I'm confused", "help"], ["I feel lost", "help"],
  ["I feel lonely", "feeling"], ["I'm hungry", "feeling"], ["I'm tired", "feeling"], ["what should I eat", "feeling"],
  ["I'm feeling sad today", "feeling"], ["I have a headache", "feeling"], ["I'm cold", "feeling"], ["I feel happy today", "feeling"],
  // done / check done
  ["I already had my breakfast", "done"], ["I took my medicine", "done"], ["I finished my walk", "done"],
  ["done with lunch", "done"], ["I've taken my tablets", "done"], ["I just had dinner", "done"],
  ["did I take my tablets", "checkDone"], ["have I eaten lunch", "checkDone"], ["did I have breakfast", "checkDone"],
  ["have I taken my medicine today", "checkDone"],
  // events
  ["I have a doctor's appointment today at 4 pm", "event"], ["I have to go to the bank tomorrow at 11", "event"],
  ["remind me at 6 to call Anya", "event"], ["my daughter is coming on saturday at 5 pm", "event"], ["doctor appointment at 3", "event"],
  ["Can you add another plan where I have to meet my friend tomorrow at 6 PM", "event"], ["can you remind me to call Anya at 5", "event"],
  ["please add a doctor's appointment on Tuesday at 11 am", "event"], ["I will meet Ravi at the park tomorrow at 5 pm", "event"],
  ["I'm meeting Sita for tea at 4", "event"], ["set a reminder for my medicine at 9 pm", "event"],
  ["put a dentist visit on friday at 10 am", "event"], ["I have to pay the electricity bill tomorrow at noon", "event"],
  ["can you add a plan to meet the doctor on friday", "event"], ["add lunch with Ravi on sunday", "event"],
  // routines
  ["I go to bed at 10 pm every day", "routineAdd"], ["I usually wake up at 7 am", "routineAdd"], ["every morning at 8 I take my tablets", "routineAdd"],
  ["I always have tea at 5 pm", "routineAdd"],
  // item time
  ["At which time do you usually sleep", "itemTime"], ["what time do I usually go to bed", "itemTime"], ["when is lunch", "itemTime"],
  ["what time are my tablets", "itemTime"], ["when do I have my medicine", "itemTime"], ["at what time is dinner", "itemTime"],
  // todo, cancel, call, happened
  ["I need to buy milk", "todo"], ["remember to buy milk tomorrow", "todo"], ["don't forget I have to water the plants", "todo"],
  ["cancel my doctor appointment", "cancel"], ["remove the dentist visit", "cancel"], ["delete the reminder for the bank", "cancel"],
  ["call Anya", "call"], ["I want to talk to Anya", "call"], ["phone my granddaughter", "call"], ["can you call Anya for me", "call"],
  ["what did I do today", "happened"], ["what did I tell you yesterday", "happened"],
  // conversation
  ["say that again", "repeat"], ["what", "repeat"], ["sorry I didn't hear", "repeat"], ["can you repeat that", "repeat"],
  ["thank you", "thanks"], ["thanks a lot", "thanks"], ["good morning", "greeting"], ["hello anchor", "greeting"],
  ["stop", "stop"], ["that's all", "stop"], ["bye", "stop"],
  // general memories (saved)
  ["Anya came for tea and we talked about the garden", "remember"], ["today I went to the temple with Ravi", "remember"],
  ["I watched a cricket match on TV", "remember"],
];

export const HI: [string, string][] = [
  ["मेरा चश्मा कहाँ है?", "where"], ["मेरे चश्मा किधर है", "where"], ["मेरी चाबी नहीं मिल रही", "where"], ["चश्मा कहा है", "where"],
  ["मेरा फोन कहाँ रखा है", "where"], ["क्या तुमने मेरा पर्स देखा", "where"],
  ["मेरा चश्मा मेज़ पर है", "remember"], ["मेरी चाबी बैग में रखी है", "remember"], ["फोन बेडरूम में है", "remember"], ["मैंने चश्मा टीवी के पास रखा है", "remember"],
  ["आज मुझे क्या करना है?", "plans"], ["अब क्या करना है", "plans"], ["आज का प्लान क्या है", "plans"],
  ["कल क्या है?", "dayFor"], ["कल मुझे क्या करना है", "dayFor"],
  ["कौन आ रहा है?", "visitors"], ["अन्या कब आएगी", "visitors"],
  ["आज कौन सा दिन है?", "date"], ["आज क्या तारीख है", "date"], ["कितने बजे हैं?", "time"], ["अभी क्या समय है", "time"],
  ["मैंने दवा ले ली", "done"], ["मैंने नाश्ता कर लिया", "done"], ["क्या मैंने नाश्ता किया?", "checkDone"], ["क्या मैंने दवा ली", "checkDone"],
  ["मुझे कल शाम 4 बजे डॉक्टर के पास जाना है", "event"], ["परसों सुबह 10 बजे बैंक जाना है", "event"],
  ["मुझे डर लग रहा है", "help"], ["मैं कहाँ हूँ", "help"], ["मुझे भूख लगी है", "feeling"], ["मैं अकेला महसूस कर रहा हूँ", "feeling"],
  ["अन्या को फ़ोन करो", "call"], ["मेरा नाम क्या है", "self"], ["धन्यवाद", "thanks"], ["बस", "stop"], ["फिर से बोलो", "repeat"],
  ["अन्या कौन है", "who"], ["मैंने आज क्या किया", "happened"],
];

export const TE: [string, string][] = [
  ["నా కళ్ళద్దాలు ఎక్కడ ఉన్నాయి?", "where"], ["నా కళ్ళద్దాలు ఎక్కడున్నాయి", "where"], ["కళ్ళద్దాలు కనిపించట్లేదు", "where"], ["నా ఫోన్ ఉందా", "where"],
  ["నా తాళాలు ఎక్కడ?", "where"],
  ["నా కళ్ళద్దాలు టేబుల్ మీద ఉన్నాయి", "remember"], ["నా తాళాలు బ్యాగులో ఉన్నాయి", "remember"], ["ఫోన్ బెడ్ రూమ్ లో ఉంది", "remember"],
  ["ఈ రోజు నేను ఏం చేయాలి?", "plans"], ["ఇప్పుడు ఏం చేయాలి", "plans"], ["తర్వాత ఏంటి", "plans"],
  ["రేపు ఏముంది?", "dayFor"], ["రేపు నేను ఏం చేయాలి", "dayFor"],
  ["ఎవరు వస్తున్నారు?", "visitors"], ["అన్యా ఎప్పుడు వస్తుంది", "visitors"],
  ["ఈ రోజు ఏ రోజు?", "date"], ["టైం ఎంత?", "time"], ["ఎన్ని గంటలు అయింది", "time"],
  ["నేను మందులు వేసుకున్నాను", "done"], ["నేను అల్పాహారం తిన్నానా?", "checkDone"],
  ["రేపు సాయంత్రం 4 గంటలకు డాక్టర్ దగ్గరికి వెళ్ళాలి", "event"],
  ["నాకు భయంగా ఉంది", "help"], ["నాకు ఆకలిగా ఉంది", "feeling"], ["అన్యాకి ఫోన్ చేయి", "call"], ["నా పేరు ఏమిటి", "self"],
  ["ధన్యవాదాలు", "thanks"], ["చాలు", "stop"], ["మళ్ళీ చెప్పు", "repeat"], ["అన్యా ఎవరు", "who"],
];
