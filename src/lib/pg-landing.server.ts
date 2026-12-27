// Private invite values are URL fragments. A GET, scanner or Open Graph preview
// cannot redeem, query or record an invitation. The app uses the verified phone.
export function joinLanding(path: string) {
  const shared = /^\/join\/property\/[0-9a-f-]{36}$/i.test(path);
  const valid = shared || path === "/join/" || path === "/join";
  const dest = shared ? path : "/join/";
  const nonce = crypto.randomUUID();
  const headers = {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "private, no-store, max-age=0",
    "referrer-policy": "no-referrer",
    "x-robots-tag": "noindex, nofollow",
    "x-content-type-options": "nosniff",
    "content-security-policy":
      "default-src 'none'; style-src 'nonce-" +
      nonce +
      "'; script-src 'nonce-" +
      nonce +
      "'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  };
  if (!valid)
    return new Response("Open RentalOS Tenant and check your invitations.", {
      status: 404,
      headers,
    });
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Join your PG · RentalOS</title>' +
      '<style nonce="' +
      nonce +
      '">body{background:#fbf6f0;color:#2d1e22;margin:0;padding:6vh 1.25rem;font:1.05rem/1.55 system-ui}main{max-width:29rem;margin:auto;padding:1.6rem;border:1px solid #e7d7d6;background:white;border-radius:1.5rem}h1{font:2.5rem Georgia;margin:.6em 0}strong{color:#78263e}a,button{font:inherit;font-weight:600;box-sizing:border-box;border:1px solid #78263e;border-radius:1rem;background:white;color:#78263e;display:block;width:100%;margin:.8rem 0;text-align:center;padding:.75rem;text-decoration:none}a:first-of-type{color:white;background:#78263e}small{overflow-wrap:anywhere}p{color:#69595d}</style>' +
      "<main><strong>RentalOS · Tenant</strong><h1>Join your PG</h1><p>Sign in to RentalOS and verify the mobile number you gave at admission in Profile. Review the room and bed before you join.</p>" +
      (shared
        ? "<p>Open the app to request a private invitation. You can also join without WhatsApp. Scanning this QR does not give permission.</p>"
        : "") +
      '<a href="intent://www.rentalos.in' +
      dest +
      '#Intent;scheme=https;package=in.rentalos.app;end">Open Tenant app</a>' +
      '<a href="https://www.rentalos.in/test" rel="noreferrer">Get the Tenant update on Google Play</a><p>PG joining requires version 1.5.8 or later. During testing, use your invited Google account. For access, contact support@rentalos.in.</p>' +
      "<p>After installing the latest version, open Home → Join your PG. " +
      (shared ? "Scan this QR again to request WhatsApp delivery. " : "") +
      "If the app does not open, copy this link into your Android browser.</p>" +
      '<button id="copy">Copy safe link</button><small id="url">https://www.rentalos.in' +
      dest +
      "</small><p>Need help or using another device? Contact support@rentalos.in.</p></main>" +
      '<script nonce="' +
      nonce +
      '">history.replaceState(null,"",location.pathname);document.getElementById("copy").onclick=async function(){try{await navigator.clipboard.writeText(document.getElementById("url").textContent);this.textContent="Copied"}catch{this.textContent="Select the address below to copy"}}</script></html>',
    { headers },
  );
}
