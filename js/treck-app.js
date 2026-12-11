// TRECK MAFIYA: bepul X-O o'yini (botga qarshi, balans o'zgarmaydi).
(() => {
"use strict";
const init = window.Telegram?.WebApp?.initData || "";
async function api(route, p = {}) {
  const r = await fetch("/treck-webapp/api/" + route, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({...p, initData: init})});
  const d = await r.json().catch(() => ({ok: false, error: "bad_response"}));
  if (!r.ok || !d.ok) throw Error(d.error || "request_failed");
  return d;
}
const lobby = document.getElementById("games-lobby");
if (!lobby) return;
const section = document.createElement("section");
section.id = "treck-xo";
section.style.cssText = "grid-column:1/-1;padding:16px;margin:12px 0;border:1px solid #59416e;border-radius:16px;background:#201829;color:#fff;text-align:center";
section.innerHTML = '<h3 style="margin:0 0 6px">X-O · Bepul o‘yin</h3><p style="font-size:13px;opacity:.85;margin:0">Botga qarshi. Balans o‘zgarmaydi, stavka yo‘q.</p><div id="treck-free-board" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-width:250px;margin:14px auto"></div><p id="treck-free-status" aria-live="polite" style="min-height:1.2em"></p><button type="button" class="games-cta" id="treck-free-new">Yangi o‘yin</button>';
lobby.prepend(section);
const board = section.querySelector("#treck-free-board"), status = section.querySelector("#treck-free-status");
let state = null, busy = false;
function render() {
  board.replaceChildren();
  state.board.forEach((v, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = v || "";
    b.setAttribute("aria-label", (i + 1) + "-katak");
    b.style.cssText = "aspect-ratio:1;background:#38264d;color:white;border:1px solid #775c92;border-radius:10px;font-size:30px;font-weight:700";
    b.disabled = !!v || state.outcome !== "playing" || busy;
    b.onclick = () => load("free_ttt_move", {index: i, revision: state.revision});
    board.append(b);
  });
  status.textContent = ({playing: "Siz X. Navbatingiz.", X: "🎉 Siz yutdingiz!", O: "Bot yutdi.", draw: "Durang."})[state.outcome] || "";
}
async function load(route, p) {
  if (busy) return;
  busy = true;
  try { state = await api(route, p); }
  catch (e) { status.textContent = "O‘yin yuklanmadi. Qayta urinib ko‘ring."; return; }
  finally { busy = false; }
  render();
}
section.querySelector("#treck-free-new").onclick = () => load("free_ttt_new");
load("free_ttt_state");
})();
