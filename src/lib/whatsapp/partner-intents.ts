export type PartnerIntent =
  | "bill"
  | "view_bill"
  | "expense"
  | "home"
  | "dues"
  | "rooms"
  | "properties"
  | "reports"
  | "tenants"
  | "repairs"
  | "requests"
  | "payments"
  | "expenses"
  | "help"
  | "unknown";
export const normalize = (s: string) =>
  s
    .toLocaleLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{M}\p{N}.]+/gu, " ")
    .trim();
// Interpret the subject and the requested information independently. These cues
// are read-only. They must never relax the parser for financial actions.
export function lookupCues(raw: string) {
  const s = normalize(raw).replace(/\./g, " ");
  const rooms = /\b(?:rooms?|rum|rums|kamr[aeiy]+|flats?|units?|beds?)\b|कमर[ेाों]+|रूम|बेड|मकान/.test(s);
  const person = /\b(?:ten+[ae]n?ts?|renters?|residents?|occupants?|kir[a-z]*da+r[a-z]*|kiraedaar|lodgers?)\b|किरा[यए]ेदार|किरायेदार|रहने वाले/.test(s);
  const who = /\b(?:k[ao]+u?n|kaunse|konse|who|whose|kisne|kiska|kiske|naam|names?)\b|कौन|नाम|किसने/.test(s);
  const living = /\b(?:reh|rah|rhta|rehta|rehti|rhte|rhe|lives?|living|staying|stays?|occupies|rented by|rents)\b|रहता|रहते|रह रहा|रह रही|रहते हैं/.test(s);
  const occupied = /\b(?:bhar[aeiy]+|bhr[aeiy]+|filled|full|rented|occupied|booked|taken|occupied rooms|let out|kir[a-z]* (?:pe|par) (?:hai|h|diye|de rakhe))\b|भर[ेाी]|कब्जे|किरा[यए]े पर|किराए पर|आबाद/.test(s);
  const vacant = /\b(?:vacan\w*|kha+li|available|availability|empty|free|unoccupied|khalee|khaali)\b|खाली|उपलब्ध/.test(s);
  const list = /\b(?:show|give|list|tell|which|how many|count|kitn[aey]|kon|kaun|dikha?\w*|bata?\w*|bta\w*|available|abhi|current|currently|active|my|mera|meri|mere)\b|दिखा|बताओ|कितन|कौन|उपलब्ध|मेरे|अभी/u.test(s);
  const send = /\b(?:send|share|forward|bhe?j\w*|be[jz]\w*|bhijwa\w*|mangwa\w*|de do|dedo|chahiye|chahie)\b|भेज|चाहिए|दे दो/.test(s);
  const recipient = /\b(?:ko|to (?!me\b)|his number|her number|on whatsapp|usko|usey|unko)\b|को भेज|उसे|उनको/.test(s);
  const self = /\b(?:me|myself|mujhe|muje|mujko|mujhko|mereko|mere ko)\b|मुझे|मुझको/.test(s);
  return {rooms,person,who,living,occupied,vacant,list,send,recipient,self};
}

