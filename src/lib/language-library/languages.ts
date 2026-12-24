/**
 * The multilingual phrase library.
 *
 * Every entry is a real translation of an affectionate phrase, written in that
 * language's own script. Nothing here is random Unicode filler: if a language is
 * listed, the strings below are the words a speaker would actually write.
 *
 * `script` groups languages by writing system so the renderer can pick a font
 * stack that can actually shape the text, and so we can drop a whole script at
 * runtime if the device turns out to have no font for it (see font-support.ts).
 */

export type ScriptId =
  | "latin"
  | "cyrillic"
  | "greek"
  | "devanagari"
  | "bengali"
  | "gurmukhi"
  | "gujarati"
  | "oriya"
  | "tamil"
  | "telugu"
  | "kannada"
  | "malayalam"
  | "sinhala"
  | "arabic"
  | "hebrew"
  | "thai"
  | "lao"
  | "khmer"
  | "myanmar"
  | "georgian"
  | "armenian"
  | "ethiopic"
  | "han"
  | "kana"
  | "hangul";

export interface Language {
  /** BCP-47-ish identifier, used only as a stable key. */
  id: string;
  /** Shown to the user in the magnifier chip. */
  name: string;
  script: ScriptId;
  /** Written right-to-left. The canvas renderer sets direction accordingly. */
  rtl?: boolean;
  /**
   * Phrases in this language, shortest first. The renderer prefers short ones
   * because the portrait is built from very small text.
   */
  phrases: string[];
}

