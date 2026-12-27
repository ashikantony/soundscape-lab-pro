const encoder = new TextEncoder();
export const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const hash = async value => hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
export function equalHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export async function verifyStripeSignature(body, header, secret, now = Math.floor(Date.now()/1000)) {
  if (!secret || !header) return false;
  const fields = header.split(",").map(x => x.split("="));
  const timestamp = fields.find(([k]) => k === "t")?.[1];
  if (!/^\d+$/.test(timestamp || "") || Math.abs(now - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, encoder.encode(timestamp + "." + body)));
  return fields.some(([k,v]) => k === "v1" && /^[a-f0-9]{64}$/.test(v || "") && equalHex(expected,v));
}
export function sameOrigin(request, origin) {
  return !!origin && request.headers.get("Origin") === origin && new URL(request.url).origin === origin;
}
export function activePlan(rows) {
  const active = rows.filter(r => ["active","trialing"].includes(r.status));
  return active.some(r => r.plan === "studio") ? "studio" : active.some(r => r.plan === "pro") ? "pro" : null;
}
