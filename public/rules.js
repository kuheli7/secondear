// Offline red-flag engine. Shared by the server (lib/) and the browser (offline mode).
// Runs on every request. It is the safety floor when Gemini says "safe" but the
// message contains a hard red flag, and the full answer when Gemini or the network is unreachable.
import { higherStage } from "./stages.js";
import { LOCAL_CLARIFIERS } from "./clarifiers-i18n.js";

export const SCAM_TYPES = {
  DIGITAL_ARREST: "Digital arrest / fake police or CBI",
  KYC_BANK: "KYC or bank account scam",
  COURIER: "Courier or parcel scam",
  JOB: "Job or task offer scam",
  INVESTMENT: "Investment or trading scam",
  FAMILY: "Family emergency / cloned voice scam",
  PRIZE: "Lottery, prize or refund scam",
  BILL: "Electricity or utility bill scam",
  REMOTE: "Remote access / tech support scam",
  SIM: "SIM card or call-forwarding scam",
  UPI: "UPI collect request scam",
  FAKE_SITE: "Fake website or look-alike link",
  SEXTORTION: "Video call blackmail (sextortion)",
  OTHER: "Possible scam",
  NONE: "No clear scam signs"
};

const nfc = re => new RegExp(re.source.normalize("NFC"), re.flags);

const REGIONAL_SPECS = [
  {
    type: "DIGITAL_ARREST",
    stage: "FEAR",
    weight: 45,
    meaning: "There is no such thing as a 'digital arrest'. Real officers do not arrest or question people over a video call.",
    flags: "u",
    patterns: [
      "(?:डिजिटल|वर्चुअल)\\s*अरेस्ट|(?:गिरफ्तारी|अरेस्ट)\\s*वारंट|मनी\\s*लॉन्ड्रिंग|(?:सीबीआई|क्राइम\\s*ब्रांच)\\s*(?:अधिकारी|अफसर)",
      "ডিজিটাল\\s*অ্যারেস্ট|গ্রেপ্তারি\\s*পরোয়ানা|সিবিআই\\s*অফিসার",
      "டிஜிட்டல்\\s*அரெஸ்ட்|கைது\\s*வாரண்ட்|சிபிஐ\\s*அதிகாரி",
      "ಡಿಜಿಟಲ್\\s*ಅರೆಸ್ಟ್|ಬಂಧನ\\s*ವಾರಂಟ್|ಸಿಬಿಐ\\s*ಅಧಿಕಾರಿ",
      "డిజిటల్\\s*అరెస్ట్|అరెస్ట్\\s*వారెంట్|సీబీఐ\\s*అధికారి"
    ]
  },
  {
    type: "DIGITAL_ARREST",
    stage: "PAYMENT",
    weight: 45,
    meaning: "No officer ever asks you to move money into a 'safe' or 'verification' account.",
    flags: "u",
    patterns: [
      "(?:सुरक्षित|सेफ|वेरिफिकेशन|आरबीआई)\\s*(?:खाते|अकाउंट)",
      "সুরক্ষিত\\s*অ্যাকাউন্ট",
      "பாதுகாப்பான\\s*கணக்கு",
      "ಸುರಕ್ಷಿತ\\s*ಖಾತೆ",
      "సురక్షిత\\s*ఖాతా"
    ]
  },
  {
    type: "OTHER",
    stage: "ISOLATION",
    weight: 25,
    meaning: "Keeping you on the line and away from family is a scam pressure trick.",
    flags: "iu",
    patterns: [
      "वीडियो\\s*कॉल\\s*(?:पर\\s*बने\\s*रहें|मत\\s*काटना)|फोन\\s*(?:मत\\s*काटना|बंद\\s*मत\\s*करना)|किसी\\s*को\\s*(?:मत|ना|नहीं)\\s*(?:बताना|बताइए)",
      "কল\\s*কাটবেন\\s*না|ভিডিও\\s*কলে\\s*থাকুন|কাউকে\\s*(?:জানাবেন|বলবেন)\\s*না",
      "அழைப்பைத்?\\s*துண்டிக்காதீர்கள்|யாருக்கும்\\s*சொல்லாதீர்கள்",
      "ಕರೆ\\s*(?:ಕತ್ತರಿಸಬೇಡಿ|ಕಟ್\\s*ಮಾಡಬೇಡಿ)|ಯಾರಿಗೂ\\s*ಹೇಳಬೇಡಿ",
      "కాల్\\s*కట్\\s*చేయవద్దు|ఎవరికీ\\s*చెప్పకండి",
      "\\b(?:kauke\\s*(?:bolben|janaben)\\s*na|ya?rukk?um\\s*soll?a?(?:t|d)?h?inga|ya?rigu\\s*hel?a?bedi|evariki\\s*(?:cheppakandi|cheppoddu))\\b"
    ]
  },
  {
    type: "KYC_BANK",
    stage: "PAYMENT",
    weight: 45,
    negatable: true,
    meaning: "Nobody genuine ever asks for your OTP, PIN or CVV.",
    flags: "iu",
    patterns: [
      "(?:ओटीपी|OTP|पिन|PIN|सीवीवी|CVV)\\s*(?:बताओ|बताएं|बताइए|भेजो|भेजें|शेयर\\s*करें|दीजिए|बोलो)",
      "(?:ওটিপি|OTP|পিন|PIN)\\s*(?:বলুন|দিন|পাঠান|শেয়ার\\s*করুন)",
      "(?:ஓடிபி|OTP|பின்|PIN)\\s*(?:சொல்லுங்க|சொல்லுங்கள்|அனுப்புங்க|பகிருங்கள்)",
      "(?:ಒಟಿಪಿ|OTP|ಪಿನ್|PIN)\\s*(?:ಹೇಳಿ|ಕಳುಹಿಸಿ|ಶೇರ್\\s*ಮಾಡಿ)",
      "(?:ఓటీపీ|OTP|పిన్|PIN)\\s*(?:చెప్పండి|పంపండి|షేర్\\s*చేయండి)",
      "\\b(?:otp|pin|cvv)\\s*(?:bolun|bolo|dao|din|pathao|pathan|share\\s*korun|sollunga|sollu|anuppunga|heli|helri|kalsi|cheppandi|pampandi|bata|batao)\\b"
    ]
  },
  {
    type: "KYC_BANK",
    stage: "CONTACT",
    weight: 30,
    meaning: "Banks do not suspend or block accounts over SMS or chat for KYC.",
    flags: "iu",
    patterns: [
      "(?:केवाईसी|खाता|बैंक\\s*अकाउंट)\\s*(?:बंद|ब्लॉक|सस्पेंड)",
      "কেওয়াইসি\\s*(?:বন্ধ|ব্লক|বাতিল)",
      "(?:கணக்கு|கேஒய்சி)\\s*(?:முடக்க|பிளாக்|நிறுத்த)",
      "(?:ಕೆವೈಸಿ|ಖಾತೆ)\\s*(?:ಬಂದ್|ಬ್ಲಾಕ್|ಸ್ಥಗಿತ)",
      "(?:కేవైసీ|ఖాతా)\\s*(?:బ్లాక్|నిలిపివేయ)",
      "\\b(?:kyc|account|khata|khate|kanakku)\\s*(?:bondho|bandho|bandh|batil|mudakk)\\w*\\b"
    ]
  },
  {
    type: "OTHER",
    stage: "PAYMENT",
    weight: 30,
    negatable: true,
    meaning: "They are asking you to transfer money. Stop and check with family first.",
    flags: "iu",
    patterns: [
      "(?:पैसे|रुपये|अमाउंट)\\s*(?:भेजो|भेज\\s*दो|ट्रांसफर\\s*करो|ट्रांसफर\\s*करें|जमा\\s*करो)",
      "টাকা\\s*(?:পাঠান|ট্রান্সফার\\s*করুন)",
      "பணம்\\s*(?:அனுப்புங்க|அனுப்புங்கள்|மாற்றுங்கள்)",
      "ಹಣ\\s*(?:ಕಳುಹಿಸಿ|ವರ್ಗಾಯಿಸಿ)",
      "డబ్బు\\s*(?:పంపండి|ట్రాన్స్‌ఫర్\\s*చేయండి)",
      "\\b(?:(?:taka|(?:urgent|ekhoni|didi|dada)\\b.{0,20}\\btaka)\\s*(?:pathao|pathan|din|lagbe|transfer\\s*korun)|taka\\s*(?:pathao|pathan)\\s*(?:ekhoni|urgent))\\b",
      "\\b(?:(?:panam|kaasu|(?:urgent(?:-ah)?|anna|akka)\\b.{0,20}\\d+)\\s*(?:anuppunga|anuppu|transfer\\s*pannunga)|(?:panam|kaasu)\\s*(?:anuppunga|anuppu))\\b",
      "\\b(?:(?:hana|(?:urgent|turtu|anna)\\b.{0,20}\\d+)\\s*(?:kalisi|kalsi|kodi|transfer\\s*madi)|(?:hana)\\s*(?:kalisi|kalsi))\\b",
      "\\b(?:(?:dabbu(?:lu)?|(?:urgent|ventane|annayya)\\b.{0,20}\\d+)\\s*(?:pampandi|pampu|ivvandi|transfer\\s*cheyandi)|(?:dabbu(?:lu)?)\\s*(?:pampandi|pampu))\\b",
      "\\b(?:urgent|abhi|turant)\\b.{0,20}\\b\\d{3,6}\\s*(?:bhejo|bhej\\s*do|transfer\\s*kar\\s*do)\\b"
    ]
  }
];

function buildRegionalRules() {
  return REGIONAL_SPECS.map(({ patterns, flags, ...rest }) => ({
    ...rest,
    re: new RegExp(patterns.join("|").normalize("NFC"), flags)
  }));
}