export const LANGUAGES: Language[] = [
  // ---------------------------------------------------------------- Latin
  { id: "en", name: "English", script: "latin", phrases: ["I love you", "Love you", "My love", "Forever yours", "Always together", "You are special"] },
  { id: "es", name: "Spanish", script: "latin", phrases: ["Te amo", "Te quiero", "Mi amor", "Para siempre", "Siempre juntos"] },
  { id: "fr", name: "French", script: "latin", phrases: ["Je t'aime", "Mon amour", "Pour toujours", "Toujours ensemble"] },
  { id: "de", name: "German", script: "latin", phrases: ["Ich liebe dich", "Meine Liebe", "Für immer", "Immer zusammen"] },
  { id: "it", name: "Italian", script: "latin", phrases: ["Ti amo", "Amore mio", "Per sempre", "Sempre insieme"] },
  { id: "pt", name: "Portuguese", script: "latin", phrases: ["Eu te amo", "Meu amor", "Para sempre", "Sempre juntos"] },
  { id: "nl", name: "Dutch", script: "latin", phrases: ["Ik hou van jou", "Mijn liefde", "Voor altijd", "Altijd samen"] },
  { id: "sv", name: "Swedish", script: "latin", phrases: ["Jag älskar dig", "Min älskling", "För alltid", "Alltid tillsammans"] },
  { id: "no", name: "Norwegian", script: "latin", phrases: ["Jeg elsker deg", "Min kjære", "For alltid", "Alltid sammen"] },
  { id: "da", name: "Danish", script: "latin", phrases: ["Jeg elsker dig", "Min elskede", "For evigt", "Altid sammen"] },
  { id: "fi", name: "Finnish", script: "latin", phrases: ["Rakastan sinua", "Rakkaani", "Ikuisesti", "Aina yhdessä"] },
  { id: "is", name: "Icelandic", script: "latin", phrases: ["Ég elska þig", "Ástin mín", "Að eilífu"] },
  { id: "pl", name: "Polish", script: "latin", phrases: ["Kocham cię", "Moja miłość", "Na zawsze", "Zawsze razem"] },
  { id: "cs", name: "Czech", script: "latin", phrases: ["Miluji tě", "Má lásko", "Navždy", "Vždy spolu"] },
  { id: "sk", name: "Slovak", script: "latin", phrases: ["Ľúbim ťa", "Moja láska", "Navždy", "Vždy spolu"] },
  { id: "hu", name: "Hungarian", script: "latin", phrases: ["Szeretlek", "Szerelmem", "Örökké", "Mindig együtt"] },
  { id: "ro", name: "Romanian", script: "latin", phrases: ["Te iubesc", "Dragostea mea", "Pentru totdeauna"] },
  { id: "hr", name: "Croatian", script: "latin", phrases: ["Volim te", "Ljubavi moja", "Zauvijek"] },
  { id: "sl", name: "Slovenian", script: "latin", phrases: ["Ljubim te", "Moja ljubezen", "Za vedno"] },
  { id: "sq", name: "Albanian", script: "latin", phrases: ["Të dua", "Dashuria ime", "Përgjithmonë"] },
  { id: "lt", name: "Lithuanian", script: "latin", phrases: ["Aš tave myliu", "Mano meile", "Amžinai"] },
  { id: "lv", name: "Latvian", script: "latin", phrases: ["Es tevi mīlu", "Mana mīla", "Mūžīgi"] },
  { id: "et", name: "Estonian", script: "latin", phrases: ["Ma armastan sind", "Mu arm", "Igavesti"] },
  { id: "tr", name: "Turkish", script: "latin", phrases: ["Seni seviyorum", "Aşkım", "Sonsuza dek", "Hep birlikte"] },
  { id: "az", name: "Azerbaijani", script: "latin", phrases: ["Səni sevirəm", "Sevgilim", "Əbədi"] },
  { id: "id", name: "Indonesian", script: "latin", phrases: ["Aku cinta kamu", "Sayangku", "Selamanya"] },
  { id: "ms", name: "Malay", script: "latin", phrases: ["Saya cinta kamu", "Sayangku", "Selamanya"] },
  { id: "tl", name: "Filipino", script: "latin", phrases: ["Mahal kita", "Mahal ko", "Habang buhay"] },
  { id: "vi", name: "Vietnamese", script: "latin", phrases: ["Anh yêu em", "Em yêu anh", "Mãi mãi"] },
  { id: "sw", name: "Swahili", script: "latin", phrases: ["Nakupenda", "Mpenzi wangu", "Milele"] },
  { id: "zu", name: "Zulu", script: "latin", phrases: ["Ngiyakuthanda", "Uthando lwami", "Kuze kube phakade"] },
  { id: "xh", name: "Xhosa", script: "latin", phrases: ["Ndiyakuthanda", "Uthando lwam"] },
  { id: "af", name: "Afrikaans", script: "latin", phrases: ["Ek is lief vir jou", "My liefde", "Vir altyd"] },
  { id: "ha", name: "Hausa", script: "latin", phrases: ["Ina son ki", "Ƙaunata", "Har abada"] },
  { id: "yo", name: "Yoruba", script: "latin", phrases: ["Mo nífẹ̀ẹ́ rẹ", "Ìfẹ́ mi", "Títí láé"] },
  { id: "ig", name: "Igbo", script: "latin", phrases: ["A hụrụ m gị n'anya", "Ihunanya m"] },
  { id: "so", name: "Somali", script: "latin", phrases: ["Waan ku jeclahay", "Jacaylkayga"] },
  { id: "mg", name: "Malagasy", script: "latin", phrases: ["Tiako ianao", "Ry malalako"] },
  { id: "ga", name: "Irish", script: "latin", phrases: ["Is breá liom thú", "A ghrá", "Go deo"] },
  { id: "cy", name: "Welsh", script: "latin", phrases: ["Rwy'n dy garu di", "Fy nghariad", "Am byth"] },
  { id: "gd", name: "Scottish Gaelic", script: "latin", phrases: ["Tha gaol agam ort", "A ghràidh"] },
  { id: "eu", name: "Basque", script: "latin", phrases: ["Maite zaitut", "Nire maitea", "Betiko"] },
  { id: "ca", name: "Catalan", script: "latin", phrases: ["T'estimo", "Amor meu", "Per sempre"] },
  { id: "gl", name: "Galician", script: "latin", phrases: ["Quérote", "Amor meu", "Para sempre"] },
  { id: "mt", name: "Maltese", script: "latin", phrases: ["Inħobbok", "Imħabba tiegħi"] },
  { id: "eo", name: "Esperanto", script: "latin", phrases: ["Mi amas vin", "Mia amo", "Por ĉiam"] },
  { id: "la", name: "Latin", script: "latin", phrases: ["Te amo", "Amor meus", "In aeternum"] },
  { id: "haw", name: "Hawaiian", script: "latin", phrases: ["Aloha au iā 'oe", "Ku'u aloha"] },
  { id: "mi", name: "Māori", script: "latin", phrases: ["Kei te aroha au ki a koe", "Taku aroha"] },
  { id: "sm", name: "Samoan", script: "latin", phrases: ["Ou te alofa ia te oe", "Lo'u alofa"] },
  { id: "tr-ku", name: "Kurdish", script: "latin", phrases: ["Ez ji te hez dikim", "Evîna min"] },
  { id: "uz", name: "Uzbek", script: "latin", phrases: ["Men seni sevaman", "Sevgilim"] },
  { id: "tk", name: "Turkmen", script: "latin", phrases: ["Men seni söýýärin", "Söýgülim"] },

  // ------------------------------------------------------------- Cyrillic
  { id: "ru", name: "Russian", script: "cyrillic", phrases: ["Я тебя люблю", "Любовь моя", "Навсегда", "Всегда вместе"] },
  { id: "uk", name: "Ukrainian", script: "cyrillic", phrases: ["Я тебе кохаю", "Моя любов", "Назавжди"] },
  { id: "bg", name: "Bulgarian", script: "cyrillic", phrases: ["Обичам те", "Любов моя", "Завинаги"] },
  { id: "sr", name: "Serbian", script: "cyrillic", phrases: ["Волим те", "Љубави моја", "Заувек"] },
  { id: "mk", name: "Macedonian", script: "cyrillic", phrases: ["Те сакам", "Љубов моја"] },
  { id: "be", name: "Belarusian", script: "cyrillic", phrases: ["Я цябе кахаю", "Каханне маё"] },
  { id: "kk", name: "Kazakh", script: "cyrillic", phrases: ["Мен сені сүйемін", "Сүйіктім"] },
  { id: "ky", name: "Kyrgyz", script: "cyrillic", phrases: ["Мен сени сүйөм", "Сүйүктүүм"] },
  { id: "mn", name: "Mongolian", script: "cyrillic", phrases: ["Би чамд хайртай", "Хайрт минь"] },

  // ----------------------------------------------------------------- Greek
  { id: "el", name: "Greek", script: "greek", phrases: ["Σ' αγαπώ", "Αγάπη μου", "Για πάντα", "Πάντα μαζί"] },

  // ------------------------------------------------------------ Devanagari
  { id: "hi", name: "Hindi", script: "devanagari", phrases: ["मैं तुमसे प्यार करता हूँ", "मेरा प्यार", "हमेशा के लिए", "तुम खास हो"] },
  { id: "mr", name: "Marathi", script: "devanagari", phrases: ["माझे तुझ्यावर प्रेम आहे", "माझे प्रेम", "कायमचे"] },
  { id: "ne", name: "Nepali", script: "devanagari", phrases: ["म तिमीलाई माया गर्छु", "मेरो माया", "सधैंभरि"] },
  { id: "sa", name: "Sanskrit", script: "devanagari", phrases: ["अहं त्वां स्निह्यामि", "मम प्रियः"] },

  // --------------------------------------------------------------- Bengali
  { id: "bn", name: "Bengali", script: "bengali", phrases: ["আমি তোমাকে ভালোবাসি", "আমার ভালোবাসা", "চিরকাল"] },
  { id: "as", name: "Assamese", script: "bengali", phrases: ["মই তোমাক ভাল পাওঁ", "মোৰ মৰম"] },

  // -------------------------------------------------------------- Gurmukhi
  { id: "pa", name: "Punjabi", script: "gurmukhi", phrases: ["ਮੈਂ ਤੁਹਾਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ", "ਮੇਰਾ ਪਿਆਰ", "ਹਮੇਸ਼ਾ ਲਈ"] },

  // -------------------------------------------------------------- Gujarati
  { id: "gu", name: "Gujarati", script: "gujarati", phrases: ["હું તને પ્રેમ કરું છું", "મારો પ્રેમ", "હંમેશ માટે"] },

  // ----------------------------------------------------------------- Odia
  { id: "or", name: "Odia", script: "oriya", phrases: ["ମୁଁ ତୁମକୁ ଭଲ ପାଏ", "ମୋର ପ୍ରେମ"] },

  // ----------------------------------------------------------------- Tamil
  { id: "ta", name: "Tamil", script: "tamil", phrases: ["நான் உன்னை காதலிக்கிறேன்", "என் காதல்", "என்றென்றும்"] },

  // --------------------------------------------------------------- Telugu
  { id: "te", name: "Telugu", script: "telugu", phrases: ["నేను నిన్ను ప్రేమిస్తున్నాను", "నా ప్రేమ", "ఎప్పటికీ"] },

  // -------------------------------------------------------------- Kannada
  { id: "kn", name: "Kannada", script: "kannada", phrases: ["ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ", "ನನ್ನ ಪ್ರೀತಿ"] },

  // ------------------------------------------------------------ Malayalam
  { id: "ml", name: "Malayalam", script: "malayalam", phrases: ["ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു", "എന്റെ സ്നേഹം"] },

  // --------------------------------------------------------------- Sinhala
  { id: "si", name: "Sinhala", script: "sinhala", phrases: ["මම ඔයාට ආදරෙයි", "මගේ ආදරය"] },

  // ---------------------------------------------------------------- Arabic
  { id: "ar", name: "Arabic", script: "arabic", rtl: true, phrases: ["أحبك", "حبيبي", "إلى الأبد", "دائما معا"] },
  { id: "ur", name: "Urdu", script: "arabic", rtl: true, phrases: ["میں تم سے محبت کرتا ہوں", "میری محبت", "ہمیشہ کے لیے"] },
  { id: "fa", name: "Persian", script: "arabic", rtl: true, phrases: ["دوستت دارم", "عشق من", "برای همیشه"] },
  { id: "ps", name: "Pashto", script: "arabic", rtl: true, phrases: ["زه تا سره مینه لرم", "زما مینه"] },
  { id: "sd", name: "Sindhi", script: "arabic", rtl: true, phrases: ["مان توسان پيار ڪريان ٿو", "منهنجو پيار"] },

  // ---------------------------------------------------------------- Hebrew
  { id: "he", name: "Hebrew", script: "hebrew", rtl: true, phrases: ["אני אוהב אותך", "אהבתי", "לנצח"] },
  { id: "yi", name: "Yiddish", script: "hebrew", rtl: true, phrases: ["איך ליבע דיך", "מיין ליבע"] },

  // ------------------------------------------------------------------ Thai
  { id: "th", name: "Thai", script: "thai", phrases: ["ฉันรักเธอ", "ที่รัก", "ตลอดไป", "อยู่ด้วยกันเสมอ"] },

  // ------------------------------------------------------------------- Lao
  { id: "lo", name: "Lao", script: "lao", phrases: ["ຂ້ອຍຮັກເຈົ້າ", "ທີ່ຮັກ"] },

  // ----------------------------------------------------------------- Khmer
  { id: "km", name: "Khmer", script: "khmer", phrases: ["ខ្ញុំស្រឡាញ់អ្នក", "សេចក្ដីស្រឡាញ់"] },

  // --------------------------------------------------------------- Myanmar
  { id: "my", name: "Burmese", script: "myanmar", phrases: ["ကျွန်တော် မင်းကို ချစ်တယ်", "ချစ်သူ"] },

  // -------------------------------------------------------------- Georgian
  { id: "ka", name: "Georgian", script: "georgian", phrases: ["მე შენ მიყვარხარ", "ჩემო სიყვარულო"] },

  // -------------------------------------------------------------- Armenian
  { id: "hy", name: "Armenian", script: "armenian", phrases: ["Ես քեզ սիրում եմ", "Իմ սեր"] },

  // -------------------------------------------------------------- Ethiopic
  { id: "am", name: "Amharic", script: "ethiopic", phrases: ["እወድሻለሁ", "ፍቅሬ"] },
  { id: "ti", name: "Tigrinya", script: "ethiopic", phrases: ["ኣፍቅረኪ የ", "ፍቕረይ"] },

  // ------------------------------------------------------------------- CJK
  { id: "zh-Hans", name: "Chinese", script: "han", phrases: ["我爱你", "我的爱", "永远", "永远在一起"] },
  { id: "zh-Hant", name: "Chinese (Traditional)", script: "han", phrases: ["我愛你", "我的愛", "永遠"] },
  { id: "yue", name: "Cantonese", script: "han", phrases: ["我鍾意你", "我愛你"] },
  { id: "ja", name: "Japanese", script: "kana", phrases: ["愛してる", "大好き", "永遠に", "ずっと一緒"] },
  { id: "ko", name: "Korean", script: "hangul", phrases: ["사랑해", "사랑해요", "내 사랑", "영원히"] },
];

/** Every distinct script that appears in the library. */
export const ALL_SCRIPTS = Array.from(
  new Set(LANGUAGES.map((l) => l.script)),
) as ScriptId[];
