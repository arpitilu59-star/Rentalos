/**
 * Thin client for the OFFICIAL Meta WhatsApp Cloud API (Graph API).
 * Server-side only. Never import from client code.
 *
 * Mock mode: when META_WHATSAPP_ACCESS_TOKEN or META_WHATSAPP_PHONE_NUMBER_ID
 * is missing, nothing leaves the server — we log and return a mock id.
 * This is NOT live connectivity.
 *
 * Errors never throw: callers get { ok:false, error, retryable }.
 */

export type SendResult =
  { ok: true; id: string; mocked: boolean } | { ok: false; error: string; retryable: boolean };

const REQUEST_TIMEOUT_MS = 10_000;

const automationSender = () => ({
  token: process.env.META_WHATSAPP_ACCESS_TOKEN,
  id: process.env.META_WHATSAPP_PHONE_NUMBER_ID,
});

const verificationSender = () => ({
  token: process.env.META_OTP_ACCESS_TOKEN,
  id: process.env.META_OTP_PHONE_NUMBER_ID,
});

export function isVerificationConfigured(): boolean {
  const { token, id } = verificationSender();
  return Boolean(token && id && process.env.META_WHATSAPP_AUTH_TEMPLATE);
}

export function isMetaConfigured(): boolean {
  return Boolean(
    process.env.META_WHATSAPP_ACCESS_TOKEN && process.env.META_WHATSAPP_PHONE_NUMBER_ID,
  );
}

/** Meta acknowledges a receipt with success=true, not an outbound message id. */
export async function markIncomingRead(messageId: string): Promise<boolean> {
  const { id, token } = automationSender();
  if (!token || !id || !messageId || messageId.length > 512) return false;
  const version = process.env.META_GRAPH_API_VERSION || "v25.0";
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${id}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: messageId }),
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok && (await res.json()).success === true) return true;
    console.warn("[whatsapp] read receipt rejected", res.status);
  } catch {
    console.warn("[whatsapp] read receipt unavailable");
  }
  return false;
}

