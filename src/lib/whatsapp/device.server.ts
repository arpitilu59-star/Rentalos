import { X509Certificate, createHash, verify, randomBytes } from "node:crypto";
import { fromBER, ObjectIdentifier, Constructed, OctetString, Integer, Boolean as AsnBoolean } from "asn1js";
import { getAdmin } from "./db";
import { z } from "zod";

export const apps = {
  tenant: { play: "44dc0da2dd1c8bfd11ec812849ea4eefe622841fab0f7e8579dcec93a8bf00b7", name: "in.rentalos.app", signer: "d5238609ab70232fa64f2f7313c98cb749984b37d9c098a3c50a5694c3172749" },
  landlord: { play: "57990af9d52f1a13e9d2bdf04b8ab98b9fda994b2a82e660ceb73c42b68571cc", name: "in.rentalos.rentdesk", signer: "a8b83b2276f19926e672632ac74dd1e602907f03e78ef262572211c9ccae7567" },
};
export type Portal = keyof typeof apps;
export function trustedRelease(role:Portal,name:string,version:number,signer:string){
  const app=apps[role];
  if (version === 18 || version === 19 || version === 20 || version === 21 || version === 22 || version === 23 || version === 24) return name === app.name && (signer === app.signer || signer === app.play);
  return name===app.name && ((signer===app.signer && [14,15,16,17].includes(version)) ||
    (signer===app.play && [16,17].includes(version)));
}
const roleSchema = z.enum(["tenant","landlord"]);
export const proofSchema = z.object({
  nonce:z.string().regex(/^[a-f0-9]{64}$/),
  chain:z.array(z.string().min(100).max(12000)).min(2).max(7),
  signature:z.string().min(64).max(160),
});
export const ownNumber = (v:unknown) => {
  const raw = String(v ?? "").replace(/[ ()-]/g,"");
  const number = /^[6-9]\d{9}$/.test(raw) ? "+91" + raw
    : /^91[6-9]\d{9}$/.test(raw) ? "+" + raw : raw;
  if (!/^\+[1-9]\d{7,14}$/.test(number) || number.slice(1) === process.env.META_WHATSAPP_CHAT_NUMBER)
    throw Error("Enter your own WhatsApp number with country code.");
  return number;
};
const hash = (v:Buffer|string) => createHash("sha256").update(v).digest("hex");
function check(ok:unknown): asserts ok {
  if (!ok) throw new Error("Device verification failed. Use the official RentalOS app on a supported phone or contact support@rentalos.in.");
}
let cached: {until:number; roots:string[]; revoked:Set<string>} | undefined;
async function trust() {
  if (cached && cached.until>Date.now()) return cached;
  const [root, status] = await Promise.all(["root","status"].map(path=>fetch(
    "https://android.googleapis.com/attestation/"+path,{signal:AbortSignal.timeout(6500),redirect:"error"}
  )));
  check(root.ok && status.ok);
  const roots = z.array(z.string()).min(1).parse(await root.json());
  const entries = z.object({entries:z.record(z.string(),z.unknown())}).parse(await status.json());
  cached = {until:Date.now()+15*60_000,roots:roots.map(pem=>pem.replace(/-----[A-Z ]+-----|\s/g,"")),revoked:new Set(Object.keys(entries.entries).map(s=>s.toLowerCase()))};
  return cached;
}
type Node = ReturnType<typeof fromBER>["result"];
function parse(buffer:Buffer) {
  const r=fromBER(Uint8Array.from(buffer).buffer);
  check(r.offset===buffer.length);
  return r.result;
}
function children(n:Node): Node[] {
  check(n && n.idBlock.isConstructed);
  return (n as Constructed).valueBlock.value;
}
function tag(list:Node[],n:number) {
  const hits=list.filter(x=>x.idBlock.tagClass===3 && x.idBlock.tagNumber===n);
  check(hits.length===1);
  return children(hits[0])[0];
}
function octets(n:Node) {
  check(n instanceof OctetString && !n.idBlock.isConstructed);
  return Buffer.from(n.valueBlock.valueHexView);
}
function integer(n:Node) {
  check(n instanceof Integer && !n.valueBlock.isHexOnly);
  return n.valueBlock.valueDec;
}
function extension(cert:X509Certificate) {
  const tbs=children(children(parse(cert.raw))[0]);
  if(!tbs.some(n=>n.idBlock.tagClass===3 && n.idBlock.tagNumber===3))return null;
  const extensions=children(tag(tbs,3)).map(children).filter(([oid])=>
    oid instanceof ObjectIdentifier && oid.valueBlock.toString()==="1.3.6.1.4.1.11129.2.1.17");
  if(!extensions.length)return null;
  check(extensions.length===1);
  return children(parse(octets(extensions[0].at(-1)!)));
}
export async function verifyDevice(input:unknown, role:Portal) {
  const proof=proofSchema.parse(input);
  const chain=proof.chain.map(b64=>new X509Certificate(Buffer.from(b64,"base64"))).reverse();
  const {roots,revoked}=await trust();
  check(roots.includes(chain[0].raw.toString("base64")));
  const now=Date.now();
  for(const [i,cert] of chain.entries()){
    const serial=cert.serialNumber.toLowerCase().replace(/^0+/,"") || "0";
    check(!revoked.has(serial) && Date.parse(cert.validFrom)<=now && Date.parse(cert.validTo)>now);
    if(i>0){
      const issuer=chain[i-1];
      check(issuer.ca && cert.checkIssued(issuer) && cert.verify(issuer.publicKey));
    }
    // Reject any child below the first attested key, even if it supplies a second extension.
    if(i<chain.length-1)check(!extension(cert));
  }
  const leaf=chain.at(-1)!;
  const desc=extension(leaf);
  check(desc && desc.length===8 && [1,2].includes(integer(desc[1])) && [1,2].includes(integer(desc[3])));
  const challenge=Buffer.from(proof.nonce,"hex");
  check(octets(desc[4]).equals(challenge));
  const hw=children(desc[7]);
  const boot=children(tag(hw,704));
  check(boot[1] instanceof AsnBoolean && boot[1].valueBlock.value && integer(boot[2])===0);
  check(integer(tag(hw,702))===0);
  const app=children(parse(octets(tag(children(desc[6]),709))));
  const packages=children(app[0]),signers=children(app[1]);
  check(packages.length===1 && signers.length===1);
  const [name, version]=children(packages[0]);
  check(trustedRelease(role,octets(name).toString(),integer(version),octets(signers[0]).toString("hex")));
  check(leaf.publicKey.asymmetricKeyType==="ec" &&
    verify("sha256",challenge,leaf.publicKey,Buffer.from(proof.signature,"base64")));
  return {key: hash(leaf.publicKey.export({type:"spki",format:"der"})), version: integer(version)};
}
export async function activationChallenge(user:string,body:Record<string,unknown>) {
  const role=roleSchema.parse(body.role);
  const phone=ownNumber(body.phone);
  const nonce=randomBytes(32).toString("hex");
  const db=await getAdmin();
  const {data,error}=await db.rpc("wa_begin_activation",{_user:user,_role:role,_phone:phone,_nonce:hash(nonce)});
  if (error) {
    console.error("[whatsapp] activation check failed", error.code);
    throw Error("WhatsApp connection is temporarily unavailable. Please retry shortly.");
  }
  if (!data) {
    const { data: member, error: lookup } = await db.rpc("wa_role_ok", {_user:user, _role:role});
    if (lookup) throw Error("WhatsApp connection is temporarily unavailable. Please retry shortly.");
    if (!member) throw Error("Verify your sign-in email or phone, then reopen this app to connect WhatsApp.");
    const {data: existing, error:readError} = await db.from("whatsapp_links").select("phone_e164").eq("user_id",user).eq("verified",true).maybeSingle();
    if (readError) throw Error("Could not check your WhatsApp number. Try again.");
    if (existing && existing.phone_e164 !== phone) throw Error("Use your already linked WhatsApp number, or unlink it in your other profile first.");
    throw Error("Wait 30 seconds before requesting another connection.");
  }
  return {nonce};
}
export async function consumeActivation(user:string, body:Record<string,unknown>) {
  const role=roleSchema.parse(body.role);
  const phone=ownNumber(body.phone);
  const proof=proofSchema.safeParse(body.proof);
  if(!proof.success)throw Error("Update your RentalOS app to connect WhatsApp.");
  const db=await getAdmin();
  const nonce=hash(proof.data.nonce);
  const {data,error}=await db.from("wa_mobile_challenges").delete().eq("user_id",user)
    .eq("role",role).eq("phone",phone).eq("nonce_hash",nonce)
    .gt("expires_at",new Date().toISOString()).select("user_id").maybeSingle();
  check(data&&!error);
  return {role, phone, ...await verifyDevice(proof.data,role)};
}
