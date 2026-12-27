import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import worker from "../commerce/src/worker.mjs";
import { verifyStripeSignature, activePlan, sameOrigin } from "../commerce/src/security.mjs";

class D1 {
  constructor() {
    this.db=new DatabaseSync(":memory:");
    this.db.exec(readFileSync(new URL("../commerce/migrations/0001_init.sql",import.meta.url),"utf8"));
    this.db.exec(readFileSync(new URL("../commerce/migrations/0002_private_packs.sql",import.meta.url),"utf8"));
    this.db.prepare("INSERT INTO pack_files VALUES(?,?,?,?)").run("pack.zip",1,8,"test");
    this.db.prepare("INSERT INTO pack_chunks VALUES(?,?,?)").run("pack.zip",0,new TextEncoder().encode("zip-data"));
  }
  prepare(sql) {
    const db=this.db;
    return {bind(...args) {
      const statement=db.prepare(sql);
      return {
        async first(){return statement.get(...args)||null},
        async all(){return {results:statement.all(...args)}},
        async run(){const result=statement.run(...args);return {meta:{changes:Number(result.changes)}}}
      };
    }};
  }
  async batch(statements) {
    this.db.exec("BEGIN");
    try {const results=[];for(const s of statements)results.push(await s.run());this.db.exec("COMMIT");return results}
    catch(e){this.db.exec("ROLLBACK");throw e}
  }
}
const origin="https://studio.example";
const signature=(body,secret,t=Math.floor(Date.now()/1000))=>"t="+t+",v1="+createHmac("sha256",secret).update(t+"."+body).digest("hex");
test("Stripe signatures reject tampering and old timestamps",async()=>{
  const body='{"id":"evt_1"}',secret="test-secret";
  assert.equal(await verifyStripeSignature(body,signature(body,secret),secret),true);
  assert.equal(await verifyStripeSignature(body+" ",signature(body,secret),secret),false);
  assert.equal(await verifyStripeSignature(body,signature(body,secret,1),secret),false);
  assert.equal(activePlan([{plan:"studio",status:"canceled"},{plan:"pro",status:"active"}]),"pro");
  assert.equal(sameOrigin(new Request(origin,{headers:{Origin:"https://evil.example"}}),origin),false);
});

test("email sign-in, checkout fulfillment, isolation and refund",async()=>{
  const DB=new D1();
  const env={DB,APP_ORIGIN:origin,MAIL_FROM:"test@example.com",RESEND_API_KEY:"test",
    BILLING_ENABLED:"true",LEGAL_APPROVED:"true",SUPPORT_EMAIL:"support@example.com",
    STRIPE_SECRET_KEY:"test",STRIPE_WEBHOOK_SECRET:"whsec_test",STRIPE_PRICE_PACK:"price_pack",
    STRIPE_PRICE_PRO:"price_pro",VOICE_SERVICE_URL:"https://voice.example/synthesize",
    VOICE_SERVICE_TOKEN:"test",PACK_OBJECT:"pack.zip",PACKS:{
      async head(){return {}},async get(){return {body:"zip-data"}}
    }};
  const original=globalThis.fetch;let mail="",checkout="";
  globalThis.fetch=async(url,options={})=>{
    const path=String(url);
    if(path==="https://api.resend.com/emails"){mail=JSON.parse(options.body).text;return Response.json({id:"mail"})}
    if(path.includes("/prices/"))return Response.json({active:true,type:path.endsWith("pack")?"one_time":"recurring",
      unit_amount:999,currency:"usd",recurring:{interval:"month",interval_count:1}});
    if(path.endsWith("/checkout/sessions")){checkout=String(options.body);return Response.json({url:"https://checkout.stripe.com/test"})}
    if(path.includes("/payment_intents/"))return Response.json({status:"succeeded",latest_charge:{refunded:false,disputed:false,amount_refunded:0}});
    throw Error("Unexpected fetch "+path);
  };
  const call=(path,method="GET",data,token="",requestOrigin=origin,extra={})=>{
    const headers={...extra};
    if(method!=="GET")headers.Origin=requestOrigin;
    if(token)headers.Cookie="__Host-soundscape="+token;
    return worker.fetch(new Request(origin+"/api/commerce/"+path,{method,headers,
      body:data===undefined?undefined:typeof data==="string"?data:JSON.stringify(data)}),env);
  };
  async function login(email) {
    assert.equal((await call("login","POST",{email})).status,200);
    const token=mail.match(/token=([a-f0-9]{64})/)[1];
    const response=await call("confirm","POST",{token});
    assert.equal(response.status,200);
    assert.equal((await call("confirm","POST",{token})).status,401);
    return response.headers.get("Set-Cookie").match(/=([a-f0-9]{64})/)[1];
  }
  try {
    assert.equal((await call("login","POST",{email:"a@example.com"},"","https://evil.example")).status,403);
    const a=await login("a@example.com"), b=await login("b@example.com");
    assert.equal((await call("pack","GET",undefined,a)).status,403);
    assert.equal((await call("checkout","POST",{plan:"pack"},a)).status,200);
    assert.match(checkout,/line_items%5B0%5D%5Bprice%5D=price_pack/);
    const uid=DB.db.prepare("SELECT id FROM users WHERE email=?").get("a@example.com").id;
    const event=JSON.stringify({id:"evt_paid",type:"checkout.session.completed",data:{object:{
      id:"cs_1",client_reference_id:uid,mode:"payment",payment_status:"paid",
      metadata:{plan:"pack"},payment_intent:"pi_1"}}});
    const deliver=()=>call("webhook","POST",event,"",origin,{"Stripe-Signature":signature(event,"whsec_test")});
    assert.equal((await deliver()).status,200);assert.equal((await deliver()).status,200);
    assert.equal((await call("pack","GET",undefined,a)).status,200);
    assert.equal((await call("pack","GET",undefined,b)).status,403);
    DB.db.prepare("INSERT INTO subscriptions VALUES(?,?,?,?,?)").run("sub_1",uid,"pro","active",1);
    const saved=await call("projects","POST",{name:"Mix",project:{version:1,tracks:[]}},a);
    const id=(await saved.json()).id;
    assert.equal((await call("projects/"+id,"GET",undefined,b)).status,403);
    assert.equal((await call("projects/"+id,"GET",undefined,a)).status,200);
    const refund=JSON.stringify({id:"evt_refund",type:"charge.refunded",data:{object:{payment_intent:"pi_1"}}});
    assert.equal((await call("webhook","POST",refund,"",origin,{"Stripe-Signature":signature(refund,"whsec_test")})).status,200);
    assert.equal((await call("pack","GET",undefined,a)).status,403);
    assert.equal((await call("account","DELETE",undefined,a)).status,409);
  } finally {globalThis.fetch=original;DB.db.close()}
});
