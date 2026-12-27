import { randomToken, hash, verifyStripeSignature, sameOrigin, activePlan } from "./security.mjs";

const json = (value, status=200, headers={}) => new Response(JSON.stringify(value), {
  status, headers: {"Content-Type":"application/json", "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff", ...headers}
});
const fail = (message, status=400) => json({error:message}, status);
const now = () => Math.floor(Date.now()/1000);
const stmt = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);
const first = (env, sql, ...args) => stmt(env,sql,...args).first();
const run = (env, sql, ...args) => stmt(env,sql,...args).run();
const plans = {pro:50000, studio:200000};
const prices = env => ({pack:env.STRIPE_PRICE_PACK, pro:env.STRIPE_PRICE_PRO, studio:env.STRIPE_PRICE_STUDIO});
const ready = env => !!(env.BILLING_ENABLED==="true" && env.LEGAL_APPROVED==="true" &&
  env.SUPPORT_EMAIL && env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
const cloudReady = env => !!(ready(env) && env.VOICE_SERVICE_URL && env.VOICE_SERVICE_TOKEN);
const authReady = env => !!(env.RESEND_API_KEY && env.MAIL_FROM && env.APP_ORIGIN);
function gumroadUrl(env) {
  try {
    const url=new URL(env.GUMROAD_PACK_URL);
    return url.protocol==="https:" && (url.hostname==="gumroad.com" || url.hostname.endsWith(".gumroad.com")) ? url.href : null;
  } catch {return null}
}

async function bodyText(request, limit) {
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > limit) throw Object.assign(Error("Request too large"), {status:413});
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks=[]; let size=0;
  while (true) {
    const {done,value}=await reader.read(); if (done) break;
    size+=value.length;
    if (size>limit) { await reader.cancel(); throw Object.assign(Error("Request too large"), {status:413}); }
    chunks.push(value);
  }
  const bytes=new Uint8Array(size); let offset=0;
  for (const chunk of chunks) {bytes.set(chunk,offset);offset+=chunk.length}
  return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
}
async function bodyJson(request, limit=8192) {
  try { return JSON.parse(await bodyText(request,limit)); }
  catch (e) { if(e.status) throw e; throw Object.assign(Error("Invalid JSON"),{status:400}); }
}
async function rate(env, key, limit, seconds) {
  const slot=Math.floor(now()/seconds);
  const bucket=await hash(key+":"+slot);
  const row=await first(env, `INSERT INTO rate_limits(bucket,count,expires_at) VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count`,bucket,(slot+1)*seconds);
  return row.count <= limit;
}
function cookie(request) {
  return (request.headers.get("Cookie") || "").split(";").map(s=>s.trim())
    .find(s=>s.startsWith("__Host-soundscape="))?.slice("__Host-soundscape=".length) || "";
}
async function user(request,env) {
  const token=cookie(request);
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  return first(env,`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>?`,await hash(token),now());
}
async function planFor(env,id) {
  const rows=await stmt(env,"SELECT plan,status FROM subscriptions WHERE user_id=?",id).all();
  return activePlan(rows.results);
}
async function hasPack(env,id) {
  return !!(await first(env,"SELECT session_id FROM purchases WHERE user_id=? AND revoked=0 LIMIT 1",id));
}
async function packFile(env) {
  return first(env,"SELECT * FROM pack_files WHERE object_key=?",env.PACK_OBJECT);
}
async function stripe(env,path, params=null, idempotency=null) {
  const headers={Authorization:"Bearer "+env.STRIPE_SECRET_KEY};
  if (params) headers["Content-Type"]="application/x-www-form-urlencoded";
  if (idempotency) headers["Idempotency-Key"]=idempotency;
  const r=await fetch("https://api.stripe.com/v1/"+path,{method:params?"POST":"GET",headers,body:params?new URLSearchParams(params):undefined});
  if (!r.ok) throw Error("Payment provider unavailable");
  return r.json();
}
async function priceDetails(env,plan) {
  const id=prices(env)[plan];
  if (!id || !/^price_[A-Za-z0-9]+$/.test(id)) return null;
  const price=await stripe(env,"prices/"+id);
  if (!price.active || price.currency!=="usd" || !Number.isInteger(price.unit_amount) || price.unit_amount<=0 ||
      (plan==="pack" ? price.type!=="one_time" :
        price.type!=="recurring" || price.recurring?.interval!=="month" || price.recurring?.interval_count!==1)) return null;
  return {amount:price.unit_amount,currency:price.currency};
}
async function syncSubscription(env,id) {
  const sub=await stripe(env,"subscriptions/"+encodeURIComponent(id));
  const uid=sub.metadata?.user_id, plan=sub.metadata?.plan;
  if (!uid || !Object.hasOwn(plans,plan)) return null;
  if (!(await first(env,"SELECT id FROM users WHERE id=?",uid))) return null;
  return stmt(env,`INSERT INTO subscriptions(stripe_id,user_id,plan,status,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(stripe_id) DO UPDATE SET status=excluded.status,plan=excluded.plan,updated_at=excluded.updated_at`,
    sub.id,uid,plan,sub.status,now());
}
async function webhook(request,env) {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) return fail("Billing unavailable",503);
  const raw=await bodyText(request,1000000);
  if (!await verifyStripeSignature(raw,request.headers.get("Stripe-Signature"),env.STRIPE_WEBHOOK_SECRET)) return fail("Invalid signature",400);
  let event; try {event=JSON.parse(raw)} catch {return fail("Invalid event")}
  if (!event.id || !event.type) return fail("Invalid event");
  if (await first(env,"SELECT id FROM webhook_events WHERE id=?",event.id)) return json({received:true});
  const obj=event.data?.object || {}; const changes=[];
  if (["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event.type)) {
    const uid=obj.client_reference_id;
    if (uid && await first(env,"SELECT id FROM users WHERE id=?",uid)) {
      if (obj.customer) changes.push(stmt(env,"UPDATE users SET stripe_customer=? WHERE id=?",obj.customer,uid));
      if (obj.mode==="payment" && obj.payment_status==="paid" && obj.metadata?.plan==="pack" && typeof obj.payment_intent==="string") {
        const payment=await stripe(env,"payment_intents/"+encodeURIComponent(obj.payment_intent)+"?expand[]=latest_charge");
        const charge=payment.latest_charge;
        if (payment.status==="succeeded" && charge && typeof charge==="object" && !charge.refunded &&
            !charge.disputed && !charge.amount_refunded)
          changes.push(stmt(env,`INSERT INTO purchases(session_id,user_id,payment_intent,revoked) VALUES(?,?,?,0)
            ON CONFLICT(session_id) DO NOTHING`,obj.id,uid,obj.payment_intent));
      }
      if (obj.mode==="subscription" && typeof obj.subscription==="string") {
        const sync=await syncSubscription(env,obj.subscription); if(sync) changes.push(sync);
      }
    }
  }
  if (["customer.subscription.created","customer.subscription.updated","customer.subscription.deleted"].includes(event.type)) {
    const sync=await syncSubscription(env,obj.id); if(sync) changes.push(sync);
  }
  if (event.type==="charge.refunded" && obj.payment_intent)
    changes.push(stmt(env,"UPDATE purchases SET revoked=1 WHERE payment_intent=?",obj.payment_intent));
  if (event.type==="charge.dispute.created" && obj.charge) {
    const charge=await stripe(env,"charges/"+encodeURIComponent(typeof obj.charge==="string"?obj.charge:obj.charge.id));
    if (charge.payment_intent) changes.push(stmt(env,"UPDATE purchases SET revoked=1 WHERE payment_intent=?",charge.payment_intent));
  }
  // D1 batch is transactional. A duplicate event racing this one rolls the batch back.
  changes.push(stmt(env,"INSERT INTO webhook_events(id,processed_at) VALUES(?,?)",event.id,now()));
  try {await env.DB.batch(changes)} catch(e) {
    if (!(await first(env,"SELECT id FROM webhook_events WHERE id=?",event.id))) throw e;
  }
  return json({received:true});
}
async function requestLogin(request,env) {
  if (!authReady(env)) return fail("Email sign-in is not configured",503);
  const ip=request.headers.get("CF-Connecting-IP") || "local";
  if (!await rate(env,"login-ip:"+ip,10,3600)) return fail("Try again later",429);
  const {email:raw}=await bodyJson(request);
  const email=typeof raw==="string"?raw.trim().toLowerCase():"";
  if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter a valid email");
  if (!await rate(env,"login-email:"+email,4,3600)) return json({sent:true});
  const token=randomToken();
  await run(env,"INSERT INTO login_tokens(token_hash,email,expires_at) VALUES(?,?,?)",await hash(token),email,now()+900);
  const link=env.APP_ORIGIN+"/login.html#token="+token;
  const sent=await fetch("https://api.resend.com/emails",{method:"POST",
    headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json"},
    body:JSON.stringify({from:env.MAIL_FROM,to:[email],subject:"Sign in to Soundscape Lab",
      text:"Open this link within 15 minutes to sign in to Soundscape Lab:\n"+link+"\nIf you did not request it, ignore this email."})});
  if (!sent.ok) return fail("Email delivery is temporarily unavailable",503);
  return json({sent:true});
}
async function confirmLogin(request,env) {
  const {token}=await bodyJson(request);
  if (typeof token!=="string" || !/^[a-f0-9]{64}$/.test(token)) return fail("Invalid sign-in link");
  const row=await first(env,"DELETE FROM login_tokens WHERE token_hash=? AND expires_at>? RETURNING email",await hash(token),now());
  if (!row) return fail("Sign-in link expired or already used",401);
  await run(env,"INSERT INTO users(id,email,created_at) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING",crypto.randomUUID(),row.email,now());
  const u=await first(env,"SELECT id FROM users WHERE email=?",row.email);
  const session=randomToken();
  await run(env,"INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)",await hash(session),u.id,now()+2592000);
  return json({ok:true},200,{"Set-Cookie":"__Host-soundscape="+session+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000"});
}
async function checkout(request,env,u) {
  const {plan}=await bodyJson(request);
  if (!["pack","pro","studio"].includes(plan) || !prices(env)[plan] || !ready(env)) return fail("Product unavailable",503);
  if (plan==="pack" && !await packFile(env)) return fail("Pack unavailable",503);
  if (plan!=="pack" && !cloudReady(env)) return fail("Cloud services are not configured",503);
  if (!await priceDetails(env,plan)) return fail("Product price is not configured",503);
  if (plan==="pack" && await hasPack(env,u.id)) return fail("You already own this pack",409);
  if (plan!=="pack" && await planFor(env,u.id)) return fail("Manage your existing subscription in billing",409);
  if (!await rate(env,"checkout:"+u.id,12,3600)) return fail("Try again later",429);
  const params={mode:plan==="pack"?"payment":"subscription", "line_items[0][price]":prices(env)[plan],
    "line_items[0][quantity]":"1",client_reference_id:u.id,"metadata[plan]":plan,
    success_url:env.APP_ORIGIN+"/?checkout=success#creator",cancel_url:env.APP_ORIGIN+"/?checkout=cancel#creator"};
  if (u.stripe_customer) params.customer=u.stripe_customer; else params.customer_email=u.email;
  if (plan!=="pack") {params["subscription_data[metadata][user_id]"]=u.id;params["subscription_data[metadata][plan]"]=plan}
  const session=await stripe(env,"checkout/sessions",params,"soundscape-"+u.id+"-"+plan+"-"+Math.floor(now()/300));
  return json({url:session.url});
}
async function projectRoute(request,env,u,path,plan) {
  if (!plan) return fail("A cloud subscription is required",403);
  const id=path.split("/")[1], limit=plan==="studio"?100:10;
  if (request.method==="GET" && !id) {
    const rows=await stmt(env,"SELECT id,name,updated_at FROM projects WHERE user_id=? ORDER BY updated_at DESC",u.id).all();
    return json({projects:rows.results,limit});
  }
  if (request.method==="GET" && id) {
    const row=await first(env,"SELECT name,data FROM projects WHERE id=? AND user_id=?",id,u.id);
    return row?json({name:row.name,project:JSON.parse(row.data)}):fail("Not found",404);
  }
  if (request.method==="DELETE" && id) {
    await run(env,"DELETE FROM projects WHERE id=? AND user_id=?",id,u.id); return json({ok:true});
  }
  if (request.method==="POST" && !id) {
    const data=await bodyJson(request,1500000);
    if (typeof data.name!=="string" || !data.name.trim() || data.name.length>80 ||
        data.project?.version!==1 || !Array.isArray(data.project.tracks)) return fail("Invalid project");
    const idNew=crypto.randomUUID();
    const result=await run(env,`INSERT INTO projects(id,user_id,name,data,updated_at)
      SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM projects WHERE user_id=?) < ?`,
      idNew,u.id,data.name.trim(),JSON.stringify(data.project),now(),u.id,limit);
    if (!result.meta.changes) return fail("Project limit reached",409);
    return json({id:idNew});
  }
  return fail("Not found",404);
}
async function voice(request,env,u,plan) {
  if (!plan || !cloudReady(env)) return fail("Cloud narration is unavailable",403);
  const {text,voice:voiceId}=await bodyJson(request);
  if (typeof text!=="string" || !text.trim() || text.length>2000 ||
      typeof voiceId!=="string" || !/^[a-z]{2}_[a-z0-9_]+$/.test(voiceId)) return fail("Invalid narration");
  const month=new Date().toISOString().slice(0,7), quota=plans[plan];
  const row=await first(env,`INSERT INTO usage(user_id,month,characters) VALUES(?,?,?)
    ON CONFLICT(user_id,month) DO UPDATE SET characters=characters+excluded.characters
    WHERE characters+excluded.characters<=? RETURNING characters`,u.id,month,text.length,quota);
  if (!row) return fail("Monthly narration limit reached",429);
  try {
    const target=new URL(env.VOICE_SERVICE_URL);
    if (target.protocol!=="https:") throw Error("HTTPS required");
    const result=await fetch(target,{method:"POST",headers:{Authorization:"Bearer "+env.VOICE_SERVICE_TOKEN,"Content-Type":"application/json"},
      body:JSON.stringify({text,voice:voiceId}),redirect:"error"});
    if (!result.ok || !result.headers.get("Content-Type")?.includes("audio/wav")) throw Error("Voice service unavailable");
    return new Response(result.body,{headers:{"Content-Type":"audio/wav","Cache-Control":"no-store","Content-Disposition":'attachment; filename="narration.wav"'}});
  } catch(e) {
    await run(env,"UPDATE usage SET characters=MAX(0,characters-?) WHERE user_id=? AND month=?",text.length,u.id,month);
    return fail("Narration service unavailable",503);
  }
}

export default {
  async fetch(request,env) {
    const url=new URL(request.url), path=url.pathname;
    if (!path.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      if (path==="/api/commerce/webhook" && request.method==="POST") return await webhook(request,env);
      if (request.method!=="GET" && !sameOrigin(request,env.APP_ORIGIN)) return fail("Origin rejected",403);
      if (path==="/api/commerce/config" && request.method==="GET") {
        const available={};
        if (ready(env) && authReady(env)) {
          for (const plan of ["pack","pro","studio"]) {
            const service=plan==="pack" ? !!(await packFile(env)) : cloudReady(env);
            if (service) available[plan]=await priceDetails(env,plan);
          }
        }
        return json({auth:authReady(env),prices:available,support:env.SUPPORT_EMAIL||null,packStoreUrl:gumroadUrl(env)});
      }
      if (path==="/api/commerce/login" && request.method==="POST") return await requestLogin(request,env);
      if (path==="/api/commerce/confirm" && request.method==="POST") return await confirmLogin(request,env);
      const u=await user(request,env);
      if (!u) return fail("Sign in required",401);
      if (path==="/api/commerce/logout" && request.method==="POST") {
        await run(env,"DELETE FROM sessions WHERE token_hash=?",await hash(cookie(request)));
        return json({ok:true},200,{"Set-Cookie":"__Host-soundscape=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0"});
      }
      if (path==="/api/commerce/account" && request.method==="DELETE") {
        if (await planFor(env,u.id)) return fail("Cancel your subscription before deleting your account",409);
        await env.DB.batch([
          stmt(env,"DELETE FROM projects WHERE user_id=?",u.id),
          stmt(env,"DELETE FROM usage WHERE user_id=?",u.id),
          stmt(env,"DELETE FROM purchases WHERE user_id=?",u.id),
          stmt(env,"DELETE FROM subscriptions WHERE user_id=?",u.id),
          stmt(env,"DELETE FROM sessions WHERE user_id=?",u.id),
          stmt(env,"DELETE FROM login_tokens WHERE email=?",u.email),
          stmt(env,"DELETE FROM users WHERE id=?",u.id)
        ]);
        return json({ok:true},200,{"Set-Cookie":"__Host-soundscape=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0"});
      }
      const plan=await planFor(env,u.id);
      if (path==="/api/commerce/me" && request.method==="GET") {
        const usage=await first(env,"SELECT characters FROM usage WHERE user_id=? AND month=?",u.id,new Date().toISOString().slice(0,7));
        return json({email:u.email,plan,pack:await hasPack(env,u.id),characters:usage?.characters||0,quota:plans[plan]||0});
      }
      if (path==="/api/commerce/checkout" && request.method==="POST") return await checkout(request,env,u);
      if (path==="/api/commerce/portal" && request.method==="POST") {
        if (!ready(env) || !u.stripe_customer) return fail("No billing account",404);
        const portal=await stripe(env,"billing_portal/sessions",{customer:u.stripe_customer,return_url:env.APP_ORIGIN+"/#creator"});
        return json({url:portal.url});
      }
      if (path==="/api/commerce/pack" && request.method==="GET") {
        if (!await hasPack(env,u.id)) return fail("Purchase required",403);
        const object=await packFile(env);
        if (!object) return fail("Pack unavailable",503);
        const chunks=await stmt(env,`SELECT data FROM pack_chunks WHERE object_key=? AND chunk_index<?
          ORDER BY chunk_index`,env.PACK_OBJECT,object.chunk_count).all();
        if (chunks.results.length!==object.chunk_count) return fail("Pack unavailable",503);
        const stream=new ReadableStream({start(controller) {
          for (const chunk of chunks.results) controller.enqueue(new Uint8Array(chunk.data));
          controller.close();
        }});
        return new Response(stream,{headers:{"Content-Type":"application/zip","Cache-Control":"no-store",
          "Content-Length":String(object.byte_size),
          "Content-Disposition":'attachment; filename="soundscape-creator-pack-v1.zip"'}});
      }
      if (path==="/api/commerce/projects" || /^\/api\/commerce\/projects\/[a-f0-9-]{36}$/.test(path))
        return await projectRoute(request,env,u,path.slice("/api/commerce/".length),plan);
      if (path==="/api/commerce/voice" && request.method==="POST") return await voice(request,env,u,plan);
      return fail("Not found",404);
    } catch(e) {
      console.error("Commerce request failed:",e.status || 500);
      return fail(e.status===400||e.status===413?e.message:"Service unavailable",e.status||503);
    }
  },
  async scheduled(event,env) {
    await env.DB.batch(["login_tokens","sessions","rate_limits"].map(t=>stmt(env,"DELETE FROM "+t+" WHERE expires_at<=?",now())));
  }
};