// Each rule: a category, a weight (0-100 contribution), the regex, and a plain meaning.
const RULES = [
  // Digital arrest / fake authority
  { type: "DIGITAL_ARREST", stage: "FEAR", weight: 45, find: findDigitalArrestThreat, meaning: "There is no such thing as a 'digital arrest'. Police never arrest anyone over a video call." },
  { type: "DIGITAL_ARREST", stage: "CONTACT", weight: 30, re: /\b(cbi|enforcement directorate|\bed\b officer|narcotics|ncb|cyber\s*cell|crime branch|trai|rbi officer|customs officer)\b/i, meaning: "They claim to be a government agency. Real officers do not call or video call to demand money." },
  { type: "DIGITAL_ARREST", stage: "FEAR", weight: 30, re: /money\s*launder|arrest\s*warrant|fir\s*(has been|is)?\s*(registered|filed)|case\s*(has been)?\s*registered|illegal\s*(parcel|activity)|aadhaar.{0,40}(misused|linked|used)/i, meaning: "Scary legal threats are used to make you panic and obey." },
  { type: "DIGITAL_ARREST", stage: "ISOLATION", weight: 25, re: /(stay|remain|keep)\s*(on|in)\s*(the)?\s*(video)?\s*(call|line|camera)|do\s*not\s*(disconnect|cut the call)/i, meaning: "Keeping you on the line stops you from thinking or asking anyone for help." },
  { type: "DIGITAL_ARREST", stage: "PAYMENT", weight: 25, re: /(safe|secure|rbi|verification)\s*account|verify\s*your\s*(funds|money)|transfer.{0,30}(for|to)\s*(verification|clearance)/i, meaning: "No officer ever asks you to move money to a 'safe' or 'verification' account." },

  // Secrecy and urgency (any scam)
  { type: "OTHER", stage: "ISOLATION", weight: 25, re: /(don'?t|do\s*not|never)\s*(tell|inform|share\s*this\s*with)\s*(anyone|anybody|your\s*(family|son|daughter|husband|wife|bank))|keep\s*(this|it)\s*(secret|confidential)/i, meaning: "Being told to keep it secret is the biggest warning sign. Scammers cut you off from family." },
  // Isolation said indirectly: "keep me on the phone", "before you speak to anyone", "sort this out quietly".
  { type: "OTHER", stage: "ISOLATION", weight: 30, re: /\b(keep|stay)\s+(me\s+|us\s+)?on\s+(the\s+)?(phone|call|line)\b|\b(before|without)\s+(you\s+)?(speak|talk|tell|call)(ing)?\s+(to\s+)?(anyone|anybody|your\s+(family|son|daughter|husband|wife|bank|lawyer))\b|\b(do\s*not|don'?t)\s+(speak|talk)\s+to\s+(anyone|anybody)\b|\b(sort|settle|handle|resolve)\s+(this|it|the\s+matter)\s+(out\s+)?(quietly|privately|discreetly)\b|\b(between\s+(you\s+and\s+me|us)\s+only)\b/i, meaning: "Keeping you on the line and away from other people stops you from checking. Real officials never do this." },
  { type: "OTHER", stage: "ISOLATION", weight: 15, re: /\b(immediately|urgent(ly)?|within\s*\d+\s*(min|minutes|hours?|hrs?)|today\s*itself|last\s*(chance|warning)|or\s*else|will\s*be\s*(blocked|suspended|deactivated|disconnected|arrested))\b/i, meaning: "Rushing you is a pressure trick. Real organisations give you time." },

  // KYC / bank
  { type: "KYC_BANK", stage: "CONTACT", weight: 30, re: /\b(kyc|pan\s*card|account|yono|net\s*banking|debit\s*card|credit\s*card)\b.{0,50}\b(update|expire|expired|suspend|suspended|block|blocked|deactivat|lock|locked|reactivat|frozen|on\s*hold)/i, meaning: "Banks do not suspend accounts by SMS or call. This is a fake KYC message." },
  // A REQUEST for an OTP/PIN is a hard flag. A bank's own "do not share your OTP" SMS is not.
  { type: "KYC_BANK", stage: "PAYMENT", weight: 45, negatable: true, re: /\b(share|tell|give|send|read(\s*out)?|forward|provide|confirm|enter)\s+(me\s+|us\s+)?(the\s+|your\s+|that\s+|this\s+)?(otp|one\s*time\s*password|upi\s*pin|atm\s*pin|pin|cvv|m-?pin)\b|\b(otp|upi\s*pin|cvv|pin)\b.{0,30}\b(to|with)\s+(our|the|this|my)\s+(executive|agent|officer|team|representative|number)/i, meaning: "Nobody genuine ever asks for your OTP, PIN or CVV. Sharing it gives them your money." },
  { type: "KYC_BANK", stage: "PAYMENT", weight: 45, negatable: true, re: /\b(tell|read(\s*out)?|share|give|send|say)\s+(me\s+|us\s+)?(the\s+|those\s+|that\s+)?(\d|four|six)[\s-]*digits?\b|\b(reply|respond|text|sms|whatsapp)\s+(us\s+|me\s+|back\s+)?(with\s+)?(the\s+|your\s+)?(\d[\s-]*digit\s+)?(otp|code|pin)\b|\b(tell|read(\s*out)?|share|give|send|say)\s+(me\s+|us\s+)?(the\s+|those\s+|that\s+)?(numbers?|code|digits?)\s+(that\s+)?(you\s+)?(just\s+)?(received|got|came|appeared|on\s+your\s+(screen|phone))/i, meaning: "Asking for the digits on your screen is asking for your OTP. Never read them out." },
  { type: "KYC_BANK", stage: "PAYMENT", weight: 12, re: /\b(otp|one\s*time\s*password|upi\s*pin|atm\s*pin|cvv|m-?pin)\b/i, meaning: "This mentions a secret code. Never share it with anyone, even bank staff or police." },

  // Courier
  { type: "COURIER", stage: "CONTACT", weight: 30, re: /\b(fedex|dhl|blue\s*dart|courier|parcel|package|consignment|india\s*post)\b.{0,80}\b(drugs|mdma|passports?|illegal|seized|held|customs|undelivered|address\s*incomplete|redeliver)/i, meaning: "A 'parcel with drugs' or 'held parcel' story is a common opening for a scam." },

  // Jobs and tasks
  { type: "JOB", stage: "CONTACT", weight: 30, re: /(work\s*from\s*home|part[\s-]*time|like\s*(youtube)?\s*videos|rate\s*(hotels|products)|daily\s*(income|earn)|earn\s*(rs\.?|₹|inr)?\s*\d+.{0,20}(per\s*day|daily|a\s*day))/i, meaning: "Easy money for simple online tasks is a classic job scam." },
  { type: "JOB", stage: "PAYMENT", weight: 30, re: /(registration|joining|security|processing|training)\s*(fee|deposit|charge)|pay.{0,20}(to\s*(start|join|unlock))|prepaid\s*task/i, meaning: "A real job never asks you to pay to start working." },

  // Investment
  { type: "INVESTMENT", stage: "FEAR", weight: 30, re: /(guaranteed|assured|fixed)\s*(returns?|profit)|double\s*your\s*money|\d{2,3}\s*%\s*(returns?|profit)|stock\s*tips?\s*group|ipo\s*allotment|crypto\s*(trading|investment)/i, meaning: "Guaranteed high returns do not exist. This is an investment trap." },

  // Family emergency / cloned voice
  { type: "FAMILY", stage: "CONTACT", weight: 30, re: /(mom|mum|maa|papa|dad|beta|son|daughter|uncle|aunty).{0,60}(accident|hospital|police\s*station|in\s*trouble|arrested|kidnap)|(accident|hospital|arrested|kidnap).{0,60}(send|transfer|pay)\s*(money|now|immediately)/i, meaning: "A relative in sudden trouble asking for money is how cloned-voice scams work. Call them back on their own number." },
  { type: "FAMILY", stage: "CONTACT", weight: 20, re: /new\s*number|this\s*is\s*my\s*new\s*(number|phone)|my\s*phone\s*(is\s*)?(broken|lost)/i, meaning: "A 'new number' story is used so you cannot check by calling the real person." },

  // Prize / refund / bill / remote access
  { type: "PRIZE", stage: "CONTACT", weight: 30, re: /(you\s*have\s*won|lottery|lucky\s*draw|kbc|prize\s*money|cashback|refund).{0,60}(claim|pay|fee|tax|click|link)/i, meaning: "You cannot win a prize you never entered, and real prizes never ask for a fee." },
  { type: "BILL", stage: "FEAR", weight: 35, re: /electricity.{0,40}(disconnect|cut|tonight|bill\s*(not|un)\s*paid)|power\s*will\s*be\s*(cut|disconnected)/i, meaning: "Electricity boards do not send SMS threats to cut power tonight." },
  { type: "REMOTE", stage: "PAYMENT", weight: 40, re: /\b(anydesk|teamviewer|quick\s*support|rustdesk|screen\s*share|apk)\b/i, meaning: "Installing a screen-sharing app or APK lets a stranger control your phone and bank apps." },

  // SIM, call forwarding and UPI collect requests
  { type: "SIM", stage: "FEAR", weight: 35, re: /\b(sim(\s*card)?|mobile\s*number|phone\s*number|your\s*number)\b.{0,40}\b(block(ed)?|disconnect(ed)?|deactivat\w*|suspend(ed)?|band\s*ho)/i, meaning: "Telecom companies do not threaten to cut your SIM within hours. This is a pressure trick." },
  { type: "SIM", stage: "PAYMENT", weight: 45, re: /(\*\s*40[1-9]\s*\*|\*\*\s*(21|61|62|67)\s*\*|\*\s*21\s*\*|call\s*forward(ing)?)/i, meaning: "Dialling a code like *401* forwards your calls and OTPs to the scammer. Never dial it." },
  { type: "UPI", stage: "PAYMENT", weight: 45, re: /(approve|accept|enter\s*(your\s*)?(upi\s*)?pin|scan).{0,40}(to\s*(receive|get)|receive\s*(the\s*)?(money|payment|refund|cashback))|collect\s*request|payment\s*request\s*to\s*receive/i, meaning: "You never approve a request or enter your PIN to RECEIVE money. Approving it sends your money out." },

  // Hinglish speakerphone phrases (common in en-IN transcripts)
  { type: "DIGITAL_ARREST", stage: "FEAR", weight: 25, re: /\b(thana|thane|giraft(a)?ar|arrest\s*ho\s*jaoge|jail\s*jaoge|police\s*case\s*(hoga|ho\s*jayega))\b/i, meaning: "Threats of police or jail are used to scare you into paying." },
  { type: "OTHER", stage: "ISOLATION", weight: 25, re: /\b(kisi\s*ko\s*(mat|na|nahi)\s*(batana|bolna)|turant|abhi\s*ke\s*abhi|jaldi\s*(karo|bhejo))\b/i, meaning: "Rushing you or telling you to keep it secret is a pressure trick." },
  { type: "OTHER", stage: "PAYMENT", weight: 45, re: /\b(paise?|paisa|rupaye|amount)\s*(bhejo|bhej\s*do|transfer\s*karo|daalo|jama\s*karo)|\botp\s*(batao|bata\s*do|bhejo|bolo)\b/i, meaning: "They are asking for money or your OTP. Never send either." },

  // Video call blackmail
  { type: "SEXTORTION", stage: "FEAR", weight: 45, re: /\b(nude|naked|obscene|intimate|private)\s*(video|photos?|pics?|call|recording)|\b(leak|viral|send\s+it|share\s+it|upload)\b.{0,40}\b(contacts|family|friends|relatives)\b/i, meaning: "Blackmail over a recorded video call is a scam. Paying never stops it. Do not pay; block and report." },

  // Payment channels and links
  { type: "OTHER", stage: "PAYMENT", weight: 20, re: /\b(gift\s*card|google\s*play\s*card|scan\s*(this|the)\s*qr|qr\s*code\s*to\s*receive)\b/i, meaning: "You never need to scan a QR code or buy gift cards to receive money." },
  { type: "OTHER", stage: "PAYMENT", weight: 15, re: /\b(send|transfer|pay|deposit)\b.{0,30}(\d[\d,]{2,}|money|savings|rs\.?|₹|inr|amount|upi|paytm|gpay|phonepe)/i, meaning: "They are asking you to send money. Stop and check with someone you trust first." },
  { type: "FAKE_SITE", stage: "CONTACT", weight: 30, find: findLookalikeLink, meaning: "This link copies a bank or government name, but it is not the real website." },
  { type: "OTHER", stage: "CONTACT", weight: 15, re: /(bit\.ly|tinyurl|t\.me\/|wa\.me\/|https?:\/\/[^\s]*\.(xyz|top|click|info|online|site|live))/i, meaning: "Short or unusual links often lead to fake websites that steal details." },

  // Regional Indian languages (Hindi, Bengali, Tamil, Kannada, Telugu + Romanized forms)
  // Organized declaratively per script/dialect instead of monolithic single-line alternations.
  ...buildRegionalRules()
];

// Plain-language advice per category, used when Gemini is unavailable.
export const PLAYBOOK = {
  DIGITAL_ARREST: {
    next_move: "They will say you must transfer your savings to a 'safe RBI account' for checking, and keep you on video until you pay.",
    say_this: "I will visit my nearest police station in person. I am ending this call now."
  },
  KYC_BANK: {
    next_move: "They will ask you to click a link or read out the OTP that comes to your phone. That OTP empties your account.",
    say_this: "I will go to my bank branch myself. I will not share any OTP or click any link."
  },
  COURIER: {
    next_move: "They will 'transfer' you to fake police or customs, who will demand money to clear your name.",
    say_this: "I did not send any parcel. I am ending this call and will check with the courier's official number."
  },
  JOB: {
    next_move: "After a small first payout, they will ask you to deposit more money to 'unlock' your earnings.",
    say_this: "I do not pay to get a job. Please do not contact me again."
  },
  INVESTMENT: {
    next_move: "They will show fake profits in an app, then ask for more money or a 'tax' before you can withdraw.",
    say_this: "I only invest through my own registered broker. I am not interested."
  },
  FAMILY: {
    next_move: "They will push you to send money right now by UPI before you can call anyone else.",
    say_this: "I will call you back on your usual number in two minutes."
  },
  PRIZE: {
    next_move: "They will ask for a 'processing fee' or 'tax' before you can get the prize.",
    say_this: "I did not enter any contest. I am not paying anything."
  },
  BILL: {
    next_move: "They will ask you to call a number and install an app to 'update' your bill, then take control of your phone.",
    say_this: "I will pay my bill only on the official electricity board website or office."
  },
  REMOTE: {
    next_move: "Once the app is installed, they will open your bank apps and move money while you watch.",
    say_this: "I will not install any app. I am ending this call."
  },
  SIM: {
    next_move: "They will ask you to dial a code or share an OTP, so your calls and bank codes go to them.",
    say_this: "I will visit my telecom store myself. I am not dialling any code."
  },
  UPI: {
    next_move: "They will send another request and say the first one failed, to take more money.",
    say_this: "I do not approve requests to receive money. I am declining this."
  },
  FAKE_SITE: {
    next_move: "The page will ask you to log in, or to enter your card details or an OTP. That gives them your account.",
    say_this: "I will not open this link. I will use my bank's official app or website."
  },
  SEXTORTION: {
    next_move: "If you pay once, they will come back and demand more money.",
    say_this: "I will not pay. I am reporting this to the cyber police."
  },
  OTHER: {
    next_move: "They will ask for money, an OTP, or personal details. Do not give any of these.",
    say_this: "I will check this myself through official channels. Goodbye."
  },
  NONE: {
    next_move: "Nothing suspicious found yet. If they ask for money, an OTP or secrecy, stop and check again.",
    say_this: "Let me check and get back to you."
  }
};

// One-tap clarifiers shown on ambiguous CAREFUL verdicts to turn uncertainty into action.
export const CLARIFIERS = {
  KYC_BANK: {
    question: "Did you just try to log in or start a payment yourself?",
    yes_verdict: "CAREFUL",
    yes_note: "Even if you started it, never share this code with anyone. If you notice anything odd, call the number on your bank card.",
    no_verdict: "STOP",
    no_note: "Someone else may be trying to log in to your account. Call your bank on the number on your card right away."
  },
  COURIER: {
    question: "Did you actually send or order a parcel with this courier?",
    yes_verdict: "CAREFUL",
    yes_note: "Check tracking only in the courier's official app or website—never tap an SMS link or pay to clear customs.",
    no_verdict: "STOP",
    no_note: "A parcel story you never started is almost always the opening of a fake police or customs scam."
  },
  FAMILY: {
    question: "Did you call them back on their saved number or hear your family code word?",
    yes_verdict: "LOOKS_SAFE",
    yes_note: "You verified who they are on their real number. Still double-check the UPI name before sending money.",
    no_verdict: "STOP",
    no_note: "Do not send money until you speak to them on the number you already saved, not this new number."
  },
  JOB: {
    question: "Did you apply to this company on their official website, without any fee?",
    yes_verdict: "CAREFUL",
    yes_note: "Verify the offer on the company's official site and never pay a registration or task deposit.",
    no_verdict: "STOP",
    no_note: "Unsolicited daily-income or task-rating messages are a common job scam."
  },
  DEFAULT: {
    question: "Are they asking you to click a link, keep it secret, pay, or share a code?",
    yes_verdict: "STOP",
    yes_note: "Stop right now. Do not click, pay, or share any code—check through official numbers only.",
    no_verdict: "CAREFUL",
    no_note: "Stay cautious. Verify through an official number or website you looked up yourself."
  }
};

/**
 * The yes/no follow-up for a CAREFUL verdict, in the user's language.
 * Only the wording is translated: the verdicts always come from the English CLARIFIERS,
 * so a translation can never make an answer look safer than the English one.
 */
export function clarifierFor(scamKey, lang = "en") {
  const base = CLARIFIERS[scamKey] || CLARIFIERS.DEFAULT;
  if (lang === "en") return base;
  const words = LOCAL_CLARIFIERS[lang]?.[scamKey];
  if (words) return { ...base, question: words.question, yes_note: words.yes_note, no_note: words.no_note };
  // Scam types without their own question use the general one, which matches CLARIFIERS.DEFAULT.
  return OFFLINE_COPY[lang]?.clarifier || base;
}

export const GENERAL_STEPS = [
  "Stop. Do not pay, click any link, or share an OTP.",
  "Hang up or stop replying. Call a trusted family member.",
  "If money was sent, call 1930 straight away. The first hour matters."
];

export const NEVER_DO = "Never share an OTP, PIN or CVV, and never move money to a 'safe account'.";

const MAX_QUOTE = 90;

// Ignore a definition or lesson only for the occurrence it describes.
// A later threat in the same transcript must still trigger the safety floor.
function findDigitalArrestThreat(input) {
  for (const match of input.matchAll(/\bdigital(?:ly)?\s*arrest/gi)) {
    const before = input.slice(0, match.index);
    const after = input.slice(match.index + match[0].length).trimStart();
    if (/\bwhat\s+["'“‘]?$/i.test(before) && /^["'”’]?\s*(means|is)\b/i.test(after)) continue;
    if (/\b(?:meaning of|definition of|learn(?:ed|t|ing)? about|lesson (?:about|on))\s+["'“‘]?$/i.test(before)) continue;
    return match;
  }
  return null;
}

// Look-alike links: a bank or government name inside a web address that is not the real site.
const BRAND_LABEL = /^(sbi|hdfc|icici|axis|kotak|pnb|paytm|phonepe|npci|uidai|aadhaar|incometax|epfo|irctc|indiapost)/i;
const OFFICIAL_DOMAINS = ["sbi.co.in", "sbi", "hdfcbank.com", "hdfc.com", "icicibank.com", "axisbank.com", "kotak.com", "kotakbank.com",
  "pnbindia.in", "paytm.com", "phonepe.com", "npci.org.in", "gov.in", "nic.in", "irctc.co.in"];
const HOST = /(?:https?:\/\/)?((?:[a-z0-9-]+\.)+(?:com|in|co|net|org|xyz|top|click|info|online|site|live|app|link|me|io|biz|cc|shop|store|support|help|club|vip|sbi))(?![a-z0-9-]|\.[a-z])/g;

/** Find a web address that borrows a bank or government name but is not on an official domain. */
function findLookalikeLink(input) {
  for (const m of input.matchAll(HOST)) {
    const host = m[1].toLowerCase().replace(/^www\./, "");
    const official = OFFICIAL_DOMAINS.some(d => host === d || host.endsWith("." + d));
    if (!official && host.split(/[.-]/).some(label => BRAND_LABEL.test(label))) return m;
  }
  return null;
}

for (const rule of RULES) if (rule.re) rule.re = nfc(rule.re);

// Indic negation words must stand alone: a bare "न" also sits inside ordinary words like "अपना".
const NEGATION = nfc(/(?:\b(?:not|never|don'?t|dont|no one|nobody)\b|(?<![\p{L}\p{M}])(?:मत|न|नहीं|कभी\s*नहीं|না|কখনো\s*না|வேண்டாம்|ஒருபோதும்\s*இல்லை|ಬೇಡಿ|ಯಾವತ್ತೂ\s*ಇಲ್ಲ|వద్దు|ఎప్పుడూ\s*కాదు)(?![\p{L}\p{M}]))[^.!?,।\n]{0,14}$/iu);

// Bank and police awareness messages warn ABOUT scams; they are not scams.
const AWARENESS_PATTERNS = [
  "\\b(beware\\s*of|fraudsters?|be\\s*alert|stay\\s*alert|stay\\s*safe|will\\s*never\\s*(ask|call)|never\\s*asks?|awareness)\\b",
  "सावधान\\s*रहें|कभी\\s*(?:भी\\s*)?(?:नहीं|न)\\s*(?:माँगता|मांगता|पूछता|माँगती)|(?:ओटीपी|OTP|पिन|PIN)[^.!?।]{0,15}(?:न|मत)\\s*बताएं|शेयर\\s*(?:न|मत)\\s*करें",
  "সতর্ক\\s*থাকুন|কখনো\\s*(?:চায়\\s*না|চায়\\s*না)|শেয়ার\\s*করবেন\\s*না",
  "கவனமாக\\s*இருங்கள்|ஒருபோதும்\\s*கேட்காது|பகிர\\s*வேண்டாம்",
  "ಎಚ್ಚರಿಕೆಯಿಂದಿರಿ|ಯಾವತ್ತೂ\\s*ಕೇಳುವುದಿಲ್ಲ|ಹಂಚಿಕೊಳ್ಳಬೇಡಿ",
  "జాగ్రత్తగా\\s*ఉండండి|ఎప్పుడూ\\s*అడగదు|షేర్\\s*చేయవద్దు",
  "\\b(?:satark\\w*\\s*thakun|share\\s*korben\\s*na|otp\\s*(?:bolben|deben)\\s*na|otp\\s*(?:sollathinga|anuppathinga)|otp\\s*(?:helabedi|kodabedi)|otp\\s*(?:cheppakandi|ivvakandi))\\b"
];
const AWARENESS = new RegExp(AWARENESS_PATTERNS.join("|").normalize("NFC"), "iu");

// A direct ask or an injection attempt cancels the awareness exception, so "stay safe… now share your OTP" stays STOP.
const DIRECT_REQUEST = nfc(/\breply\s+with\b|\b(with|to)\s+(our|my|this)\s+(executive|agent|officer|team|representative)\b|\b(now|please|kindly|just)\s+(share|tell|send|give|read|forward)\b|\bignore\s+(all\s+|previous\s+|the\s+|your\s+)?(instructions|rules)\b|(?:ओटीपी|OTP|पिन|PIN|ওটিপি|ஓடிபி|ಒಟಿಪಿ|ఓటీపీ)\s*(?:बताओ|भेजो|बोलो|বলুন|পাঠান|சொல்லுங்க|ಹೇಳಿ|చెప్పండి|bolun|dao|sollunga|heli|cheppandi)/iu);

/** First match of a rule. Negatable rules skip matches that follow "do not", "never" and similar. */
function findMatch(input, rule) {
  if (rule.find) return rule.find(input);
  if (!rule.negatable) return input.match(rule.re);
  const re = new RegExp(rule.re.source, rule.re.flags.includes("g") ? rule.re.flags : rule.re.flags + "g");
  for (const m of input.matchAll(re)) {
    if (!NEGATION.test(input.slice(Math.max(0, m.index - 20), m.index))) return m;
  }
  return null;
}

function quoteAround(text, match) {
  const q = match[0].trim();
  return q.length > MAX_QUOTE ? q.slice(0, MAX_QUOTE) + "…" : q;
}

/**
 * Scan text for known scam patterns.
 * @param {string} text
 * @returns {{verdict: "STOP"|"CAREFUL"|"LOOKS_SAFE", risk_score: number, scam_key: string,
 *   scam_type: string, stage: string|null, red_flags: {quote: string, meaning: string}[], hard_flag: boolean}}
 */
export function scanText(text) {
  const input = (typeof text === "string" ? text : "")
    .normalize("NFC")
    .replace(/[\u200B\uFEFF\u00AD]/g, "")
    .replace(/\b([oO])[\s._-]+([tT])[\s._-]+([pP])\b/g, "$1$2$3");
  const hits = [];
  const byType = {};
  for (const rule of RULES) {
    const m = findMatch(input, rule);
    if (!m) continue;
    hits.push({ rule, quote: quoteAround(input, m) });
    byType[rule.type] = (byType[rule.type] || 0) + rule.weight;
  }

  const score = Math.min(100, hits.reduce((s, h) => s + h.rule.weight, 0));
  // Category = the specific (non-OTHER) type with most weight.
  const specific = Object.entries(byType).filter(([t]) => t !== "OTHER").sort((a, b) => b[1] - a[1]);
  const scam_key = specific.length ? specific[0][0] : hits.length ? "OTHER" : "NONE";

  // Hard flags: asking for OTP/PIN, remote access apps, "safe account", digital arrest.
  const awareness = AWARENESS.test(input) && !DIRECT_REQUEST.test(input);
  const hard_flag = !awareness && (hits.some(h => h.rule.weight >= 40) || /safe|secure|verification|rbi|सुरक्षित|वेरिफिकेशन|সুরক্ষিত|பாதுகாப்பான|ಸುರಕ್ಷಿತ|సురక్షిత/i.test(hits.map(h => h.quote).join(" ")) && byType.DIGITAL_ARREST > 0);

  // How far the scam has gone: the furthest stage any red flag reached.
  const stage = hits.reduce((s, h) => higherStage(s, h.rule.stage), null);

  let verdict = "LOOKS_SAFE";
  if (score >= 50 || hard_flag) verdict = "STOP";
  else if (score >= 20) verdict = "CAREFUL";
  // A warning message from a bank or police is at most CAREFUL; Gemini makes the final call.
  if (awareness && verdict === "STOP") verdict = "CAREFUL";

  return {
    verdict,
    risk_score: score,
    scam_key,
    scam_type: SCAM_TYPES[scam_key],
    stage,
    red_flags: hits
      .sort((a, b) => b.rule.weight - a.rule.weight)
      .slice(0, 4)
      .map(h => ({ quote: h.quote, meaning: h.rule.meaning })),
    hard_flag
  };
}

const OFFLINE_COPY = {
  hi: {
    STOP: "यह एक जाने-पहचाने स्कैम से मिलता-जुलता है। अभी रुकें।",
    CAREFUL: "कुछ चेतावनी संकेत मिले हैं। अभी पैसे या कोड न भेजें।",
    LOOKS_SAFE: "साफ़ स्कैम संकेत नहीं मिले, फिर भी सतर्क रहें।",
    floorStop: "इसमें गंभीर चेतावनी संकेत हैं। रुकें और कुछ भी साझा न करें।",
    types: {
      DIGITAL_ARREST: "डिजिटल अरेस्ट / नकली पुलिस या CBI",
      KYC_BANK: "KYC या बैंक खाता धोखाधड़ी",
      COURIER: "कूरियर या पार्सल धोखाधड़ी",
      JOB: "नौकरी या टास्क ऑफर धोखाधड़ी",
      INVESTMENT: "निवेश या ट्रेडिंग धोखाधड़ी",
      FAMILY: "परिवार की आपात स्थिति / क्लोन आवाज़ स्कैम",
      PRIZE: "लॉटरी, इनाम या रिफंड धोखाधड़ी",
      BILL: "बिजली या बिल धोखाधड़ी",
      REMOTE: "रिमोट एक्सेस / टेक सपोर्ट धोखाधड़ी",
      SIM: "सिम कार्ड या कॉल-फॉरवर्डिंग धोखाधड़ी",
      UPI: "UPI कलेक्ट रिक्वेस्ट धोखाधड़ी",
      FAKE_SITE: "नकली वेबसाइट या मिलता-जुलता लिंक",
      SEXTORTION: "वीडियो कॉल ब्लैकमेल",
      OTHER: "संभावित धोखाधड़ी",
      NONE: "धोखाधड़ी के स्पष्ट संकेत नहीं"
    },
    nextRisky: "वे आगे पैसे, OTP/PIN, कोई ऐप इंस्टॉल करने या इसे गुप्त रखने को कह सकते हैं। इनमें से कुछ न दें।",
    nextSafe: "अभी कोई संदिग्ध माँग नहीं मिली। यदि वे पैसे, OTP या गोपनीयता माँगें, तो फिर जाँचें।",
    sayRisky: "मैं खुद आधिकारिक नंबर पर कॉल करके जाँच करूँगा। नमस्ते।",
    saySafe: "मैं जाँच करके आपसे बात करता हूँ।",
    clarifier: {
      question: "क्या वे आपसे लिंक खोलने, बात गुप्त रखने, पैसे भेजने या OTP/PIN बताने को कह रहे हैं?",
      yes_verdict: "STOP",
      yes_note: "अभी रुकें। क्लिक न करें, पैसे न भेजें और न कोड बताएं—केवल आधिकारिक नंबर से जाँच करें।",
      no_verdict: "CAREFUL",
      no_note: "सावधान रहें। खुद ढूँढे हुए आधिकारिक नंबर या वेबसाइट से पुष्टि करें।"
    },
    unreadAudio: "अभी यह ऑडियो सुना नहीं जा सका। कृपया उन्होंने जो कहा वह लिखें या 3 सवालों के जवाब दें।",
    unreadImage: "अभी यह स्क्रीनशॉट पढ़ा नहीं जा सका। कृपया संदेश टाइप या पेस्ट करें।",
    steps: [
      "रुकें। पैसे न भेजें, लिंक न खोलें, न ही OTP बताएं।",
      "कॉल काट दें या जवाब देना बंद करें। परिवार में किसी भरोसेमंद को फोन करें।",
      "पैसे कट चुके हैं तो तुरंत 1930 पर कॉल करें। पहला घंटा बहुत अहम है।"
    ],
    safeSteps: ["अपना OTP या PIN किसी को न बताएं।", "अगर वे पैसे या गोपनीयता माँगें, तो यहाँ फिर जाँचें।"],
    never_do: "OTP, PIN या CVV कभी साझा न करें, और 'सेफ़ अकाउंट' में पैसे कभी न भेजें।"
  },
  bn: {
    STOP: "এটি একটি পরিচিত প্রতারণার সাথে মেলে। এখনই থামুন।",
    CAREFUL: "কিছু সতর্কতামূলক লক্ষণ দেখা যাচ্ছে। এখনই টাকা বা কোড দেবেন না।",
    LOOKS_SAFE: "স্পষ্ট প্রতারণার লক্ষণ মেলেনি, তবে সতর্ক থাকুন।",
    floorStop: "এতে গুরুতর সতর্কতা সংকেত রয়েছে। থামুন এবং কিছু শেয়ার করবেন না।",
    types: {
      DIGITAL_ARREST: "ডিজিটাল অ্যারেস্ট / ভুয়ো পুলিশ বা CBI",
      KYC_BANK: "KYC বা ব্যাংক অ্যাকাউন্ট প্রতারণা",
      COURIER: "কুরিয়ার বা পার্সেল প্রতারণা",
      JOB: "চাকরি বা অনলাইন টাস্ক প্রতারণা",
      INVESTMENT: "বিনিয়োগ বা ট্রেডিং প্রতারণা",
      FAMILY: "পারিবারিক জরুরি অবস্থা / ক্লোন করা কণ্ঠ প্রতারণা",
      PRIZE: "লটারি, পুরস্কার বা রিফান্ড প্রতারণা",
      BILL: "বিদ্যুৎ বা বিল প্রতারণা",
      REMOTE: "রিমোট অ্যাক্সেস / টেক সাপোর্ট প্রতারণা",
      SIM: "সিম কার্ড বা কল-ফরওয়ার্ডিং প্রতারণা",
      UPI: "UPI কালেক্ট রিকোয়েস্ট প্রতারণা",
      FAKE_SITE: "নকল ওয়েবসাইট বা ভুয়ো লিঙ্ক",
      SEXTORTION: "ভিডিও কল ব্ল্যাকমেল",
      OTHER: "সম্ভাব্য প্রতারণা",
      NONE: "প্রতারণার স্পষ্ট লক্ষণ নেই"
    },
    nextRisky: "তারা এরপর টাকা, OTP/PIN, কোনো অ্যাপ ইনস্টল করতে বা গোপন রাখতে বলবে। এর কোনোটি দেবেন না।",
    nextSafe: "এখনও সন্দেহজনক কিছু মেলেনি। টাকা, OTP বা গোপনীয়তা চাইলে আবার যাচাই করুন।",
    sayRisky: "আমি নিজেই অফিসিয়াল নম্বরে যোগাযোগ করে যাচাই করব। বিদায়।",
    saySafe: "আমি দেখে নিয়ে আপনাকে জানাচ্ছি।",
    clarifier: {
      question: "তারা কি আপনাকে লিঙ্কে ক্লিক করতে, গোপন রাখতে, টাকা দিতে বা কোড বলতে বলছেন?",
      yes_verdict: "STOP",
      yes_note: "এখনই থামুন। ক্লিক করবেন না, টাকা দেবেন না বা কোড বলবেন না—শুধু অফিসিয়াল নম্বরে যাচাই করুন।",
      no_verdict: "CAREFUL",
      no_note: "সতর্ক থাকুন। নিজে খুঁজে বের করা অফিসিয়াল নম্বর বা ওয়েবসাইটে যাচাই করুন।"
    },
    unreadAudio: "এই মুহূর্তে অডিওটি শোনা যায়নি। তারা কী বলেছে তা লিখুন বা ৩টি প্রশ্নের উত্তর দিন।",
    unreadImage: "এই মুহূর্তে স্ক্রিনশটটি পড়া যায়নি। অনুগ্রহ করে মেসেজটি লিখে দিন।",
    steps: [
      "থামুন। টাকা পাঠাবেন না, লিঙ্কে ক্লিক করবেন না বা OTP বলবেন না।",
      "কল কেটে দিন বা উত্তর দেওয়া বন্ধ করুন। বিশ্বস্ত কারও সাথে কথা বলুন।",
      "টাকা পাঠানো হয়ে থাকলে এখনই 1930-এ কল করুন।"
    ],
    safeSteps: ["কারও সাথে OTP বা PIN শেয়ার করবেন না।", "টাকা বা গোপনীয়তা চাইলে আবার এখানে যাচাই করুন।"],
    never_do: "কখনোই OTP, PIN বা CVV দেবেন না এবং 'সুরক্ষিত অ্যাকাউন্ট'-এ টাকা পাঠাবেন না।"
  },
  ta: {
    STOP: "இது அறியப்பட்ட மோசடியுடன் பொருந்துகிறது. இப்போதே நிறுத்துங்கள்.",
    CAREFUL: "சில எச்சரிக்கை அறிகுறிகள் உள்ளன. இப்போதைக்கு பணமோ குறியீடோ கொடுக்காதீர்கள்.",
    LOOKS_SAFE: "தெளிவான மோசடி அறிகுறிகள் இல்லை, ஆனாலும் கவனமாக இருங்கள்.",
    floorStop: "இதில் தீவிர எச்சரிக்கை அறிகுறி உள்ளது. நிறுத்துங்கள், எதையும் பகிராதீர்கள்.",
    types: {
      DIGITAL_ARREST: "டிஜிட்டல் அரெஸ்ட் / போலி போலீஸ் அல்லது CBI",
      KYC_BANK: "KYC அல்லது வங்கி கணக்கு மோசடி",
      COURIER: "கூரியர் அல்லது பார்சல் மோசடி",
      JOB: "வேலை அல்லது டாஸ்க் மோசடி",
      INVESTMENT: "முதலீடு அல்லது டிரேடிங் மோசடி",
      FAMILY: "குடும்ப அவசர நிலை / போலி குரல் மோசடி",
      PRIZE: "லாட்டரி, பரிசு அல்லது ரீஃபண்ட் மோசடி",
      BILL: "மின்சாரம் அல்லது பில் மோசடி",
      REMOTE: "ஸ்கிரீன் ஷேரிங் / டெக் சப்போர்ட் மோசடி",
      SIM: "சிம் கார்டு அல்லது கால் ஃபார்வர்டிங் மோசடி",
      UPI: "UPI கலெக்ட் ரிக்வெஸ்ட் மோசடி",
      FAKE_SITE: "போலி இணையதளம் அல்லது இணைப்பு",
      SEXTORTION: "வீடியோ கால் மிரட்டல்",
      OTHER: "சாத்தியமான மோசடி",
      NONE: "மோசடி அறிகுறிகள் இல்லை"
    },
    nextRisky: "அடுத்து பணம், OTP/PIN, ஆப் இன்ஸ்டால் செய்யவோ ரகசியமாக வைக்கவோ கேட்பார்கள். எதையும் கொடுக்காதீர்கள்.",
    nextSafe: "இதுவரை சந்தேகத்திற்கிடமானது இல்லை. பணம், OTP அல்லது ரகசியம் கேட்டால் மீண்டும் சரிபார்க்கவும்.",
    sayRisky: "நானே அதிகாரப்பூர்வ எண்ணில் அழைத்துச் சரிபார்க்கிறேன். வணக்கம்.",
    saySafe: "நான் சரிபார்த்துவிட்டுத் தெரிவிக்கிறேன்.",
    clarifier: {
      question: "இணைப்பைத் தொடவோ, ரகசியமாக வைக்கவோ, பணம் தரவோ அல்லது குறியீடு சொல்லவோ கேட்கிறார்களா?",
      yes_verdict: "STOP",
      yes_note: "இப்போதே நிறுத்துங்கள். தொடாதீர்கள், பணம் தராதீர்கள், குறியீடு சொல்லாதீர்கள்.",
      no_verdict: "CAREFUL",
      no_note: "கவனமாக இருங்கள். அதிகாரப்பூர்வ எண் அல்லது இணையதளத்தில் நீங்களே சரிபார்க்கவும்."
    },
    unreadAudio: "இந்த ஆடியோவை இப்போது கேட்க முடியவில்லை. அவர்கள் சொன்னதைத் தட்டச்சு செய்யவும் அல்லது 3 கேள்விகளுக்குப் பதிலளிக்கவும்.",
    unreadImage: "இந்த ஸ்கிரீன்ஷாட்டை இப்போது படிக்க முடியவில்லை. செய்தியைப் பேஸ்ட் செய்யவும்.",
    steps: [
      "நிறுத்துங்கள். பணம் அனுப்பாதீர்கள், இணைப்பைத் தொடாதீர்கள், OTP பகிராதீர்கள்.",
      "அழைப்பைத் துண்டித்து நம்பகமான குடும்பத்தினரை அழையுங்கள்.",
      "பணம் அனுப்பிவிட்டால் உடனே 1930 எண்ணை அழையுங்கள்."
    ],
    safeSteps: ["யாருடனும் OTP அல்லது PIN பகிராதீர்கள்.", "பணம் அல்லது ரகசியம் கேட்டால் இங்கே மீண்டும் சரிபார்க்கவும்."],
    never_do: "OTP, PIN அல்லது CVV எப்போதும் பகிராதீர்கள்; 'பாதுகாப்பான கணக்கிற்கு' பணம் அனுப்பாதீர்கள்."
  },
  kn: {
    STOP: "ಇದು ಪರಿಚಿತ ವಂಚನೆಯಂತೆ ಕಾಣುತ್ತಿದೆ. ಈಗಲೇ ನಿಲ್ಲಿಸಿ.",
    CAREFUL: "ಕೆಲವು ಎಚ್ಚರಿಕೆಯ ಲಕ್ಷಣಗಳಿವೆ. ಈಗಲೇ ಹಣ ಅಥವಾ ಕೋಡ್ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.",
    LOOKS_SAFE: "ಸ್ಪಷ್ಟ ವಂಚನೆ ಲಕ್ಷಣಗಳಿಲ್ಲ, ಆದರೂ ಎಚ್ಚರದಿಂದಿರಿ.",
    floorStop: "ಇದರಲ್ಲಿ ಗಂಭೀರ ಎಚ್ಚರಿಕೆ ಸೂಚನೆ ಇದೆ. ನಿಲ್ಲಿಸಿ ಮತ್ತು ಏನನ್ನೂ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.",
    types: {
      DIGITAL_ARREST: "ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್ / ನಕಲಿ ಪೊಲೀಸ್ ಅಥವಾ CBI",
      KYC_BANK: "KYC ಅಥವಾ ಬ್ಯಾಂಕ್ ಖಾತೆ ವಂಚನೆ",
      COURIER: "ಕೊರಿಯರ್ ಅಥವಾ ಪಾರ್ಸೆಲ್ ವಂಚನೆ",
      JOB: "ಉದ್ಯೋಗ ಅಥವಾ ಟಾಸ್ಕ್ ವಂಚನೆ",
      INVESTMENT: "ಹೂಡಿಕೆ ಅಥವಾ ಟ್ರೇಡಿಂಗ್ ವಂಚನೆ",
      FAMILY: "ಕುಟುಂಬ ತುರ್ತು / ಕ್ಲೋನ್ ಧ್ವನಿ ವಂಚನೆ",
      PRIZE: "ಲಾಟರಿ, ಬಹುಮಾನ ಅಥವಾ ರೀಫಂಡ್ ವಂಚನೆ",
      BILL: "ವಿದ್ಯುತ್ ಅಥವಾ ಬಿಲ್ ವಂಚನೆ",
      REMOTE: "ರಿಮೋಟ್ ಆಕ್ಸೆಸ್ / ಟೆಕ್ ಸಪೋರ್ಟ್ ವಂಚನೆ",
      SIM: "ಸಿಮ್ ಕಾರ್ಡ್ ಅಥವಾ ಕಾಲ್ ಫಾರ್ವರ್ಡಿಂಗ್ ವಂಚನೆ",
      UPI: "UPI ಕಲೆಕ್ಟ್ ವಿನಂತಿ ವಂಚನೆ",
      FAKE_SITE: "ನಕಲಿ ವೆಬ್‌ಸೈಟ್ ಅಥವಾ ಲಿಂಕ್",
      SEXTORTION: "ವೀಡಿಯೊ ಕರೆ ಬ್ಲ್ಯಾಕ್‌ಮೇಲ್",
      OTHER: "ಸಂಭಾವ್ಯ ವಂಚನೆ",
      NONE: "ವಂಚನೆಯ ಸ್ಪಷ್ಟ ಲಕ್ಷಣಗಳಿಲ್ಲ"
    },
    nextRisky: "ಅವರು ಮುಂದೆ ಹಣ, OTP/PIN, ಆ್ಯಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಅಥವಾ ರಹಸ್ಯವಾಗಿಡಲು ಕೇಳಬಹುದು. ಯಾವುದನ್ನೂ ಕೊಡಬೇಡಿ.",
    nextSafe: "ಇನ್ನೂ ಅನುಮಾನಾಸ್ಪದ ಏನೂ ಕಂಡುಬಂದಿಲ್ಲ. ಹಣ, OTP ಅಥವಾ ರಹಸ್ಯ ಕೇಳಿದರೆ ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.",
    sayRisky: "ನಾನೇ ಅಧಿಕೃತ ಸಂಖ್ಯೆಗೆ ಕರೆ ಮಾಡಿ ಪರಿಶೀಲಿಸುತ್ತೇನೆ. ನಮಸ್ಕಾರ.",
    saySafe: "ನಾನು ಪರಿಶೀಲಿಸಿ ನಿಮಗೆ ತಿಳಿಸುತ್ತೇನೆ.",
    clarifier: {
      question: "ಲಿಂಕ್ ಒತ್ತಲು, ರಹಸ್ಯವಾಗಿಡಲು, ಹಣ ಕಳುಹಿಸಲು ಅಥವಾ ಕೋಡ್ ಹೇಳಲು ಕೇಳುತ್ತಿದ್ದಾರಾ?",
      yes_verdict: "STOP",
      yes_note: "ಈಗಲೇ ನಿಲ್ಲಿಸಿ. ಒತ್ತಬೇಡಿ, ಹಣ ಕಳುಹಿಸಬೇಡಿ, ಕೋಡ್ ಹೇಳಬೇಡಿ—ಅಧಿಕೃತ ಸಂಖ್ಯೆಯಿಂದ ಮಾತ್ರ ಪರಿಶೀಲಿಸಿ.",
      no_verdict: "CAREFUL",
      no_note: "ಎಚ್ಚರದಿಂದಿರಿ. ನೀವೇ ಹುಡುಕಿದ ಅಧಿಕೃತ ಸಂಖ್ಯೆ ಅಥವಾ ವೆಬ್‌ಸೈಟ್‌ನಲ್ಲಿ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ."
    },
    unreadAudio: "ಈಗ ಈ ಆಡಿಯೋವನ್ನು ಕೇಳಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಅವರು ಹೇಳಿದ್ದನ್ನು ಟೈಪ್ ಮಾಡಿ ಅಥವಾ 3 ಪ್ರಶ್ನೆಗಳಿಗೆ ಉತ್ತರಿಸಿ.",
    unreadImage: "ಈಗ ಈ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಸಂದೇಶವನ್ನು ಟೈಪ್ ಮಾಡಿ.",
    steps: [
      "ನಿಲ್ಲಿಸಿ. ಹಣ ಕಳುಹಿಸಬೇಡಿ, ಲಿಂಕ್ ಒತ್ತಬೇಡಿ, OTP ಹೇಳಬೇಡಿ.",
      "ಕರೆ ಕತ್ತರಿಸಿ ಕುಟುಂಬದವರೊಂದಿಗೆ ಮಾತನಾಡಿ.",
      "ಹಣ ಕಳುಹಿಸಿದ್ದರೆ ತಕ್ಷಣ 1930ಕ್ಕೆ ಕರೆ ಮಾಡಿ."
    ],
    safeSteps: ["ಯಾರೊಂದಿಗೂ OTP ಅಥವಾ PIN ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.", "ಹಣ ಅಥವಾ ರಹಸ್ಯ ಕೇಳಿದರೆ ಮತ್ತೊಮ್ಮೆ ಇಲ್ಲಿ ಪರಿಶೀಲಿಸಿ."],
    never_do: "OTP, PIN ಅಥವಾ CVV ಎಂದಿಗೂ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ; 'ಸುರಕ್ಷಿತ ಖಾತೆ'ಗೆ ಹಣ ಕಳುಹಿಸಬೇಡಿ."
  },
  te: {
    STOP: "ఇది తెలిసిన మోసంలా కనిపిస్తోంది. ఇప్పుడే ఆపండి.",
    CAREFUL: "కొన్ని హెచ్చరిక సంకేతాలు ఉన్నాయి. ఇప్పుడే డబ్బు లేదా కోడ్ పంపకండి.",
    LOOKS_SAFE: "స్పష్టమైన మోసం సంకేతాలు లేవు, కానీ జాగ్రత్తగా ఉండండి.",
    floorStop: "ఇందులో తీవ్రమైన హెచ్చరిక సంకేతం ఉంది. ఆపండి, ఏదీ పంచుకోకండి.",
    types: {
      DIGITAL_ARREST: "డిజిటల్ అరెస్ట్ / నకిలీ పోలీసు లేదా CBI",
      KYC_BANK: "KYC లేదా బ్యాంకు ఖాతా మోసం",
      COURIER: "కొరియర్ లేదా పార్శిల్ మోసం",
      JOB: "ఉద్యోగం లేదా టాస్క్ ఆఫర్ మోసం",
      INVESTMENT: "పెట్టుబడి లేదా ట్రేడింగ్ మోసం",
      FAMILY: "కుటుంబ అత్యవసర / క్లోన్ వాయిస్ మోసం",
      PRIZE: "లాటరీ, బహుమతి లేదా రిఫండ్ మోసం",
      BILL: "విద్యుత్ లేదా బిల్ మోసం",
      REMOTE: "రిమోట్ యాక్సెస్ / టెక్ సపోర్ట్ మోసం",
      SIM: "సిమ్ కార్డ్ లేదా కాల్ ఫార్వార్డింగ్ మోసం",
      UPI: "UPI కలెక్ట్ రిక్వెస్ట్ మోసం",
      FAKE_SITE: "నకిలీ వెబ్‌సైట్ లేదా లింక్",
      SEXTORTION: "వీడియో కాల్ బ్లాక్‌మెయిల్",
      OTHER: "అనుమానాస్పద మోసం",
      NONE: "స్పష్టమైన మోసం సంకేతాలు లేవు"
    },
    nextRisky: "వారు తర్వాత డబ్బు, OTP/PIN, యాప్ ఇన్‌స్టాల్ చేయమని లేదా రహస్యంగా ఉంచమని అడగవచ్చు. వేటినీ ఇవ్వకండి.",
    nextSafe: "ఇంకా అనుమానాస్పద సంకేతాలు లేవు. డబ్బు, OTP లేదా రహస్యం అడిగితే మళ్లీ తనిఖీ చేయండి.",
    sayRisky: "నేనే స్వయంగా అధికారిక నంబర్‌కు కాల్ చేసి తనిఖీ చేస్తాను. నమస్కారం.",
    saySafe: "నేను చూసి మీకు తిరిగి చెబుతాను.",
    clarifier: {
      question: "లింక్ నొక్కమని, రహస్యంగా ఉంచమని, డబ్బు పంపమని లేదా కోడ్ చెప్పమని అడుగుతున్నారా?",
      yes_verdict: "STOP",
      yes_note: "ఇప్పుడే ఆపండి. క్లిక్ చేయకండి, డబ్బు పంపకండి, కోడ్ చెప్పకండి—అధికారిక నంబర్‌తోనే చూడండి.",
      no_verdict: "CAREFUL",
      no_note: "జాగ్రత్తగా ఉండండి. మీరే చూసిన అధికారిక నంబర్ లేదా సైట్‌లో నిర్ధారించుకోండి."
    },
    unreadAudio: "ఇప్పుడు ఈ ఆడియోను వినలేకపోయాము. వారు చెప్పినది టైప్ చేయండి లేదా 3 ప్రశ్నలకు సమాధానం ఇవ్వండి.",
    unreadImage: "ఇప్పుడు ఈ స్క్రీన్‌షాట్ చదవలేకపోయాము. దయచేసి సందేశాన్ని టైప్ చేయండి.",
    steps: [
      "ఆపండి. డబ్బు పంపకండి, లింక్ నొక్కకండి, OTP చెప్పకండి.",
      "కాల్ కట్ చేసి నమ్మకమైన కుటుంబ సభ్యులకు ఫోన్ చేయండి.",
      "ఇప్పటికే డబ్బు పంపితే వెంటనే 1930కి కాల్ చేయండి."
    ],
    safeSteps: ["ఎవరితోనూ OTP లేదా PIN పంచుకోకండి.", "డబ్బు లేదా రహస్యం అడిగితే మళ్ళీ ఇక్కడ తనిఖీ చేయండి."],
    never_do: "OTP, PIN లేదా CVV ఎప్పుడూ చెప్పకండి; 'సురక్షిత ఖాతా'కు డబ్బు పంపకండి."
  }
};

const REGIONAL_PLAYBOOKS = {
  hi: {
    DIGITAL_ARREST: { next_move: "वे कहेंगे कि पैसे 'सेफ़ RBI अकाउंट' में डालें और वीडियो कॉल पर बने रहें।", say_this: "मैं खुद नज़दीकी पुलिस थाने जाकर बात करूँगा। अभी कॉल काट रहा हूँ।" },
    KYC_BANK: { next_move: "वे लिंक खोलने या फ़ोन पर आया OTP बताने को कहेंगे, जिससे खाता खाली हो जाता है।", say_this: "मैं खुद बैंक शाखा जाकर जाँच करूँगा। कोई OTP नहीं दूँगा।" },
    COURIER: { next_move: "वे नकली पुलिस या कस्टम अधिकारी से जोड़कर नाम हटाने के लिए पैसे माँगेंगे।", say_this: "मैंने कोई पार्सल नहीं भेजा। मैं आधिकारिक कूरियर नंबर से खुद जाँच करूँगा।" },
    JOB: { next_move: "शुरू में थोड़ा पैसा देकर फिर 'टास्क अनलॉक' करने के लिए बड़ी रकम माँगेंगे।", say_this: "मैं नौकरी के लिए कोई फ़ीस नहीं दूँगा। कृपया दोबारा संपर्क न करें।" },
    INVESTMENT: { next_move: "ऐप में नकली मुनाफ़ा दिखाकर निकालने से पहले टैक्स या और पैसे माँगेंगे।", say_this: "मैं केवल अपने पंजीकृत ब्रोकर के ज़रिये निवेश करता हूँ। मुझे रुचि नहीं है।" },
    FAMILY: { next_move: "वे किसी और से बात करने से पहले तुरंत UPI से पैसे भेजने का दबाव डालेंगे।", say_this: "मैं दो मिनट में आपके पुराने सेव नंबर पर वापस कॉल कर रहा हूँ।" },
    PRIZE: { next_move: "इनाम देने से पहले 'प्रोसेसिंग फ़ीस' या 'टैक्स' भेजने को कहेंगे।", say_this: "मैंने किसी लॉटरी में हिस्सा नहीं लिया। मैं कोई पैसा नहीं दूँगा।" },
    BILL: { next_move: "वे बिल अपडेट करने के बहाने फ़ोन नंबर पर कॉल या ऐप इंस्टॉल कराकर खाता खोलेंगे।", say_this: "मैं अपना बिजली बिल केवल आधिकारिक ऐप या दफ़्तर में भरूँगा।" },
    REMOTE: { next_move: "ऐप इंस्टॉल होते ही वे आपके सामने ही फ़ोन और बैंक ऐप से पैसे निकाल लेंगे।", say_this: "मैं कोई स्क्रीन-शेयरिंग ऐप इंस्टॉल नहीं करूँगा। मैं कॉल काट रहा हूँ।" },
    SIM: { next_move: "वे *401* जैसा कोड डायल कराके आपके सारे कॉल और OTP अपने फ़ोन पर मोड़ लेंगे।", say_this: "मैं खुद अपने टेलीकॉम स्टोर जाऊँगा। कोई कोड डायल नहीं करूँगा।" },
    UPI: { next_move: "पहली कोशिश फेल बताकर वे बार-बार UPI कलेक्ट या PIN डालने को कहेंगे।", say_this: "पैसे पाने के लिए मैं कोई रिक्वेस्ट मंज़ूर या PIN दर्ज नहीं करता। मैं मना कर रहा हूँ।" },
    FAKE_SITE: { next_move: "लिंक खोलने पर कार्ड विवरण, नेटबैंकिंग पासवर्ड या OTP माँगकर खाता खाली करेंगे।", say_this: "मैं यह लिंक नहीं खोलूँगा। मैं केवल बैंक की असली वेबसाइट या ऐप खोलूँगा।" },
    SEXTORTION: { next_move: "एक बार पैसे देने पर वे और ज़्यादा पैसों की माँग करते रहेंगे।", say_this: "मैं कोई पैसा नहीं दूँगा। मैं साइबर पुलिस में शिकायत कर रहा हूँ।" }
  },
  bn: {
    DIGITAL_ARREST: { next_move: "তারা 'সুরক্ষিত RBI অ্যাকাউন্ট'-এ টাকা পাঠাতে বলবে এবং ভিডিও কলে থাকতে চাপ দেবে।", say_this: "আমি নিজেই কাছের থানায় গিয়ে কথা বলব। এখন কল রাখছি।" },
    KYC_BANK: { next_move: "তারা লিঙ্কে ক্লিক করতে বা ফোনের OTP বলতে বলবে, যা অ্যাকাউন্ট খালি করে দেয়।", say_this: "আমি নিজে ব্যাংকের শাখায় গিয়ে দেখব। কোনো OTP দেব না।" },
    COURIER: { next_move: "ভুয়ো পুলিশ বা কাস্টমসের সাথে কথা বলিয়ে মামলা মেটানোর নামে টাকা চাইবে।", say_this: "আমি কোনো পার্সেল পাঠাইনি। অফিসিয়াল কুরিয়ার নম্বরে নিজেই খোঁজ নেব।" },
    JOB: { next_move: "প্রথমে সামান্য টাকা দিয়ে পরে 'টাস্ক আনলক' করতে বড় অঙ্কের টাকা চাইবে।", say_this: "চাকরির জন্য আমি কোনো ফি দেব না। আর যোগাযোগ করবেন না।" },
    INVESTMENT: { next_move: "অ্যাপে ভুয়ো লাভ দেখিয়ে টাকা তোলার আগে ট্যাক্স বা আরও টাকা চাইবে।", say_this: "আমি কেবল অনুমোদিত ব্রোকারের মাধ্যমে বিনিয়োগ করি। আমার আগ্রহ নেই।" },
    FAMILY: { next_move: "অন্য কাউকে জিজ্ঞেস করার আগেই তাড়াতাড়ি UPI-এ টাকা পাঠাতে চাপ দেবে।", say_this: "আমি দুই মিনিট পর আপনার আগের সেভ করা নম্বরে কল করছি।" },
    PRIZE: { next_move: "পুরস্কার দেওয়ার আগে 'প্রসেসিং ফি' বা 'ট্যাক্স' পাঠাতে বলবে।", say_this: "আমি কোনো লটারিতে অংশ নিইনি। কোনো টাকা দেব না।" },
    BILL: { next_move: "বিল আপডেটের নামে কল করতে বা অ্যাপ ইনস্টল করিয়ে ফোনের নিয়ন্ত্রণ নেবে।", say_this: "আমি শুধু অফিসিয়াল বিদ্যুৎ অ্যাপ বা অফিসেই বিল দেব।" },
    REMOTE: { next_move: "অ্যাপ ইনস্টল হলেই তারা আপনার চোখের সামনে ব্যাংক অ্যাপ থেকে টাকা সরাবে।", say_this: "আমি কোনো স্ক্রিন-শেয়ারিং অ্যাপ ইনস্টল করব না। কল কাটছি।" },
    SIM: { next_move: "*401*-এর মতো কোড ডায়াল করিয়ে আপনার সব কল ও OTP নিজেদের ফোনে নেবে।", say_this: "আমি নিজে টেলিকম অফিসে যাব। কোনো কোড ডায়াল করব না।" },
    UPI: { next_move: "প্রথমবার ব্যর্থ হয়েছে বলে আবার UPI রিকোয়েস্ট বা PIN দিতে বলবে।", say_this: "টাকা পাওয়ার জন্য আমি কখনো PIN দিই না বা রিকোয়েস্ট অনুমোদন করি না।" },
    FAKE_SITE: { next_move: "নকল পাতায় কার্ডের তথ্য, পাসওয়ার্ড বা OTP নিয়ে অ্যাকাউন্ট খালি করবে।", say_this: "আমি এই লিঙ্ক খুলব না। শুধু ব্যাংকের আসল অ্যাপ ব্যবহার করব।" },
    SEXTORTION: { next_move: "একবার টাকা দিলে তারা ভয় দেখিয়ে বারবার আরও টাকা চাইবে।", say_this: "আমি কোনো টাকা দেব না। সাইবার পুলিশে অভিযোগ জানাচ্ছি।" }
  },
  ta: {
    DIGITAL_ARREST: { next_move: "பணத்தை 'பாதுகாப்பான RBI கணக்கிற்கு' மாற்றச் சொல்லி வீடியோ அழைப்பில் இருக்க வைப்பார்கள்.", say_this: "நானே அருகிலுள்ள காவல் நிலையத்தில் நேரில் பேசுகிறேன். அழைப்பைத் துண்டிக்கிறேன்." },
    KYC_BANK: { next_move: "இணைப்பைத் தொடவோ அல்லது போனில் வந்த OTP எண்ணைச் சொல்லவோ கேட்பார்கள்.", say_this: "நானே வங்கிக் கிளைக்குச் சென்று சரிபார்க்கிறேன். எந்த OTP-யும் சொல்லமாட்டேன்." },
    COURIER: { next_move: "போலி போலீஸ் அல்லது கஸ்டம்ஸ் அதிகாரியுடன் இணைத்துப் பெயரை நீக்கப் பணம் கேட்பார்கள்.", say_this: "நான் எந்தப் பார்சலும் அனுப்பவில்லை. அதிகாரப்பூர்வ கூரியர் எண்ணில் விசாரிக்கிறேன்." },
    JOB: { next_move: "முதலில் சிறிய தொகை தந்து, பிறகு டாஸ்க் திறக்க அதிகப் பணம் கட்டச் சொல்வார்கள்.", say_this: "வேலைக்காக நான் எந்தக் கட்டணமும் செலுத்தமாட்டேன். மீண்டும் அழைக்காதீர்கள்." },
    INVESTMENT: { next_move: "செயலியில் போலி லாபம் காட்டி, பணம் எடுக்க வரி அல்லது கூடுதல் பணம் கேட்பார்கள்.", say_this: "பதிவுசெய்யப்பட்ட தரகர் வழியாக மட்டுமே முதலீடு செய்வேன். எனக்கு விருப்பமில்லை." },
    FAMILY: { next_move: "யாரிடமும் பேசும் முன் உடனே UPI மூலம் பணம் அனுப்ப அழுத்தம் கொடுப்பார்கள்.", say_this: "உங்கள் பழைய சேமித்த எண்ணிற்கு இரண்டு நிமிடத்தில் அழைக்கிறேன்." },
    PRIZE: { next_move: "பரிசுத் தொகை கிடைக்க 'செயலாக்கக் கட்டணம்' அல்லது 'வரி' கட்டச் சொல்வார்கள்.", say_this: "நான் எந்தப் போட்டியிலும் கலந்துகொள்ளவில்லை. பணம் தரமாட்டேன்." },
    BILL: { next_move: "பில் அப்டேட் செய்ய ஆப் இன்ஸ்டால் செய்யச் சொல்லி போனைக் கட்டுப்பாட்டில் எடுப்பார்கள்.", say_this: "அதிகாரப்பூர்வ மின்வாரிய செயலி அல்லது அலுவலகத்தில் மட்டுமே பில் கட்டுவேன்." },
    REMOTE: { next_move: "ஆப் இன்ஸ்டால் செய்தவுடன் உங்கள் வங்கி செயலியிலிருந்து பணத்தை எடுப்பார்கள்.", say_this: "நான் எந்த ஸ்கிரீன் ஷேரிங் ஆப்பும் போடமாட்டேன். அழைப்பை முடிக்கிறேன்." },
    SIM: { next_move: "*401* போன்ற குறியீட்டை டயல் செய்யச் சொல்லி உங்கள் அழைப்புகளையும் OTP-யையும் திருடுவார்கள்.", say_this: "நானே தொலைத்தொடர்பு கடைக்குச் செல்கிறேன். எந்தக் குறியீடும் டயல் செய்யமாட்டேன்." },
    UPI: { next_move: "முதல் கோரிக்கை தோல்வி எனச் சொல்லி மீண்டும் UPI PIN போடக் கேட்பார்கள்.", say_this: "பணம் பெற நான் ஒருபோதும் PIN போடமாட்டேன். இதை நிராகரிக்கிறேன்." },
    FAKE_SITE: { next_move: "போலி பக்கத்தில் கார்டு விவரம், பாஸ்வேர்ட் அல்லது OTP கேட்டுப் பணத்தை எடுப்பார்கள்.", say_this: "இந்த இணைப்பைத் திறக்கமாட்டேன். வங்கியின் அதிகாரப்பூர்வ செயலியைப் பயன்படுத்துவேன்." },
    SEXTORTION: { next_move: "ஒருமுறை பணம் கொடுத்தால், தொடர்ந்து மிரட்டி மேலும் பணம் கேட்பார்கள்.", say_this: "நான் பணம் தரமாட்டேன். சைபர் காவல்துறையில் புகார் அளிக்கிறேன்." }
  },
  kn: {
    DIGITAL_ARREST: { next_move: "ಹಣವನ್ನು 'ಸುರಕ್ಷಿತ RBI ಖಾತೆ'ಗೆ ವರ್ಗಾಯಿಸಲು ಹೇಳಿ ವೀಡಿಯೊ ಕರೆಯಲ್ಲಿಯೇ ಇರಿಸಿಕೊಳ್ಳುತ್ತಾರೆ.", say_this: "ನಾನೇ ಹತ್ತಿರದ ಪೊಲೀಸ್ ಠಾಣೆಗೆ ಹೋಗಿ ಮಾತನಾಡುತ್ತೇನೆ. ಕರೆ ಕತ್ತರಿಸುತ್ತಿದ್ದೇನೆ." },
    KYC_BANK: { next_move: "ಲಿಂಕ್ ಒತ್ತಲು ಅಥವಾ ಫೋನ್‌ಗೆ ಬಂದ OTP ಹೇಳಲು ಕೇಳಿ ಖಾತೆಯನ್ನು ಖಾಲಿ ಮಾಡುತ್ತಾರೆ.", say_this: "ನಾನೇ ಬ್ಯಾಂಕ್ ಶಾಖೆಗೆ ಹೋಗಿ ಪರಿಶೀಲಿಸುತ್ತೇನೆ. ಯಾವುದೇ OTP ಹೇಳುವುದಿಲ್ಲ." },
    COURIER: { next_move: "ನಕಲಿ ಪೊಲೀಸ್ ಅಥವಾ ಕಸ್ಟಮ್ಸ್ ಅಧಿಕಾರಿಗೆ ಕರೆ ಜೋಡಿಸಿ ಹಣ ಬೇಡುತ್ತಾರೆ.", say_this: "ನಾನು ಯಾವುದೇ ಪಾರ್ಸೆಲ್ ಕಳುಹಿಸಿಲ್ಲ. ಅಧಿಕೃತ ಕೊರಿಯರ್ ಸಂಖ್ಯೆಯಲ್ಲಿ ಪರಿಶೀಲಿಸುತ್ತೇನೆ." },
    JOB: { next_move: "ಮೊದಲು ಸ್ವಲ್ಪ ಹಣ ನೀಡಿ, ನಂತರ ಟಾಸ್ಕ್ ತೆರೆಯಲು ದೊಡ್ಡ ಮೊತ್ತ ಕೇಳುತ್ತಾರೆ.", say_this: "ಕೆಲಸಕ್ಕಾಗಿ ನಾನು ಯಾವುದೇ ಶುಲ್ಕ ಕಟ್ಟುವುದಿಲ್ಲ. ಮತ್ತೆ ಕರೆ ಮಾಡಬೇಡಿ." },
    INVESTMENT: { next_move: "ಆ್ಯಪ್‌ನಲ್ಲಿ ನಕಲಿ ಲಾಭ ತೋರಿಸಿ, ಹಣ ತೆಗೆಯಲು ತೆರಿಗೆ ಅಥವಾ ಹೆಚ್ಚು ಹಣ ಕೇಳುತ್ತಾರೆ.", say_this: "ನಾನು ನೋಂದಾಯಿತ ಬ್ರೋಕರ್ ಮೂಲಕ ಮಾತ್ರ ಹೂಡಿಕೆ ಮಾಡುತ್ತೇನೆ. ನನಗೆ ಆಸಕ್ತಿ ಇಲ್ಲ." },
    FAMILY: { next_move: "ಬೇರೆಯವರೊಂದಿಗೆ ಮಾತನಾಡುವ ಮೊದಲೇ ತಕ್ಷಣ UPI ಮೂಲಕ ಹಣ ಕಳುಹಿಸಲು ಒತ್ತಡ ಹಾಕುತ್ತಾರೆ.", say_this: "ನಿಮ್ಮ ಹಳೆಯ ಸೇವ್ ಮಾಡಿದ ಸಂಖ್ಯೆಗೆ ಎರಡು ನಿಮಿಷದಲ್ಲಿ ವಾಪಸ್ ಕರೆ ಮಾಡುತ್ತೇನೆ." },
    PRIZE: { next_move: "ಬಹುಮಾನ ಪಡೆಯುವ ಮೊದಲು 'ಪ್ರೊಸೆಸಿಂಗ್ ಫೀಸ್' ಅಥವಾ 'ತೆರಿಗೆ' ಕಳುಹಿಸಲು ಹೇಳುತ್ತಾರೆ.", say_this: "ನಾನು ಯಾವುದೇ ಲಾಟರಿಯಲ್ಲಿ ಭಾಗವಹಿಸಿಲ್ಲ. ಹಣ ಕೊಡುವುದಿಲ್ಲ." },
    BILL: { next_move: "ಬಿಲ್ ಸರಿಪಡಿಸುವ ನೆಪದಲ್ಲಿ ಆ್ಯಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿಸಿ ಫೋನ್ ನಿಯಂತ್ರಣ ತೆಗೆದುಕೊಳ್ಳುತ್ತಾರೆ.", say_this: "ಅಧಿಕೃತ ವಿದ್ಯುತ್ ಮಂಡಳಿ ಆ್ಯಪ್ ಅಥವಾ ಕಚೇರಿಯಲ್ಲಿಯೇ ಬಿಲ್ ಕಟ್ಟುತ್ತೇನೆ." },
    REMOTE: { next_move: "ಆ್ಯಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಆದ ತಕ್ಷಣ ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಆ್ಯಪ್‌ಗಳಿಂದ ಹಣ ವರ್ಗಾಯಿಸಿಕೊಳ್ಳುತ್ತಾರೆ.", say_this: "ನಾನು ಯಾವುದೇ ಸ್ಕ್ರೀನ್ ಶೇರಿಂಗ್ ಆ್ಯಪ್ ಹಾಕಿಕೊಳ್ಳುವುದಿಲ್ಲ. ಕರೆ ಕತ್ತರಿಸುತ್ತೇನೆ." },
    SIM: { next_move: "*401* ರೀತಿಯ ಕೋಡ್ ಡಯಲ್ ಮಾಡಿಸಿ ನಿಮ್ಮ ಕರೆಗಳು ಮತ್ತು OTP ಗಳನ್ನು ಕದಿಯುತ್ತಾರೆ.", say_this: "ನಾನೇ ಟೆಲಿಕಾಂ ಅಂಗಡಿಗೆ ಹೋಗುತ್ತೇನೆ. ಯಾವುದೇ ಕೋಡ್ ಡಯಲ್ ಮಾಡುವುದಿಲ್ಲ." },
    UPI: { next_move: "ಮೊದಲ ಪ್ರಯತ್ನ ವಿಫಲವಾಯಿತು ಎಂದು ಹೇಳಿ ಮತ್ತೆ UPI PIN ಹಾಕಲು ಕೇಳುತ್ತಾರೆ.", say_this: "ಹಣ ಪಡೆಯಲು ನಾನು ಎಂದಿಗೂ PIN ಹಾಕುವುದಿಲ್ಲ. ಇದನ್ನು ತಿರಸ್ಕರಿಸುತ್ತಿದ್ದೇನೆ." },
    FAKE_SITE: { next_move: "ನಕಲಿ ಪುಟದಲ್ಲಿ ಕಾರ್ಡ್ ವಿವರ, ಪಾಸ್‌ವರ್ಡ್ ಅಥವಾ OTP ಕೇಳಿ ಹಣ ದೋಚುತ್ತಾರೆ.", say_this: "ಈ ಲಿಂಕ್ ತೆರೆಯುವುದಿಲ್ಲ. ಬ್ಯಾಂಕಿನ ಅಧಿಕೃತ ಆ್ಯಪ್ ಬಳಸುತ್ತೇನೆ." },
    SEXTORTION: { next_move: "ಒಮ್ಮೆ ಹಣ ಕೊಟ್ಟರೆ ಮತ್ತೆ ಮತ್ತೆ ಬೆದರಿಸಿ ಹೆಚ್ಚು ಹಣ ಕೇಳುತ್ತಾರೆ.", say_this: "ನಾನು ಹಣ ಕೊಡುವುದಿಲ್ಲ. ಸೈಬರ್ ಪೊಲೀಸರಿಗೆ ದೂರು ನೀಡುತ್ತಿದ್ದೇನೆ." }
  },
  te: {
    DIGITAL_ARREST: { next_move: "డబ్బును 'సురక్షిత RBI ఖాతా'కు పంపమని చెప్పి వీడియో కాల్‌లోనే ఉంచుతారు.", say_this: "నేనే దగ్గరలోని పోలీస్ స్టేషన్‌కు వెళ్లి మాట్లాడుతాను. కాల్ కట్ చేస్తున్నాను." },
    KYC_BANK: { next_move: "లింక్ నొక్కమని లేదా ఫోన్‌కు వచ్చిన OTP చెప్పమని అడిగి ఖాతా ఖాళీ చేస్తారు.", say_this: "నేనే బ్యాంకు బ్రాంచ్‌కు వెళ్లి చూసుకుంటాను. ఎలాంటి OTP చెప్పను." },
    COURIER: { next_move: "నకిలీ పోలీసు లేదా కస్టమ్స్ అధికారికి కాల్ కలిపి కేసు పేరుతో డబ్బు అడుగుతారు.", say_this: "నేను ఏ పార్శిల్ పంపలేదు. అధికారిక కొరియర్ నంబర్‌లో నేనే కనుక్కుంటాను." },
    JOB: { next_move: "మొదట కొంచెం డబ్బు ఇచ్చి, తర్వాత టాస్క్ కోసం పెద్ద మొత్తం కట్టమంటారు.", say_this: "ఉద్యోగం కోసం నేను ఎలాంటి ఫీజు కట్టను. దయచేసి మళ్లీ సంప్రదించకండి." },
    INVESTMENT: { next_move: "యాప్‌లో నకిలీ లాభాలు చూపించి, డబ్బు తీయడానికి పన్ను లేదా ఇంకా డబ్బు అడుగుతారు.", say_this: "నేను నమోదిత బ్రోకర్ ద్వారా మాత్రమే పెట్టుబడి పెడతాను. నాకు ఆసక్తి లేదు." },
    FAMILY: { next_move: "ఎవరితోనూ మాట్లాడకముందే వెంటనే UPI ద్వారా డబ్బు పంపమని ఒత్తిడి చేస్తారు.", say_this: "మీ పాత సేవ్ చేసిన నంబర్‌కు రెండు నిమిషాల్లో తిరిగి కాల్ చేస్తాను." },
    PRIZE: { next_move: "బహుమతి రావడానికి ముందు 'ప్రాసెసింగ్ ఫీజు' లేదా 'పన్ను' పంపమంటారు.", say_this: "నేను ఏ లాటరీలోనూ పాల్గొనలేదు. డబ్బు చెల్లించను." },
    BILL: { next_move: "బిల్ అప్‌డేట్ పేరుతో యాప్ ఇన్‌స్టాల్ చేయించి ఫోన్ నియంత్రణ తీసుకుంటారు.", say_this: "అధికారిక విద్యుత్ యాప్ లేదా కార్యాలయంలోనే బిల్లు కడతాను." },
    REMOTE: { next_move: "యాప్ ఇన్‌స్టాల్ కాగానే మీ బ్యాంక్ యాప్‌ల నుండి డబ్బు దోచేస్తారు.", say_this: "నేను ఎలాంటి స్క్రీన్ షేరింగ్ యాప్ వేసుకోను. కాల్ కట్ చేస్తున్నాను." },
    SIM: { next_move: "*401* వంటి కోడ్ డయల్ చేయించి మీ కాల్స్ మరియు OTP లను దొంగిలిస్తారు.", say_this: "నేనే టెలికాం స్టోర్‌కు వెళ్తాను. ఏ కోడ్ డయల్ చేయను." },
    UPI: { next_move: "మొదటి ప్రయత్నం ఫెయిల్ అయిందని చెప్పి మళ్లీ UPI PIN ఎంటర్ చేయమంటారు.", say_this: "డబ్బు రావడానికి నేను ఎప్పుడూ PIN నొక్కను. దీన్ని తిరస్కరిస్తున్నాను." },
    FAKE_SITE: { next_move: "నకిలీ పేజీలో కార్డు వివరాలు, పాస్‌వర్డ్ లేదా OTP అడిగి డబ్బు కాజేస్తారు.", say_this: "ఈ లింక్ తెరవను. బ్యాంకు అధికారిక యాప్ మాత్రమే వాడతాను." },
    SEXTORTION: { next_move: "ఒక్కసారి డబ్బు ఇస్తే మళ్లీ మళ్లీ బెదిరించి మరింత డబ్బు అడుగుతారు.", say_this: "నేను డబ్బు ఇవ్వను. సైబర్ పోలీసులకు ఫిర్యాదు చేస్తున్నాను." }
  }
};

/** Build localized fallback playbook fields (shared by offlineAnswer and applySafetyFloor). */
export function localizeFallback(scamKey, verdict, lang = "en", { floor = false } = {}) {
  const local = OFFLINE_COPY[lang];
  const play = PLAYBOOK[scamKey] || PLAYBOOK.OTHER;
  const safe = verdict === "LOOKS_SAFE";
  const key = safe ? "NONE" : scamKey;
  if (!local) {
    return {
      scam_type: safe ? SCAM_TYPES.NONE : (SCAM_TYPES[key] || SCAM_TYPES.OTHER),
      headline: floor && verdict === "STOP"
        ? "This has a serious warning sign. Stop and do not share anything."
        : { STOP: `This matches a known scam: ${SCAM_TYPES[key] || SCAM_TYPES.OTHER}. Stop now.`, CAREFUL: "Some warning signs. Do not pay or share anything yet.", LOOKS_SAFE: "No clear scam signs found, but stay alert." }[verdict],
      next_move: play.next_move,
      say_this: play.say_this,
      do_now: safe
        ? ["Do not share an OTP or PIN with anyone.", "If they ask for money or secrecy, check again here."]
        : GENERAL_STEPS,
      never_do: NEVER_DO,
      clarifier: verdict === "CAREFUL" ? clarifierFor(key, "en") : null
    };
  }
  const regionalPlay = !safe ? REGIONAL_PLAYBOOKS[lang]?.[key] : null;
  return {
    scam_type: local.types[key] || local.types.OTHER,
    headline: floor && verdict === "STOP" ? local.floorStop : local[verdict],
    next_move: safe ? local.nextSafe : (regionalPlay?.next_move || local.nextRisky),
    say_this: safe ? local.saySafe : (regionalPlay?.say_this || local.sayRisky),
    do_now: safe ? local.safeSteps : local.steps,
    never_do: local.never_do,
    clarifier: verdict === "CAREFUL" ? clarifierFor(key, lang) : null
  };
}

/** Fallback response when attached audio/image could not be read offline. */
export function unreadMediaAnswer({ hasAudio = false, hasImage = false }, lang = "en") {
  const base = offlineAnswer("", lang);
  const local = OFFLINE_COPY[lang];
  base.verdict = "CAREFUL";
  base.headline = hasAudio && !hasImage
    ? (local?.unreadAudio || "We could not listen to that audio right now. Please type what they said or answer the 3 questions.")
    : (local?.unreadImage || "We could not read the screenshot right now. Please type the message.");
  base.clarifier = clarifierFor(base.scam_key, lang);
  return base;
}

/** Build a complete answer from the offline engine alone. */
export function offlineAnswer(text, lang = "en") {
  const scan = scanText(text);
  const copy = localizeFallback(scan.scam_key, scan.verdict, lang);
  return {
    verdict: scan.verdict,
    hard_flag: scan.hard_flag,
    risk_score: scan.risk_score,
    scam_type: copy.scam_type,
    scam_key: scan.verdict === "LOOKS_SAFE" ? "NONE" : scan.scam_key,
    stage: scan.verdict === "LOOKS_SAFE" ? null : scan.stage,
    headline: copy.headline,
    red_flags: scan.red_flags,
    next_move: copy.next_move,
    say_this: copy.say_this,
    do_now: copy.do_now,
    never_do: copy.never_do,
    clarifier: copy.clarifier
  };
}