export function partnerIntent(raw: string): PartnerIntent {
  const s = normalize(raw);
  if (/\b(?:not|never|nahi|nahin|mat|dont|don t|agar|unless|if)\b|नहीं|मत\s|अगर/iu.test(s))
    return "unknown";
  const bill = /\b(?:bills?|invoices?)\b|बिल/.test(s);
  const cues = lookupCues(s);
  const readBill = /\b(?:dikha\w*|dekhn\w*|bata\w*|show|view|latest|last(?! month\b)|kitna|kitne|status|check|kitneka|kitnekaa)\b|दिखा|देख|कितना|बताओ|स्थिति/.test(s);
  const createBill = /\b(?:bana\w*|bna\w*|generate|create|prepare|make)\b|बना/.test(s);
  if (bill && createBill && (readBill || /\b(?:how|kaise|already|already made|tha|gaya)\b|कैसे|गया/.test(s))) return "unknown";
  if (bill && !createBill && (readBill || cues.send || /\b(?:uska|uski|unka|iska|bill copy|bill details)\b|उसका|उसकी|इसका/.test(s))) return "view_bill";
  if (bill && !createBill && !/\b(?:dues|outstanding|baaki|baki|pending|overdue|paid|payment|expenses?|delete|cancel|approve|reject|change|update|edit)\b|बाकी|बकाया|भुगतान/iu.test(s)) return "view_bill";
  if (/\breports?\b|रिपोर्ट/.test(s)) return "reports";
  if (/\bproperties\b|property list|meri property|प्रॉपर्टी/.test(s)) return "properties";
  if (
    bill && createBill
  )
    return "bill";
  if (/expense|kharch|kharchaa|खर्च/.test(s))
    return /\b(add|save|jod\w*|likh\w*|record)\b|जोड़|दर्ज/.test(s) ? "expense" : "expenses";
  if (/overdue|pending rent|baaki|baki|baq[iy]|bakaya|outstanding|dues|बकाया|बाकी/.test(s)) return "dues";
  if (/\b(?:booking|request|complaint|repair|maintenance|ticket|payment)\b|बुकिंग|शिकायत|भुगतान/iu.test(s)) {
    if (/booking|request|बुकिंग/.test(s)) return "requests";
    if (/payment|भुगतान/.test(s)) return "payments";
    return "repairs";
  }
  if (cues.person
    || cues.rooms && cues.who && (cues.living || /\b(?:mein|me|mai|in|kaun|kon)\b|में|कौन/.test(s) && !cues.occupied && !cues.vacant)
    || cues.who && cues.living) return "tenants";
  if ((cues.rooms && (cues.list || cues.occupied || cues.vacant)) || (cues.occupied && cues.list) || (cues.rooms && /\d/.test(s))) return "rooms";
  // Accept ordinary lookup questions in either word order. Writes are parsed separately.
  const lookup = /\b(show|list|which|kitn[aey]|kaun|dikha\w*|bata\w*|available)\b|दिखा|बताओ|कितन|कौन|उपलब्ध/u.test(s);
  if (lookup && /\b(rooms?|kamr[ae]|kamre)\b|कमर[ेा]/u.test(s)) return "rooms";
  if (lookup && /\b(tenants?|kiray[eab]dar)\b|किरायेदार/u.test(s)) return "tenants";
  if (lookup && /\bpropert(?:y|ies)\b|संपत्ति|प्रॉपर्टी/u.test(s)) return "properties";
  if (/vacan|khaali|khali|room list|mere rooms|available room|खाली|कमरे/.test(s)) return "rooms";
  if (/tenant list|list tenants|mere tenants|kirayedar|किरायेदार/.test(s)) return "tenants";
  if (/complaint|repair|maintenance|ticket|शिकायत/.test(s)) return "repairs";
  if (/booking|request|बुकिंग/.test(s)) return "requests";
  if (/payment|payment proof|भुगतान/.test(s)) return "payments";
  if (/summary|dashboard|overview|hisab|hisaab|सारांश|हिसाब/.test(s)) return "home";
  if (/^(hi|hello|namaste|help|menu|start|नमस्ते|मदद)$/.test(s)) return "help";
  return "unknown";
}
export function expenseAmount(text: string) {
  const hits = text
    .replace(/(?<=\d),(?=\d)/g, "")
    .match(/(?:^|[^\w.\-])\d+(?:\.\d{1,2})?(?![\w.])/g);
  if (hits?.length !== 1) return null;
  const value = Number(hits[0].replace(/[^\d.]/g, ""));
  return value > 0 && value <= 10_000_000 ? value : null;
}
export function containsName(sentence: string, name: string) {
  const clean = normalize(name);
  return !!clean && (" " + normalize(sentence) + " ").includes(" " + clean + " ");
}
export function actionConfirmation(s: string) {
  const match = /^(haan|ha|yes|done|confirm|हाँ|हां|cancel|nahi|नहीं)(?:\s+([0-9a-f]{8}))?[.!]?$/iu.exec(
    s.trim(),
  );
  return match
    ? {
        accept: !["cancel", "nahi", "नहीं"].includes(match[1].toLowerCase()),
        reference: match[2]?.toLowerCase(),
      }
    : null;
}

export type BillMode = "monthly" | "rent_advance" | "final";
export function billMode(raw:string):BillMode|null {
  const text = normalize(raw);
  const final = /\b(?:final|last month|aakh[i]?ri|akhri|move out|moveout)\b|अंतिम|आखिरी|आख़िरी/u.test(text);
  const advance = /\b(?:advance|advans|agri[mn]|upfront)\b|अग्रिम|एडवांस/u.test(text);
  if (/\b(?:hold|deposit|token|refund|security)\b|जमानत|जमा राशि/u.test(text)) return null;
  if (final && advance && !/\b(?:adjust|apply|minus|deduct)\b|समायोजित|घटा/u.test(text)) return null;
  return final ? "final" : advance ? "rent_advance" : "monthly";
}

// A recipient and an action must be explicit. Noise, spelling variants and word
// order may change. Unclear recipients and negation never select an outbound action.
export function billingRequest(raw:string) {
  const s=normalize(raw).replace(/\./g," ");
  if (/\b(?:na|not|never|nope|nahi|nhi|nahin|mat|mt|dont|don t|stop|cancel|ruk\w*|agar|unless|if|kaise|kyu|why|sent|already|bheja|gaya|kya hua|status|bana\w*|bna\w*|create|generate|approve|delete|modify|change|update)\b|नहीं|मत\s|अगर|भेजा|कैसे|बना|रोक/iu.test(s)) return;
  const send=/\b(?:send|forward|share|deliver|bh?e+[jz]\w*|bhijwa\w*|bhj\w*|bheej\w*|pahuncha\w*|remind|notify|yaad dila\w*|yaad kra\w*|ping)\b|भेज|याद दिला|पहुंचा/u.test(s);
  if(!send)return;
  const reminder=/\b(?:remind\w*|rem[ai]nder|rim[ai]+nder|r[ei]mind[ae]r|yaad|follow up|followup)\b|याद दिला|रिमाइंडर/u.test(s);
  const receipt=/\b(?:receipt|reciept|ras[i]+d|raseed|payment confirmation|payment slip)\b|रसीद/u.test(s);
  const bill=/\b(?:bill|bil|invoice|pdf)\b|बिल|पीडीएफ/u.test(s);
  if((reminder&&receipt)||(!reminder&&!receipt&&!bill))return;
  const target=/\b(?:tenant\w* ko|renter ko|kir\w*dar ko|to (?:my |the )?(?:tenant|renter)|usko|unko|usey|usse|isko|inhe|them|him|her|to tenant|tenant|kirayedar)\b|किरायेदार को|उसे|उसको|इनको|उनको/u.test(s);
  const self=/\b(?:mujhe|muje|mujko|mujhko|mereko|mere ko|for me|to me|send me|myself)\b|मुझे|मुझको/u.test(s);
  if(self && target)return;
  if(self && !receipt && !reminder && /\bpdf\b|पीडीएफ/u.test(s))return "copy";
  if(self || (!target&&!reminder&&!receipt))return;
  return reminder?"reminder":receipt?"receipt":"pdf";
}
