(() => {
"use strict";
const init=window.Telegram?.WebApp?.initData || "";
async function api(route,p={}){
  const r=await fetch("/treck-webapp/api/"+route,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...p,initData:init})});
  const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||"request_failed");return d;
}
const market=document.getElementById("view-nft-market");
if(market){
 const note=document.createElement("p");note.style.cssText="margin:10px;padding:12px;background:#30243c;color:#fff;border-radius:10px";
 note.textContent="NFT inventari holati tekshirilmoqda…";
 market.prepend(note);
 api("catalog_status").then(d=>{note.textContent=d.configured?"NFT katalogi ulangan.":"NFT inventari hali ulanmagan. Xaridlar mavjud emas.";}).catch(()=>{note.textContent="NFT serverini tekshirib bo‘lmadi.";});
}
const lobby=document.getElementById("games-lobby");
if(lobby){
 const section=document.createElement("section");section.style.cssText="padding:14px;margin:12px 0;border:1px solid #59416e;border-radius:16px;background:#201829;color:#fff";
 section.innerHTML='<h3 style="margin:0 0 8px">X-O · Bepul o‘yin</h3><p style="font-size:13px;opacity:.85">Botga qarshi. Balans o‘zgarmaydi, stavka yo‘q.</p><div id="treck-free-board" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-width:250px;margin:12px auto"></div><p id="treck-free-status" aria-live="polite"></p><button type="button" class="games-cta" id="treck-free-new">Yangi o‘yin</button>';
 lobby.prepend(section);
 const board=section.querySelector("#treck-free-board"),status=section.querySelector("#treck-free-status");
 let state=null,busy=false;
 function render(){board.replaceChildren();state.board.forEach((v,i)=>{const b=document.createElement("button");b.type="button";b.textContent=v||"·";b.setAttribute("aria-label",(i+1)+"-katak");b.style.cssText="aspect-ratio:1;background:#38264d;color:white;border:1px solid #775c92;border-radius:10px;font-size:27px";b.disabled=!!v||state.outcome!=="playing"||busy;b.onclick=()=>load("free_ttt_move",{index:i,revision:state.revision});board.append(b);});status.textContent=({playing:"Siz X. Navbatingiz.",X:"Siz yutdingiz!",O:"Bot yutdi.",draw:"Durang."})[state.outcome]||"";}
 async function load(route,p){if(busy)return;busy=true;try{state=await api(route,p);}catch(e){status.textContent="O‘yin yuklanmadi: "+e.message;return;}finally{busy=false;}render();}
 section.querySelector("#treck-free-new").onclick=()=>load("free_ttt_new");
 const launch=document.createElement("button");launch.className="games-cta";launch.type="button";launch.textContent="O‘yinni ochish";launch.onclick=()=>{launch.remove();load("free_ttt_state");};board.after(launch);
}
(async()=>{
 try{
 const rates=await api("exchange_rates");
 for(const [id,rate,label] of [["exchange-sell-container",rates.sell,"1 💎 → "+rates.sell+" 💵"],["exchange-buy-container",rates.buy,rates.buy+" 💵 → 1 💎"]]){
 const el=document.getElementById(id);if(!el)continue;
 const note=document.createElement("p");note.textContent="Botdagi amaldagi kurs: "+label+". Mini App orqali almashtirish hozircha ulanmagan.";note.style.cssText="font-size:13px;padding:10px";
 const render=()=>{if(!el.contains(note)){el.replaceChildren(note);}};
 render();new MutationObserver(render).observe(el,{childList:true});
 }
 }catch(e){}
})();
})();