"use strict";
(() => {
  const icons={
    grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
    sliders:'<path d="M5 4v16M12 4v16M19 4v16"/><rect x="2.5" y="8" width="5" height="4" rx="1.5" fill="var(--surface)"/><rect x="9.5" y="13" width="5" height="4" rx="1.5" fill="var(--surface)"/><rect x="16.5" y="6" width="5" height="4" rx="1.5" fill="var(--surface)"/>',
    mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
    palette:'<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 1.5 1.5 0 0 1 .8-2.8H17A4 4 0 0 0 21 10a9 9 0 0 0-9-7Z"/><path d="M7.5 10h.1M10 6.5h.1M15 7h.1M18 10h.1"/>',
    arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
    shield:'<path d="m12 3 8 3v5c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6l8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    menu:'<path d="M3 6h18M3 12h18M3 18h18"/>'
  };
  document.querySelectorAll("[data-icon]").forEach(el=>{
    const path=icons[el.dataset.icon];
    if(path)el.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg>';
  });
  const titles={overview:"Overview",soundboard:"Soundboard",production:"Production studio",voice:"Voice studio",creator:"Creator plans"};
  function navigate(){
    const requested=location.hash.slice(1),view=Object.hasOwn(titles,requested)?requested:"overview";
    document.querySelectorAll("[data-view]").forEach(el=>el.hidden=el.dataset.view!==view);
    document.querySelectorAll("[data-nav]").forEach(el=>{
      if(el.dataset.nav===view)el.setAttribute("aria-current","page");
      else el.removeAttribute("aria-current");
    });
    document.getElementById("viewTitle").textContent=titles[view];
    document.body.classList.remove("nav-open");
    document.getElementById("railToggle").setAttribute("aria-expanded","false");
    window.scrollTo({top:0,behavior:"instant"});
  }
  const theme=document.getElementById("themeSelect");
  document.getElementById("privacyOpen").onclick=()=>document.getElementById("privacyDialog").showModal();
  document.getElementById("privacyClose").onclick=()=>document.getElementById("privacyDialog").close();
  function setTheme(value){
    const name=["studio","midnight","retro"].includes(value)?value:"studio";
    document.body.dataset.theme=name;theme.value=name;
    document.querySelector('meta[name="theme-color"]').content={studio:"#f3f5f9",midnight:"#101520",retro:"#211927"}[name];
  }
  try{setTheme(localStorage.getItem("soundscape-theme"))}catch{setTheme("studio")}
  theme.onchange=()=>{setTheme(theme.value);try{localStorage.setItem("soundscape-theme",theme.value)}catch{}};
  document.getElementById("railToggle").onclick=()=>{
    const open=document.body.classList.toggle("nav-open");
    document.getElementById("railToggle").setAttribute("aria-expanded",String(open));
  };
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"){document.body.classList.remove("nav-open");document.getElementById("railToggle").setAttribute("aria-expanded","false")}
  });
  window.addEventListener("hashchange",navigate);navigate();
  if(["localhost","127.0.0.1"].includes(location.hostname)){
    fetch("/_portable/status").then(r=>r.ok?r.text():null).then(token=>{
      if(!token || !/^[a-f0-9]{64}$/.test(token))return;
      const quit=document.createElement("button");quit.textContent="Quit desktop host";
      quit.onclick=async()=>{
        if(!window.confirm("Quit Soundscape Lab? Save your projects first."))return;
        await fetch("/_portable/quit",{method:"POST",headers:{"X-Session-Token":token}});
        document.getElementById("viewTitle").textContent="Host stopped";
        quit.disabled=true;quit.textContent="Host stopped";
      };
      document.querySelector(".rail-bottom").append(quit);
    }).catch(()=>{});
  }
  if("serviceWorker" in navigator && (location.protocol==="https:" || ["localhost","127.0.0.1"].includes(location.hostname))){
    navigator.serviceWorker.register("./sw.js").catch(()=>{});
  }
})();
