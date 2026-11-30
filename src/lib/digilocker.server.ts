import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getAdmin } from "./whatsapp/db";

const api = "https://digilocker.meripehchaan.gov.in/public/oauth2/";
const callback = "https://www.rentalos.in/api/digilocker/callback";
type Client = "web" | "partner" | "tenant";
const clients = new Set(["web", "partner", "tenant"]);
const hash = (s: string) => createHash("sha256").update(s).digest("base64url");
const config = () => ({
  id: process.env.DIGILOCKER_CLIENT_ID,
  secret: process.env.DIGILOCKER_CLIENT_SECRET,
  issuer: process.env.DIGILOCKER_ISSUER_ID,
  type: process.env.DIGILOCKER_DOCUMENT_TYPE,
  label: process.env.DIGILOCKER_DOCUMENT_LABEL,
});
const active = () => Object.values(config()).every(Boolean);
const mac = (s: string) => createHmac("sha256", config().secret!).update(s).digest("base64url");
const verifier = (uid: string, state: string) => mac("pkce:" + uid + ":" + state);
function newState(uid: string, client: Client) {
  const prefix = [client, Date.now(), randomBytes(18).toString("base64url")].join(".");
  return prefix + "." + mac("state:" + uid + ":" + prefix);
}
function validState(uid: string, state: string) {
  const [client, t, nonce, sign, ...other] = state.split(".");
  if (
    other.length ||
    !clients.has(client) ||
    !/^\d{13}$/.test(t) ||
    !/^[\w-]{24}$/.test(nonce ?? "") ||
    !/^[\w-]{43}$/.test(sign ?? "")
  )
    return false;
  const age = Date.now() - Number(t);
  return (
    age >= 0 &&
    age < 10 * 60_000 &&
    timingSafeEqual(
      Buffer.from(sign),
      Buffer.from(mac("state:" + uid + ":" + [client, t, nonce].join("."))),
    )
  );
}
export function digiCallback(request: Request) {
  const query = new URL(request.url).searchParams;
  const state = query.get("state") ?? "";
  const channel = state.split(".")[0];
  if (!clients.has(channel) || state.length > 160)
    return new Response("Restart verification from your RentalOS profile.", { status: 400 });
  const target =
    channel === "web"
      ? "https://www.rentalos.in/digilocker"
      : channel === "partner"
        ? "rentdesk://digilocker"
        : "rentalos://digilocker";
  const args = new URLSearchParams({ state });
  const code = query.get("code");
  if (code && code.length <= 2048) args.set("code", code);
  else args.set("error", "authorization_cancelled");
  return new Response(null, {
    status: 303,
    headers: {
      Location: target + (channel === "web" ? "#" : "?") + args,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
export async function documentAction(uid: string, action: string, body: Record<string, unknown>) {
  const db = await getAdmin();
  if (action === "status") {
    const { data, error } = await db
      .from("digilocker_checks")
      .select("verified_at,document_label")
      .eq("user_id", uid)
      .maybeSingle();
    if (error) throw new Error("Could not load verification status.");
    return {
      available: active(),
      label: config().label ?? "Identity document",
      verification: data,
    };
  }
  if (!active()) throw new Error("DigiLocker is awaiting RentalOS requester approval.");
  if (action === "start") {
    if (typeof body.client !== "string" || !clients.has(body.client))
      throw new Error("Invalid app.");
    const state = newState(uid, body.client as Client);
    const params = new URLSearchParams({
      response_type: "code",
      client_id: config().id!,
      redirect_uri: callback,
      state,
      code_challenge: hash(verifier(uid, state)),
      code_challenge_method: "S256",
    });
    return { state, url: api + "1/authorize?" + params };
  }
  if (
    action !== "finish" ||
    typeof body.state !== "string" ||
    body.state.length > 160 ||
    !validState(uid, body.state) ||
    typeof body.code !== "string" ||
    !body.code ||
    body.code.length > 2048
  )
    throw new Error("Verification expired. Start again.");
  const token = await fetch(api + "1/token", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      client_id: config().id!,
      client_secret: config().secret!,
      redirect_uri: callback,
      grant_type: "authorization_code",
      code: body.code,
      code_verifier: verifier(uid, body.state),
    }),
  });
  if (!token.ok) throw new Error("DigiLocker could not confirm this request. Start again.");
  const credentials = await token.json();
  if (typeof credentials.access_token !== "string" || !credentials.access_token)
    throw new Error("DigiLocker verification failed.");
  const docs = await fetch(api + "2/files/issued", {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Bearer " + credentials.access_token },
  });
  if (!docs.ok) throw new Error("DigiLocker could not confirm an issued document.");
  const { items } = await docs.json();
  if (
    !Array.isArray(items) ||
    !items.some(
      (doc) =>
        doc?.type === "file" &&
        doc?.doctype === config().type &&
        doc?.issuerid === config().issuer &&
        typeof doc?.uri === "string" &&
        doc.uri.length > 0,
    )
  )
    throw new Error("The selected issued document was not shared.");
  const { error } = await db
    .from("digilocker_checks")
    .upsert(
      { user_id: uid, verified_at: new Date().toISOString(), document_label: config().label },
      { onConflict: "user_id" },
    );
  if (error) throw new Error("Could not record verification. Start again.");
  return { verified: true };
}
