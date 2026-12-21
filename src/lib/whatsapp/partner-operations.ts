import { containsName, expenseAmount, lookupCues, normalize } from "./partner-intents";

const digits = (text: string) =>
  text.normalize("NFKC").replace(/[०-९]/g, (n) => String(n.charCodeAt(0) - 0x966));
const negate =
  /\b(?:not|never|nahi|nahin|mat|dont|don't|instead|except|maybe|agar|if|unless)\b|नहीं|मत\s|अगर/iu;
const roomToken =
  /(?:\broom|कमरा|कमरे|रूम)(?![\p{L}\p{M}])\s*(?:number\s*|no\.?\s*|#\s*)?([\p{L}\d]+(?:[-/][\p{L}\d]+)*)/iu;
const setVerb = /\b(?:set|change|update|badal\w*|kar\s*do|karo|rakho|kardo)\b|बदल|करो|कर दो|रखो/iu;
const addVerb = /\b(?:add|record|save|log|jod\w*|darj|likh\w*|daal\w*|dalo)\b|जोड़|दर्ज|लिख|डाल/iu;
const rentWord = /\b(?:rent|kiraya|kiraaya)\b|किराया/iu;
const chargeWord = /\b(?:charge|charges|fee)\b|शुल्क|चार्ज/iu;
const meterWord = /\bmeter\b|मीटर/iu;
const ticketWord = /\b(?:ticket|complaint|repair)\b|शिकायत/iu;
const bookingWord = /\b(?:booking|reservation)\b|बुकिंग/iu;
export type Operation =
  | { kind: "rent" | "reading"; room: string; amount: number }
  | { kind: "charge"; room: string; label: string; amount: number }
  | { kind: "ticket"; status: "resolved" | "closed" | "in_progress" | "open" }
  | { kind: "booking"; decision: "accept" | "reject"; date?: string }
  | { kind: "clarify"; text: string };

const ask = (text: string): Operation => ({ kind: "clarify", text });
function unambiguousDate(raw: string) {
  const dates = raw.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
  if (dates.length !== 1) return undefined;
  const d = new Date(dates[0] + "T12:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().startsWith(dates[0])
    ? dates[0]
    : undefined;
}
export function requestedOperation(body: string): Operation | undefined {
  const raw = digits(body);
  if (negate.test(raw) || /[?？]|\b(?:how|what if|kaise)\b|कैसे/iu.test(raw)) return;
  if (bookingWord.test(raw)) {
    const accept = /\b(?:accept|approve|manzoor)\b|स्वीकार|मंजूर/iu.test(raw);
    const reject = /\b(?:reject|decline|deny)\b|अस्वीकार|नामंजूर/iu.test(raw);
    if (accept && reject) return ask("Ek baar mein ek booking ka decision likhein.");
    if (accept || reject) {
      if (/\boffer\b|ऑफर/iu.test(raw))
        return ask("Rent offer ka decision Partner mein Offers se karein.");
      if (reject) return { kind: "booking", decision: "reject" };
      const date = unambiguousDate(raw);
      return date
        ? { kind: "booking", decision: "accept", date }
        : ask(
            "Tenant ka naam aur move-in ki date likhein. Jaise: Ravi Sharma ki booking 2026-12-05 se accept karo.",
          );
    }
  }
  if (ticketWord.test(raw) && !/\b(?:kharch\w*|expense)\b|खर्च/iu.test(raw)) {
    const choices = [
      ["closed", /\b(?:close|band)\b|बंद/iu],
      ["resolved", /\b(?:resolve|resolved|fixed|suljhao)\b|सुलझ/iu],
      ["in_progress", /\b(?:start|in progress|shuru)\b|शुरू/iu],
      ["open", /\breopen\b|दोबारा खोल/iu],
    ] as const;
    const found = choices.filter(([, re]) => re.test(raw));
    if (found.length === 1) return { kind: "ticket", status: found[0][0] };
    if (found.length > 1) return ask("Ek ticket aur ek naya status likhein.");
  }
  const room = roomToken.exec(raw);
  if (!room) return;
  const rest = raw.replace(room[0], " ");
  const rent = rentWord.test(rest) && setVerb.test(rest);
  const reading = meterWord.test(rest) && addVerb.test(rest);
  const charge = chargeWord.test(rest) && addVerb.test(rest);
  if (!rent && !reading && !charge) return;
  if (
    Number(rent) + Number(reading) + Number(charge) !== 1 ||
    /\b(?:increase|decrease|raise|reduce|by|from|percent|tomorrow|kal|yesterday|instead|next|last|minus|plus|each|per day|daily|weekly|once)\b|%|कल|प्रतिशत|रोज़/iu.test(
      rest,
    )
  ) {
    return ask("Ek kaam aur final amount likhein. Jaise: Room 204 ka rent 7500 karo.");
  }
  const amount = expenseAmount(rest);
  if (amount === null || /[-−]\s*(?:₹\s*)?\d/u.test(rest))
    return ask("Room number ke saath ek final amount ya meter reading likhein.");
  if (charge) {
    const label =
      /["“]([^"”\r\n]{1,80})["”]/u.exec(rest)?.[1]?.trim() ??
      /(?:\b(?:ka|ki)|का|की)\s+([\p{L}][\p{L}\p{M} ]{0,55}?)\s+(?:charge|fee|शुल्क|चार्ज)\b/iu
        .exec(rest)?.[1]
        ?.trim();
    if (!label || amount > 1_000_000)
      return ask(
        "Charge ka naam aur monthly amount likhein. Jaise: Room 204 mein “WiFi” charge 300 add karo.",
      );
    return { kind: "charge", room: room[1], amount, label };
  }
  if (rent && amount > 1_000_000) return ask("Monthly rent dobara check karein.");
  return { kind: rent ? "rent" : "reading", room: room[1], amount };
}

// Only omit a name for an unambiguous, room-only request. A misspelled name
// must never silently select the other person in the room.
export function roomOnlyBill(text: string) {
  const clean = normalize(digits(text).replace(roomToken, " "));
  return !!roomInMessage(text) && !!clean && clean.split(/\s+/).every(word =>
    /^(?:please|plz|ka|ki|ke|liye|mujhe|muje|kar|kr|do|de|dena|karo|bills|bill|for|invoice|monthly|both|sabhi|sabke|dono|tenants|beds|alag|separate|all|सभी|दोनों|अलग|generate|create|prepare|make|bana\w*|bna\w*|show|dikha\w*|bata\w*|dekhn\w*|latest|last|view|status|kaisa|kitna|का|की|के|लिए|बिल|बनाओ|बना|दो|दिखाओ|मुझे|बताओ|मासिक|कितना)[.]?$/iu.test(word)
  );
}

// A read can use an unambiguous room reference even in a long sentence.
// Preserve leading zeroes. Never reuse the relaxed lookup for a write.
export function lookupRoom(text: string) {
  const raw = digits(text);
  const labeled = /(?:\b(?:room|rum|kamra|kamre|unit|flat)|कमरा|कमरे|रूम)(?![\p{L}\p{M}])\s*(?:number|num|no\.?|नंबर)?\s*[:#-]?\s*([a-z]?(?:[-/])?\d{1,6}(?:[-/][a-z\d]+|[a-z])?)(?![\p{L}\d])/giu;
  const numbers = Array.from(raw.matchAll(labeled), m=>m[1].toLowerCase());
  if (numbers.length) return new Set(numbers).size===1 && !/\d/.test(raw.replace(labeled," ")) ? numbers[0] : null;
  const short = /(?:^|\s)(\d{1,6}[a-z]?)(?=\s+(?:ka|kaa|ke|ki|me|mein|mai|wale|wala|room|bill|का|की|के|में|वाले)(?:\s|$))/iu.exec(raw);
  return short && !/\d/.test(raw.replace(short[0]," ")) ? short[1] : undefined;
}

export function matchPerson<T extends { name: string }>(text: string, rows: T[]): T[] {
  const full = rows.filter((r) => normalize(r.name).includes(" ") && containsName(text, r.name));
  if (full.length) return full;
  // A short name is usable only if its next word is a command word or the end.
  // Thus "Ravi Verma" cannot select Ravi Sharma when Verma isn't on this landlord's list.
  const tokens = normalize(text).split(/\s+/);
  return rows.filter((r) => {
    const i = tokens.indexOf(normalize(r.name).split(/\s+/)[0]);
    return i >= 0 && (!tokens[i+1] || /^(?:ka|ki|ke|ko|se|room|bill|invoice|booking|rent|s|का|की|के|को|रूम|बिल|कमरा)$/.test(tokens[i+1]));
  });
}
export function matchByTitle<T extends { id: string; title: string }>(
  text: string,
  rows: T[],
): T[] {
  const ref = /\bref\s+([0-9a-f]{8})\b/i.exec(text)?.[1]?.toLowerCase();
  return rows.filter((r) => (ref ? r.id.startsWith(ref) : containsName(text, r.title)));
}
export function normalizedRoom(value: string) {
  return digits(value).trim().toLowerCase();
}
export function roomInMessage(text: string) {
  return roomToken.exec(digits(text))?.[1];
}
export function isVacancyRequest(text: string) {
  return lookupCues(text).vacant;
}

// Pronouns may refer to one recent, still active tenant for a private read.
// A write or an explicitly named person never inherits this selection.
export function previousBillRequest(text: string) {
  const s=normalize(text).replace(/\./g," ").trim();
  return /\b(?:uska|uski|unka|unki|iska|inki|his|her|their)\b|उसका|उनका|इसका/.test(s) &&
    s.split(/\s+/).every(w=>/^(?:uska|uski|unka|unki|iska|inki|his|her|their|bill|invoice|latest|last|copy|ka|bhi|aur|pls|please|send|me|mujhe|muje|mujko|bhej\w*|bej\w*|share|show|view|dikha\w*|do|de|chahiye|उसका|उनका|इसका|बिल|मुझे|भेजो|भेज|दो|दिखाओ|भी)$/iu.test(w));
}
