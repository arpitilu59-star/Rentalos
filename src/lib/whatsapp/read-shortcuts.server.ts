import { privateHash } from "../request-safety.server";
import { normalize } from "./partner-intents";

// Only a small fixed set of read operations can ever be learned. No text, PII,
// tenant IDs or previous query results are persisted in the shortcut dictionary.
const lookups = [
  "Mere tenants dikhao",
  "Bhare hue room dikhao",
  "Khali rooms dikhao",
  "Monthly report dikhao",
];
export const learnPrompt =
  "Kya dekhna tha?\n1 · Tenants\n2 · Bhare rooms\n3 · Khali rooms\n4 · Monthly report\nIs sawaal ko yaad rakhne ke liye ‘yaad 2’ jaise reply karein. ‘forget shortcuts’ se hata sakte hain.";
export function questionKey(uid: string, body: string) {
  const s = normalize(body).replaceAll(".", " ").replace(/\s+/g, " ").trim();
  if (
    s.length < 4 ||
    s.length > 100 ||
    /[\p{N}@:/]|password|otp|pin|send|approve|payment|delete|bill|bhej|remind|create|cancel|stop|भेज|भुगतान|बिल|रोक/iu.test(
      body,
    )
  )
    return;
  if (!process.env.REQUEST_HASH_SECRET && !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  return privateHash("partner-lookup:" + uid, s);
}
type Entry = { hash: string; choice: number };
export function readShortcut(
  uid: string,
  raw: string,
  keys: unknown,
  ctx: { kind?: string; hash?: string } | null,
  at?: string,
) {
  const list: Entry[] = Array.isArray(keys)
    ? keys.filter(
        (k) =>
          k &&
          typeof k.hash === "string" &&
          Number.isInteger(k.choice) &&
          k.choice >= 1 &&
          k.choice <= 4,
      )
    : [];
  if (/^(?:forget shortcuts|shortcuts bhool jao|शॉर्टकट हटाओ)$/iu.test(raw)) return { reset: true };
  const choice = /^(?:yaad|yad|remember|याद)\s*([1-4])$/iu.exec(raw);
  if (choice) {
    const elapsed = Date.now() - Date.parse(at ?? "");
    if (
      ctx?.kind !== "teach" ||
      !ctx.hash ||
      !/^[a-f0-9]{64}$/.test(ctx.hash) ||
      !(elapsed >= 0 && elapsed < 600000)
    )
      return { expired: true };
    return {
      query: lookups[+choice[1] - 1],
      updated: [
        { hash: ctx.hash, choice: +choice[1] },
        ...list.filter((x) => x.hash !== ctx.hash),
      ].slice(0, 20),
    };
  }
  const key = questionKey(uid, raw);
  const entry = key && list.find((k) => k.hash === key);
  return { query: entry ? lookups[entry.choice - 1] : undefined, key };
}
