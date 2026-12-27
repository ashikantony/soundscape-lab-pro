"use strict";
(() => {
  const el=id=>document.getElementById(id);
  const base=new URL("./api/commerce/",location.href);
  async function api(path,method="GET",data) {
    const response=await fetch(new URL(path,base),{method,credentials:"same-origin",
      headers:data===undefined?{}:{"Content-Type":"application/json"},
      body:data===undefined?undefined:JSON.stringify(data),cache:"no-store"});
    const type=response.headers.get("Content-Type")||"";
    if(!type.includes("application/json")) throw Error("The creator service is not configured on this host.");
    const value=await response.json();
    if(!response.ok) throw Error(value.error||"Request failed.");
    return value;
  }
  function redirect(url) {
    const target=new URL(url);
    if(target.protocol!=="https:" || !["checkout.stripe.com","billing.stripe.com"].includes(target.hostname))
      throw Error("Unexpected billing address.");
    location.assign(target.href);
  }
  if(el("confirmLogin")) {
    const token=new URLSearchParams(location.hash.slice(1)).get("token");
    el("confirmLogin").disabled=!token;
    el("confirmLogin").onclick=async()=>{
      el("confirmLogin").disabled=true;
      try {
        await api("confirm","POST",{token});
        history.replaceState(null,"",location.pathname);
        location.replace("./#creator");
      } catch(e) {el("loginStatus").textContent=e.message;el("confirmLogin").disabled=false}
    };
    return;
  }
  if(!el("commerceStatus")) return;
  const status=message=>{el("commerceStatus").textContent=message};
  const action=fn=>async e=>{try{await fn(e)}catch(err){status(err.message)}};
  const buttons={pack:el("buyPack"),pro:el("buyPro"),studio:el("buyStudio")};
  const labels={pack:el("pricePack"),pro:el("pricePro"),studio:el("priceStudio")};
  let config=null, account=null, loaded=false;
  async function listProjects() {
    const {projects,limit}=await api("projects");
    const list=el("cloudProjects");list.replaceChildren();
    const count=document.createElement("p");count.textContent=projects.length+" / "+limit+" projects";list.append(count);
    for(const project of projects) {
      const row=document.createElement("div");row.className="toolbar";
      const name=document.createElement("span");name.textContent=project.name;
      const load=document.createElement("button");load.textContent="Open";
      load.onclick=action(async()=>{
        if(!confirm("Replace the current production workspace with this cloud project?")) return;
        const result=await api("projects/"+project.id);
        await window.soundscapeProjects.load(result.project);location.hash="production";
      });
      const remove=document.createElement("button");remove.textContent="Delete";
      remove.onclick=action(async()=>{
        if(!confirm("Permanently delete this cloud project?")) return;
        await api("projects/"+project.id,"DELETE");await listProjects();
      });
      row.append(name,load,remove);list.append(row);
    }
  }
  async function refresh() {
    try {account=await api("me")} catch {account=null}
    el("commerceAccount").hidden=!config?.auth;
    el("commerceLogin").hidden=!!account;
    el("commerceSignedIn").hidden=!account;
    el("cloudTools").hidden=!account?.plan;
    el("commerceDownload").hidden=!account?.pack;
    el("commercePortal").hidden=!account;
    if(account) el("commerceIdentity").textContent=account.email+" · "+(account.plan||"Free")+
      (account.plan?" · "+account.characters+" / "+account.quota+" narration characters this month":"");
    for(const plan of Object.keys(buttons))
      buttons[plan].disabled=!(config?.prices?.[plan] && account && !(plan==="pack"?account.pack:account.plan));
    if(account?.plan) await listProjects();
  }
  async function initialize() {
    if(loaded) return;loaded=true;
    try {
      config=await api("config");
      if(config.packStoreUrl) {
        el("packStoreLink").href=config.packStoreUrl;el("packStoreLink").hidden=false;
        el("buyPack").hidden=true;
      }
      if(config.support && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.support)) {
        el("commerceSupport").href="mailto:"+config.support;el("commerceSupport").hidden=false;
      }
      for(const plan of Object.keys(labels)) {
        const price=config.prices?.[plan];
        if(price) {
          const amount=new Intl.NumberFormat(undefined,{style:"currency",currency:price.currency.toUpperCase()})
            .format(price.amount/100);
          labels[plan].textContent=amount+(plan==="pack"?" one-time":"/month");
        }
      }
      if(!config.auth) {status(config.packStoreUrl?"Creator Pack checkout is available on Gumroad. Cloud services are not configured.":
        "Store services are not configured on this host. Free previews remain available.");return}
      await refresh();
      const checkout=new URLSearchParams(location.search).get("checkout");
      status(checkout==="success"?"Checkout returned. Access appears after payment confirmation.":
        checkout==="cancel"?"Checkout canceled.":"Sign in to purchase or access your creator services.");
      if(checkout) history.replaceState(null,"",location.pathname+location.hash);
    } catch {status("Store services are unavailable on this host. Free previews remain available.")}
  }
  for(const [plan,button] of Object.entries(buttons))
    button.onclick=action(async()=>{const result=await api("checkout","POST",{plan});redirect(result.url)});
  el("commerceLogin").onsubmit=action(async e=>{
    e.preventDefault();await api("login","POST",{email:el("commerceEmail").value});
    status("Check your email for a sign-in link.");
  });
  el("commerceLogout").onclick=action(async()=>{await api("logout","POST");await refresh();status("Signed out.")});
  el("commercePortal").onclick=action(async()=>{redirect((await api("portal","POST")).url)});
  el("commerceDelete").onclick=action(async()=>{
    if(!confirm("Permanently delete your account, cloud projects and pack access? Cancel any subscription first.")) return;
    await api("account","DELETE");await refresh();status("Account deleted.");
  });
  el("cloudSave").onclick=action(async()=>{
    const name=el("cloudName").value.trim();if(!name) throw Error("Enter a project name.");
    const project=await window.soundscapeProjects.export();
    await api("projects","POST",{name,project});await listProjects();status("Project saved to cloud.");
  });
  el("cloudRefresh").onclick=action(listProjects);
  el("cloudGenerate").onclick=action(async()=>{
    const response=await fetch(new URL("voice",base),{method:"POST",credentials:"same-origin",
      headers:{"Content-Type":"application/json"},body:JSON.stringify({text:el("cloudText").value,voice:el("cloudVoice").value})});
    if(!response.ok) throw Error((await response.json()).error||"Generation failed.");
    const url=URL.createObjectURL(await response.blob()),a=document.createElement("a");
    a.href=url;a.download="soundscape-narration.wav";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    await refresh();status("Narration downloaded.");
  });
  const maybeLoad=()=>{if(location.hash==="#creator") initialize()};
  window.addEventListener("hashchange",maybeLoad);maybeLoad();
})();