/** Digits only, as the Cloud API expects (no "+"). Returns null if not plausible. */
export function toMetaPhone(e164: string): string | null {
  const digits = (e164 ?? "").replace(/[^\d]/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

async function post(payload: Record<string, unknown>, label: string, sender = automationSender()): Promise<SendResult> {
  if (!sender.id || !sender.token) {
    console.info(
      `[WHATSAPP MOCK MODE] ${label} (no message sent — Meta credentials not configured)`,
    );
    return { ok: true, id: `mock_${crypto.randomUUID()}`, mocked: true };
  }
  const version = process.env.META_GRAPH_API_VERSION || "v25.0";
  const url = `https://graph.facebook.com/${version}/${sender.id}/messages`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sender.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
      signal: ctrl.signal,
    });
    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };
    if (!res.ok || !json.messages?.[0]?.id) {
      if(label==="pg_invite")return {ok:false,error:res.ok||res.status>=500?"uncertain":"rejected",retryable:res.status===429};
      const msg = json.error?.message ?? `HTTP ${res.status}`;
      console.error(`[whatsapp] ${label} failed: ${msg}`);
      // 429 / 5xx are worth retrying; 4xx (bad template, bad number) are not.
      return {
        ok: false,
        error: msg.slice(0, 300),
        retryable: res.status === 429 || res.status >= 500,
      };
    }
    return { ok: true, id: json.messages[0].id, mocked: false };
  } catch (e) {
    if(label==="pg_invite")return {ok:false,error:"uncertain",retryable:false};
    const msg =
      e instanceof Error
        ? e.name === "AbortError"
          ? "Request timed out"
          : e.message
        : "Network error";
    console.error(`[whatsapp] ${label} network error: ${msg}`);
    return { ok: false, error: msg.slice(0, 300), retryable: true };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Meta rejects template variables that contain newlines/tabs, 4+ consecutive
 * spaces, or are empty. Normalise so a multi-line notification body can't
 * make the whole send fail.
 */
export function cleanParam(v: unknown): string {
  const t = String(v ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, 1000);
  return t || "-";
}

export async function sendTemplateMessage(
  toE164: string,
  template: string,
  params: string[] = [],
  language = process.env["META_TEMPLATE_LANGUAGE_" + template.toUpperCase()] || process.env.META_TEMPLATE_LANGUAGE || "en_US",
): Promise<SendResult> {
  const to = toMetaPhone(toE164);
  if (!to) return { ok: false, error: "Invalid phone number", retryable: false };
  return post(
    {
      to,
      type: "template",
      template: {
        name: template,
        language: { code: language },
        components: params.length
          ? [
              {
                type: "body",
                parameters: params.map((p) => ({ type: "text", text: cleanParam(p) })),
              },
            ]
          : [],
      },
    },
    `template:${template}`,
  );
}

/** Authentication templates work before a customer opens a 24h service window. */
export async function sendVerificationCode(toE164: string, code: string): Promise<SendResult> {
  const to = toMetaPhone(toE164);
  if (!to || !/^\d{6}$/.test(code)) {
    return { ok: false, error: "Invalid verification request", retryable: false };
  }
  const template = process.env.META_WHATSAPP_AUTH_TEMPLATE;
  if (!isVerificationConfigured() || !template) {
    return { ok: false, error: "WhatsApp verification is not configured", retryable: false };
  }
  return post(
    {
      to,
      type: "template",
      template: {
        name: template,
        language: { code: process.env.META_OTP_LANGUAGE || process.env.META_TEMPLATE_LANGUAGE || "en_US" },
        components: [
          { type: "body", parameters: [{ type: "text", text: code }] },
          {
            type: "button",
            sub_type: "url",
            index: "0",
            parameters: [{ type: "text", text: code }],
          },
        ],
      },
    },
    "verification",
    verificationSender(),
  );
}

/** Free-form text — only deliverable inside the 24h customer-service window. */
export async function sendTextMessage(toE164: string, body: string): Promise<SendResult> {
  const to = toMetaPhone(toE164);
  if (!to) return { ok: false, error: "Invalid phone number", retryable: false };
  return post(
    { to, type: "text", text: { body: body.slice(0, 4000), preview_url: false } },
    "text",
  );
}

/** Upload the server-generated PDF to Meta. No public file URL or client-supplied recipient. */
export async function sendBillDocument(phone:string, bytes:Uint8Array, reference:string, template?:{name:string; language:string}): Promise<SendResult> {
  const to=toMetaPhone(phone);
  const sender=automationSender();
  if(!to || !sender.id || !sender.token || !/^[a-f0-9]{8}$/.test(reference) ||
    bytes.length>10_000_000 || new TextDecoder().decode(bytes.subarray(0,5))!=="%PDF-")
    return {ok:false,error:"Invalid document or messaging configuration",retryable:false};
  const url="https://graph.facebook.com/"+(process.env.META_GRAPH_API_VERSION || "v25.0")+"/"+sender.id+"/media";
  const filename="RentalOS-Bill-"+reference+".pdf";
  const form=new FormData();
  form.set("messaging_product","whatsapp");
  form.set("type","application/pdf");
  form.set("file",new Blob([Uint8Array.from(bytes)],{type:"application/pdf"}),filename);
  try {
    const response=await fetch(url,{method:"POST",redirect:"error",body:form,
      headers:{Authorization:"Bearer "+sender.token},signal:AbortSignal.timeout(15000)});
    const media=await response.json() as {id?:string};
    if(!response.ok || !media.id || !/^\d+$/.test(media.id)) throw Error("Media upload failed");
    const document={id:media.id,filename};
    if(template) return post({to,type:"template",template:{name:template.name,language:{code:template.language},
      components:[{type:"header",parameters:[{type:"document",document}]}]}},"bill_pdf_template");
    return post({to,type:"document",document:{...document,caption:"Your RentalOS rent bill. Open RentalOS to check payments and your current balance."}},"bill_pdf");
  }catch{
    return {ok:false,error:"Could not upload this bill to WhatsApp.",retryable:false};
  }
}

export async function sendMeterPhoto(phone:string,link:string,caption:string):Promise<SendResult>{
 const to=toMetaPhone(phone);
 const url=new URL(link);
 if(!to||url.protocol!=="https:"||url.origin!==new URL(process.env.SUPABASE_URL!).origin||!url.pathname.startsWith("/storage/v1/object/sign/meter-photos/"))
   return {ok:false,error:"Invalid photo reference",retryable:false};
 return post({to,type:"image",image:{link,caption:caption.slice(0,1000)}},"meter photo");
}

/** Customer-initiated account linking. No OTP or outgoing template is sent here. */
export async function sendLoginConfirmation(phone:string, ref:string, nonce:string, portal:string, signup:boolean) {
  return post({to:phone.slice(1),type:"interactive",interactive:{
    type:"button",body:{text:"RentalOS "+portal+" · "+(signup?"Create account":"Sign in")+"\nApproval connects this profile to WhatsApp chat. Alerts stay optional. STOP pauses chat. Approve only if YOU just started this request on your own device. Anyone who sent you a link could access your account. If unsure, cancel. Reference "+ref.slice(-6)},
    action:{buttons:[
      {type:"reply",reply:{id:"wa-login:yes:"+ref+":"+nonce,title:signup?"Confirm signup":"Approve login"}},
      {type:"reply",reply:{id:"wa-login:no:"+ref+":"+nonce,title:"Cancel"}}
    ]}
  }},"login confirmation");
}

export async function sendPairingQuestion(phone: string, challenge: string, nonce: string, account = "RentalOS") {
  const to = toMetaPhone(phone);
  if (!to) throw new Error("Invalid WhatsApp number.");
  return post({
    to, type: "interactive",
    interactive: {
      type: "button",
      body: { text: account+"\nIf you made this request in your own RentalOS app, send START to link and enable commands. Alerts are optional. If someone forwarded a link, choose Cancel. STOP pauses chat." },
      action: { buttons: [
        { type: "reply", reply: { id: "rentalos:link:" + challenge + ":" + nonce, title: "Link my number" } },
        { type: "reply", reply: { id: "rentalos:cancel:" + challenge + ":" + nonce, title: "Cancel" } },
      ] },
    },
  }, "profile linking");
}

export async function sendTenantAccess(phone:string,job:string) {
  return post({to:phone.slice(1),type:"template",biz_opaque_callback_data:"access:"+job,
    template:{name:"rentalos_tenant_access_v1",language:{code:"hi"},components:[
      {type:"button",sub_type:"quick_reply",index:"1",parameters:[{type:"payload",payload:"pg_wrong"}]}
    ]}},"pg_invite");
}

export async function sendPgTemplate(phone:string,token:string,job:string){
  return post({to:phone.slice(1),type:"template",biz_opaque_callback_data:"pg:"+job,
   template:{name:"rentalos_tenant_invite_v1",language:{code:"hi"},components:[
   {type:"button",sub_type:"url",index:"0",parameters:[{type:"text",text:token}]},
   {type:"button",sub_type:"quick_reply",index:"1",parameters:[{type:"payload",payload:"pg_wrong"}]}
  ]}},"pg_invite");
}
