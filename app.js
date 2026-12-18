import { FFmpeg } from "./ff-index.js";
import { fetchFile, toBlobURL } from "./fu-index.js";

const $ = (id) => document.getElementById(id);
// v98: old COOP/COEP headers stick in the browser cache (304 keeps them) → reload once with a fresh URL so the page is not isolated
if (self.crossOriginIsolated && localStorage.getItem("dm_ffmt") !== "1" && !sessionStorage.getItem("dm_unisol")) { sessionStorage.setItem("dm_unisol", "1"); location.replace(location.pathname + "?r=" + Date.now() + location.hash); }
const CORE = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm";
const MALE = ["Puck", "Charon", "Fenrir", "Orus", "Enceladus", "Umbriel", "Algenib", "Rasalgethi", "Iapetus", "Alnilam", "Schedar", "Achird", "Zubenelgenubi", "Sadachbia", "Sadaltager", "Algieba"];
const FEMALE = ["Kore", "Aoede", "Leda", "Zephyr", "Autonoe", "Callirrhoe", "Despina", "Erinome", "Laomedeia", "Achernar", "Gacrux", "Pulcherrima", "Vindemiatrix", "Sulafat"];

let ffmpeg = null;
let file = null;
let duration = 0, vW = 0, vH = 0;
let segs = []; // {start,end,orig,tr,g,emo,how}
const EMO = {
  normal: { l: "😐 ရိုးရိုး", say: "", edge: [0, 0, 0] },
  shout: { l: "📢 အော်", say: "SHOUTING very loudly with full intensity", edge: [10, 8, 40] },
  angry: { l: "😠 ဒေါသ", say: "angrily and forcefully", edge: [8, 4, 30] },
  cry: { l: "😭 ငို", say: "crying, voice breaking with tears", edge: [-10, -2, -10] },
  sad: { l: "😢 ဝမ်းနည်း", say: "sadly and softly", edge: [-12, -4, -15] },
  whisper: { l: "🤫 တိုးတိုး", say: "whispering very quietly", edge: [-8, -6, -40] },
  happy: { l: "😊 ပျော်", say: "happily and cheerfully", edge: [6, 5, 5] },
  laugh: { l: "😂 ရယ်", say: "laughing while speaking", edge: [5, 5, 5] },
  scared: { l: "😨 ကြောက်", say: "fearfully, trembling and panicked", edge: [12, 6, 0] },
};
let keyIdx = 0;
let busy = false;

// ---------- setup ----------
$("keys").value = localStorage.getItem("dm_keys") || "";
setTimeout(renderKeys, 0);
{ const t = localStorage.getItem("dm_tm"); $("textModel").value = t && t !== "gemini-2.5-flash" ? t : "gemini-3.5-flash-lite"; }
{ const t = localStorage.getItem("dm_ttm"); $("ttsModel").value = t && !/2\.5-flash-preview-tts|2\.5-pro-preview-tts/.test(t) ? t : "gemini-3.8-flash-tts"; }
for (const [sel, list, def] of [["maleVoice", MALE, "Puck"], ["femaleVoice", FEMALE, "Kore"]]) {
  list.forEach((v) => $(sel).add(new Option(v, v)));
  $(sel).value = localStorage.getItem("dm_" + sel) || def;
  $(sel).onchange = () => localStorage.setItem("dm_" + sel, $(sel).value);
}
// ---------- key list ----------
function renderKeys(blank) {
  const box = $("keyList"); if (!box) return;
  const ks = $("keys").value.split(/\s+/).filter(Boolean);
  box.innerHTML = "";
  (ks.length && !blank ? ks : [...ks, ""]).forEach((k, i) => {
    const deadIn = Object.keys(deadKeys).filter((m) => deadKeys[m].has(k) && /tts/.test(m)).length;
    const row = document.createElement("div"); row.className = "krow";
    row.innerHTML = `<span class="kn">${i + 1}</span><input type="password" placeholder="Key ${i + 1} ကူးထည့်ပါ"><span class="kst"></span><button type="button" class="kdel">✕</button>`;
    const inp = row.querySelector("input"); inp.value = k;
    row.querySelector(".kst").textContent = !k ? "" : deadIn ? "🔴" : "🟢";
    row.querySelector(".kst").title = deadIn ? "ဒီနေ့ အသံ limit ပြည့်" : "အသုံးပြုလို့ရ";
    inp.onfocus = () => (inp.type = "text"); inp.onblur = () => { inp.type = "password"; syncKeys(); };
    row.querySelector(".kdel").onclick = () => { inp.value = ""; syncKeys(); };
    box.appendChild(row);
  });
  const live = ks.filter((k) => !Object.keys(deadKeys).some((m) => /tts/.test(m) && deadKeys[m].has(k)));
  if ($("kCount")) $("kCount").textContent = ks.length;
  $("keyStat").textContent = ks.length ? `Key ${ks.length} ခု · အသံအတွက် ကျန် ${live.length} ခု · limit ပြည့်ရင် နောက် key ကို အလိုလိုပြောင်းမယ် (မနက်ဖြန် နေ့လည် 2:30 ပြန်ပြည့်)` : "Key မရှိသေးဘူး";
}
function syncKeys() {
  const ks = [...document.querySelectorAll("#keyList input")].map((i) => i.value.trim()).filter(Boolean);
  const uniq = [...new Set(ks)];
  $("keys").value = uniq.join("\n"); localStorage.setItem("dm_keys", $("keys").value); if (typeof deadTts !== "undefined") deadTts.clear(); renderKeys();
}
$("addKey").onclick = () => { syncKeys(); renderKeys(true); const ins = document.querySelectorAll("#keyList input"); const last = ins[ins.length - 1]; last.type = "text"; last.focus(); };
$("pasteKeys").onclick = async () => {
  try { const t = await navigator.clipboard.readText(); const found = t.match(/(AIza[0-9A-Za-z_\-]{30,}|AQ\.[0-9A-Za-z_\-.]{20,})/g) || []; if (!found.length) return uiAlert("Clipboard ထဲမှာ key မတွေ့ဘူး"); $("keys").value += "\n" + found.join("\n"); syncKeys(); log(`✅ Key ${found.length} ခု ထည့်ပြီး`); }
  catch { uiAlert("Paste ခွင့်မရဘူး – အကွက်ထဲ ကိုယ်တိုင်ကူးထည့်ပါ"); }
};
$("saveKeys").onclick = () => {
  syncKeys();
  localStorage.setItem("dm_keys", $("keys").value.trim());
  localStorage.setItem("dm_tm", $("textModel").value.trim());
  localStorage.setItem("dm_ttm", $("ttsModel").value.trim());
  log("✅ Key သိမ်းပြီး (" + keys().length + " ခု)");
};
$("edgeUrl").value = ""; localStorage.removeItem("dm_edge"); // Worker မသုံးတော့
$("edgeUrl").onchange = () => localStorage.setItem("dm_edge", $("edgeUrl").value.trim());
$("viaWorker").checked = false; localStorage.removeItem("dm_via");
$("viaWorker").onchange = () => localStorage.setItem("dm_via", $("viaWorker").checked ? "1" : "0");
$("engine").value = localStorage.getItem("dm_engine") || "gemini";
const engineUI = () => {
  const e = $("engine").value === "edge";
  $("edgeBox").classList.toggle("hidden", !e);
  $("gemBox").classList.toggle("hidden", e);
  $("styleBox").classList.toggle("hidden", e);
  localStorage.setItem("dm_engine", $("engine").value);
};
$("engine").onchange = engineUI; engineUI();
const sgn = (n) => (n >= 0 ? "+" : "") + n;
$("edgeRate").oninput = () => ($("edgeRateV").textContent = sgn(+$("edgeRate").value) + "%");
$("edgePitch").oninput = () => ($("edgePitchV").textContent = sgn(+$("edgePitch").value) + "Hz");
$("origVol").value = localStorage.getItem("dm_ov") ?? "0"; $("origVolV").textContent = $("origVol").value + "%";
$("origVol").oninput = () => (localStorage.setItem("dm_ov", $("origVol").value), $("origVolV").textContent = $("origVol").value + "%");

function keys() { return $("keys").value.split(/\s+/).map((s) => s.trim()).filter(Boolean); }
// ---------- popups ----------
const RDHINT = "📂 ဖုန်းက video ဖိုင်ကို ဖတ်ခွင့် ပျောက်သွားတယ် – video ကို ပြန်ရွေးပြီး ထပ်လုပ်ပါ";
function toast(m, t = "info") {
  if (/could not be read|NotReadable/i.test(m)) m = RDHINT;
  let box = $("toasts"); if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.appendChild(box); }
  const el = document.createElement("div"); el.className = "toast " + t; el.textContent = m;
  box.appendChild(el); requestAnimationFrame(() => el.classList.add("in"));
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => { el.classList.remove("in"); setTimeout(() => el.remove(), 300); }, t === "err" ? 6000 : 3200);
  el.onclick = () => el.remove();
}
function uiModal({ icon = "💬", title = "", text = "", ok = "OK", cancel = "", extra = null }) {
  return new Promise((res) => {
    const sh = document.createElement("div"); sh.className = "mshade";
    sh.innerHTML = `<div class="modal"><div class="micon">${icon}</div><h3></h3><p></p><div class="mbtns"></div></div>`;
    sh.querySelector("h3").textContent = title; sh.querySelector("p").textContent = text;
    const bt = sh.querySelector(".mbtns");
    const close = (v) => { sh.classList.remove("in"); setTimeout(() => sh.remove(), 200); res(v); };
    if (extra) bt.appendChild(extra);
    if (cancel) { const c = document.createElement("button"); c.className = "mbtn ghost2"; c.textContent = cancel; c.onclick = () => close(false); bt.appendChild(c); }
    const o = document.createElement("button"); o.className = "mbtn"; o.textContent = ok; o.onclick = () => close(true); bt.appendChild(o);
    sh.onclick = (e) => { if (e.target === sh) close(false); };
    document.body.appendChild(sh); requestAnimationFrame(() => sh.classList.add("in"));
  });
}
const uiAlert = (text, icon = "⚠️") => uiModal({ icon, title: "", text });
const uiConfirm = (text, icon = "🗑️") => uiModal({ icon, title: "", text, ok: "ဟုတ်ကဲ့", cancel: "မလုပ်တော့ဘူး" });
function pill(on) {
  let p = $("fpill"); if (!p) { p = document.createElement("div"); p.id = "fpill"; p.innerHTML = '<i class="spin"></i><span></span><b>0%</b>'; p.onclick = () => $("log").scrollIntoView({ behavior: "smooth", block: "center" }); document.body.appendChild(p); }
  p.classList.toggle("in", on);
  p.onclick = () => { if (JOB && MODE !== JOB.m) { location.hash = "#" + JOB.m; setTimeout(() => $("log").scrollIntoView({ behavior: "smooth", block: "center" }), 120); } else $("log").scrollIntoView({ behavior: "smooth", block: "center" }); };
  JOB = on ? { m: ["home", "hist", "profile", "settings", "appset"].includes(MODE) ? (JOB?.m || LASTM) : MODE, t: Date.now() } : null;
  try { if (JOB) { localStorage.setItem("ry_job", JSON.stringify(JOB)); STALE = null; } else localStorage.removeItem("ry_job"); } catch (e) {}
  jobRow();
}
// v69: မှတ်တမ်းထဲ လုပ်နေဆဲ video (အဝိုင်းလည်) – နှိပ်ရင် အဲ့လုပ်ဆောင်ချက်ဆီ ပြန်သွား
var JOB = null, LASTM = "dub", STALE = null;
try { STALE = JSON.parse(localStorage.getItem("ry_job") || "null"); } catch (e) {}
const JOBN = { dub: "🎙️ အသံဘာသာပြန်", recap: "🎬 Recap", sub: "💬 စာတန်းထိုး", tts: "🗣️ အသံဖတ်", song: "🎵 AI သီချင်း", story: "✨ AI Video" };
function jobRow() {
  ["hist", "homeHist"].forEach((id) => {
    const box = $(id); if (!box) return;
    let r = box.querySelector(".hjob");
    if (!JOB && STALE && JOBN[STALE.m]) {
      if (r && !r.classList.contains("stale")) r.remove(), (r = null);
      if (!r) {
        box.querySelector(".hempty")?.remove();
        r = document.createElement("div"); r.className = "hh hjob stale";
        r.innerHTML = `<span class="av jspin"><i></i></span><span class="tx"><b></b><small>Browser ပိတ်သွားလို့ ရပ်သွားတယ် – နှိပ်ပြီး video ပြန်ရွေး၊ 🚀 ပြန်နှိပ်ပါ</small></span><button type="button" class="hb rm" title="ဖျက်">✕</button>`;
        r.querySelector("b").textContent = "⏸ " + JOBN[STALE.m] + " · မပြီးသေး";
        r.onclick = (e) => { if (e.target.closest(".rm")) { e.stopPropagation(); STALE = null; try { localStorage.removeItem("ry_job"); } catch (x) {} document.querySelectorAll(".hjob.stale").forEach((x) => x.remove()); renderHist(); return; } location.hash = "#" + STALE.m; };
        box.prepend(r);
      }
      return;
    }
    if (JOB && r && r.classList.contains("stale")) { r.remove(); r = null; }
    if (!JOB) { if (r) { r.remove(); if (!box.querySelector(".hh")) box.innerHTML = "<p class='hempty'>လုပ်ထားတဲ့ video မရှိသေးဘူး</p>"; } return; }
    if (!r) {
      box.querySelector(".hempty")?.remove();
      r = document.createElement("div"); r.className = "hh hjob";
      r.innerHTML = `<span class="av jspin"><i></i></span><span class="tx"><b></b><small></small></span><em class="jpc">0%</em>`;
      r.onclick = () => { location.hash = "#" + JOB.m; setTimeout(() => $("log")?.scrollIntoView({ behavior: "smooth", block: "center" }), 120); };
      box.prepend(r);
    }
    const f = $("fpill");
    r.querySelector("b").textContent = (JOBN[JOB.m] || "Video") + " · လုပ်နေဆဲ";
    r.querySelector("small").textContent = f ? f.querySelector("span").textContent : "";
    r.querySelector(".jpc").textContent = f ? f.querySelector("b").textContent : "";
  });
}
function log(m) {
  if (CANCEL) throw Object.assign(new Error("cancel"), { cx: true });
  if (/could not be read|NotReadable/i.test(String(m))) m = "❌ " + RDHINT;
  $("log").textContent += m + "\n"; $("log").scrollTop = 1e9;
  const s = String(m), p = $("fpill"); if (p) p.querySelector("span").textContent = s.slice(0, 40); if (JOB) jobRow();
  if (/^❌/.test(s)) toast(s.replace(/^❌\s*/, ""), "err");
  else if (/^✅/.test(s) && !/ပြီးပါပြီ/.test(s)) toast(s, "ok");
  else if (/^(⚠️|🌐|⏳|🧹)/.test(s)) toast(s, "warn");
}
function prog(p) { const v = Math.max(0, Math.min(100, p)); $("bar").style.width = v + "%"; const f = $("fpill"); if (f) f.querySelector("b").textContent = Math.round(v) + "%"; if (JOB) jobRow(); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// v75: ⏹ ရပ်မယ် – လုပ်နေတာကို ပယ်ဖျက်
var CANCEL = false, ABORT = null, CXREJ = null;
try { caches?.delete("transformers-cache"); } catch (e) {} // v75: old AI aligner model (~370MB) ဖျက်
function cancelJob() {
  if (!busy || CANCEL) return;
  CANCEL = true; try { ABORT?.abort(); } catch (e) {}
  try { ffmpeg?.terminate(); } catch (e) {} ffmpeg = null;
  CXREJ?.(Object.assign(new Error("cancel"), { cx: true }));
}

// ---------- chips ----------
const POP_M = ["Puck", "Charon", "Fenrir", "Orus", "Algenib", "Iapetus"];
const POP_F = ["Kore", "Aoede", "Leda", "Zephyr", "Despina", "Sulafat"];
function voiceChips(boxId, selId, pop) {
  const box = $(boxId); box.innerHTML = "";
  const cur = $(selId).value;
  const list = pop.includes(cur) ? pop : [cur, ...pop.slice(0, 5)];
  list.forEach((v) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "chip" + (v === cur ? " on" : ""); b.textContent = v;
    b.onclick = () => { $(selId).value = v; $(selId).onchange?.(); voiceChips(boxId, selId, pop); };
    box.appendChild(b);
  });
}
function syncChips() {
  document.querySelectorAll(".chips[data-for]").forEach((g) => {
    const sel = $(g.dataset.for);
    g.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c.dataset.v === sel.value));
  });
  document.querySelectorAll(".chip.tog").forEach((c) => c.classList.toggle("on", $(c.dataset.cb).checked));
  voiceChips("maleChips", "maleVoice", POP_M);
  voiceChips("femaleChips", "femaleVoice", POP_F);
}
document.querySelectorAll(".chips[data-for]").forEach((g) => g.querySelectorAll("button.chip").forEach((c) => (c.onclick = () => {
  const sel = $(g.dataset.for); sel.value = c.dataset.v; sel.dispatchEvent(new Event("change")); syncChips();
})));
document.querySelectorAll(".chip.tog").forEach((c) => (c.onclick = () => { const cb = $(c.dataset.cb); cb.checked = !cb.checked; cb.onchange?.(); syncChips(); }));
["maleVoice", "femaleVoice"].forEach((id) => $(id).addEventListener("change", syncChips));

// ---------- pages ----------
let MODE = "home";
const TITLES = { home: "", dub: "AI အသံဘာသာပြန်", recap: "Movie Recap", sub: "စာတန်းထိုး", tts: "စာ → အသံ", song: "AI သီချင်း", story: "AI Video", settings: "Settings", hist: "မှတ်တမ်း", profile: "Profile", appset: "Settings" };
function openMenu(o) { $("drawer").classList.toggle("open", o); $("shade").classList.toggle("hidden", !o); }
$("menuBtn").onclick = () => openMenu(true);
$("shade").onclick = () => openMenu(false);
function route() {
  MODE = (location.hash || "#home").slice(1);
  if (!TITLES.hasOwnProperty(MODE)) MODE = "home";
  if (JOBN[MODE]) LASTM = MODE;
  try { localStorage.setItem("ry_last", MODE); } catch (e) {}
  if (!["home", "settings", "hist", "profile", "appset"].includes(MODE) && !keys().length) { location.hash = "#settings"; uiAlert("Gemini API key အရင်ထည့်ပါ", "🔑"); return; }
  document.querySelectorAll("[data-p]").forEach((el) => el.classList.toggle("pghide", !el.dataset.p.split(" ").includes(MODE))); document.documentElement.classList.add("routed");
  document.querySelectorAll("#drawer a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + MODE));
  $("pageTitle").textContent = TITLES[MODE];
  document.querySelectorAll(".bnav a").forEach((x) => x.classList.toggle("on", x.dataset.n === MODE || (x.dataset.n === "profile" && ["settings", "appset"].includes(MODE)) || (x.dataset.n === "home" && !["hist", "settings", "profile", "appset"].includes(MODE))));
  const recap = MODE === "recap";
  $("recapBox").classList.toggle("hidden", !recap);
  $("sourceBox").classList.toggle("hidden", recap);
  $("txtTitle").textContent = recap ? "Recap ဇာတ်ညွှန်း" : "စာသား";
  $("btnTranscribe").textContent = recap ? "📝 Recap ဇာတ်ညွှန်းအရင်ရေးပြီး ပြင်မယ်" : "📝 စာသားအရင်ထုတ်ပြီး ပြင်မယ်";
  document.querySelectorAll(".num3").forEach((n) => (n.textContent = MODE === "sub" ? "2." : "3."));
  syncChips();
  document.querySelectorAll(".num").forEach((n) => (n.style.display = MODE === "tts" || MODE === "story" ? "none" : ""));
  openMenu(false);
  if (MODE === "profile") setTimeout(() => window.renderProfile?.(), 0);
  scrollTo(0, 0);
}
addEventListener("hashchange", route);
if ($("vBack")) $("vBack").onclick = () => { $("preview")?.pause(); location.hash = "#home"; };

// ---------- video ----------
$("file").onchange = () => {
  file = $("file").files[0];
  if (!file) return;
  $("dropLbl").innerHTML = "✅ <b></b><small>ပြောင်းချင်ရင် ထပ်နှိပ်ပါ</small>"; $("dropLbl").querySelector("b").textContent = file.name;
  const v = $("preview");
  v.src = URL.createObjectURL(file);
  v.classList.add("show"); $("vClear").classList.remove("hidden");
  v.onloadedmetadata = () => { setTimeout(tlSync, 0);
    duration = v.duration; vW = v.videoWidth; vH = v.videoHeight;
    $("vinfo").textContent = `${fmt(duration)} · ${vW}x${vH} · ${(file.size / 1e6).toFixed(1)} MB`;
    if (file.size > 150e6) $("vinfo").textContent += " ⚠️ ဖိုင်ကြီးလွန်းရင် ဖုန်းမှာ မနိုင်နိုင်ပါ";
  };
  // v73: copy into memory right away so Android doesn't lose read permission later
  if (file.size < 400e6) { const f0 = file; f0.arrayBuffer().then((b) => { if (file === f0) file = new File([b], f0.name, { type: f0.type, lastModified: f0.lastModified }); }).catch(() => {}); }
  segs = []; renderSegs(); lyrBtn();
  idb.get(vidKey() + ":segs").then((old) => { if (old && old.length && !segs.length) { segs = old; renderSegs(); log(`♻️ ဒီ video ရဲ့ စာကြောင်း ${old.length} ကြောင်းနဲ့ ရပြီးသားအသံတွေ ပြန်ရပြီ – 🚀 နှိပ်ရင် ကျန်တာပဲ ဆက်လုပ်မယ်`); } });
};

// v94: engine files come from jsDelivr (unpkg fallback), with live MB progress, a 25 s stall timeout, and a permanent local cache
const FFV = { st: "@ffmpeg/core@0.12.6/dist/esm", mt: "@ffmpeg/core-mt@0.12.6/dist/esm" };
const CDNS = ["https://cdn.jsdelivr.net/npm/", "https://unpkg.com/"];
async function ffBlob(pkg, name, mime) {
  const cache = await caches.open("ffcore-v1").catch(() => null), key = `https://ffcore.local/${pkg}/${name}`;
  // v96: a cache read that stalls must not freeze the job – after 8 s go to the network instead
  const hit = cache && await Promise.race([cache.match(key).then((r) => r && r.arrayBuffer()), new Promise((r) => setTimeout(() => r(null), 8000))]).catch(() => null);
  if (hit && hit.byteLength) return URL.createObjectURL(new Blob([hit], { type: mime }));
  let lastErr;
  for (const cdn of CDNS) {
    const ac = new AbortController(); let timer;
    const kick = () => { clearTimeout(timer); timer = setTimeout(() => ac.abort(), 25000); };
    try {
      kick();
      const r = await fetch(cdn + pkg + "/" + name, { signal: ac.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const total = +r.headers.get("content-length") || 0, rd = r.body.getReader(), parts = []; let got = 0, shown = 0;
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        kick(); parts.push(value); got += value.length;
        if (name.endsWith(".wasm") && got - shown > 1.5e6) { shown = got; const mb = (got / 1048576).toFixed(1);  const p = $("fpill"); if (p) p.querySelector("span").textContent = `⏳ Engine ${mb} MB`; if (JOB) jobRow(); }
        if (CANCEL) { ac.abort(); throw Object.assign(new Error("cancel"), { cx: true }); }
      }
      clearTimeout(timer);
      const blob = new Blob(parts, { type: mime });
      if (cache) cache.put(key, new Response(blob)).catch(() => {});
      return URL.createObjectURL(blob);
    } catch (err) { clearTimeout(timer); if (err.cx) throw err; lastErr = err; log(`⚠️ ${cdn.split("/")[2]} မရ (${err.name === "AbortError" ? "line နှေး" : err.message}) – နောက်တစ်ခုနဲ့ စမ်းမယ်`); }
  }
  throw lastErr;
}

async function getFF() {
  if (ffmpeg) return ffmpeg;
  log("⏳ Video engine ဖွင့်နေတယ် v98 (ပထမဆုံးအကြိမ် ~30MB download၊ နောက်တစ်ခါ မလိုတော့)...");
  const mk = () => { const f = new FFmpeg(); f.on("progress", ({ progress }) => { if (progress > 0 && progress <= 1) prog(progress * 100); }); return f; };
  const mt = self.crossOriginIsolated && localStorage.getItem("dm_ffmt") === "1"; // v96: multi-thread hangs on some phones → off unless turned on
  caches.delete("recapyoon-ffcore").catch(() => {});
  if (mt) {
    try {
      ffmpeg = mk();
      const cfg = {
        coreURL: await ffBlob(FFV.mt, "ffmpeg-core.js", "text/javascript"),
        wasmURL: await ffBlob(FFV.mt, "ffmpeg-core.wasm", "application/wasm"),
        workerURL: await ffBlob(FFV.mt, "ffmpeg-core.worker.js", "text/javascript"),
      };
      log("⏳ ⚡ Engine စဖွင့်နေတယ်...");
      // v95: some phones hang forever starting the multi-thread engine → give up after 20 s and never try it again on this phone
      let to; await Promise.race([ffmpeg.load(cfg), new Promise((_, rej) => { to = setTimeout(() => rej(new Error("mt timeout")), 20000); })]); clearTimeout(to);
      log("✅ Engine အဆင်သင့် ⚡ (မြန်နှုန်းမြင့်)");
      return ffmpeg;
    } catch (e) { try { ffmpeg.terminate(); } catch {} ffmpeg = null; if (e.cx) throw e; if (/mt timeout/.test(e.message)) localStorage.setItem("dm_ffmt", "0"); log("⚠️ ⚡ engine မရ – ပုံမှန် engine နဲ့ ဆက်လုပ်မယ်"); }
  }
  ffmpeg = mk();
  try {
    const cfg = {
      coreURL: await ffBlob(FFV.st, "ffmpeg-core.js", "text/javascript"),
      wasmURL: await ffBlob(FFV.st, "ffmpeg-core.wasm", "application/wasm"),
    };
    log("⏳ Engine စဖွင့်နေတယ်...");
    // v97: never hang forever at 0% – give up after 60 s with a clear message
    let to; await Promise.race([ffmpeg.load(cfg), new Promise((_, rej) => { to = setTimeout(() => rej(new Error("load timeout")), 60000); })]); clearTimeout(to);
  } catch (e) { try { ffmpeg && ffmpeg.terminate(); } catch {} ffmpeg = null; if (e.cx) throw e; log(/load timeout/.test(e.message) ? (self.crossOriginIsolated ? "❌ Engine မဖွင့်နိုင် – vercel.json အသစ်နဲ့ အစားထိုးပြီး page ကို ပိတ်ဖွင့်ပါ" : "❌ Engine မဖွင့်နိုင် – page ကို ပိတ်ပြီး ပြန်ဖွင့်ပါ") : "❌ Engine download မရပါ – internet စစ်ပြီး ပြန်နှိပ်ပါ"); throw e; }
  log("✅ Engine အဆင်သင့်");
  return ffmpeg;
}

let inputWritten = null;
async function writeInput(ff) {
  if (inputWritten === file) return;
  await ff.writeFile("in.mp4", await fetchFile(file));
  inputWritten = file;
}

async function hasAudio(ff) {
  let out = "";
  const h = ({ message }) => (out += message + "\n");
  ff.on("log", h);
  try { await ff.exec(["-hide_banner", "-i", "in.mp4"]); } catch (e) {}
  ff.off("log", h);
  return /Stream #.*Audio:/.test(out);
}

// ---------- Gemini ----------
// model -> Set of exhausted keys; Google resets daily at midnight Pacific (08:00 UTC) – saved so reload doesn't retry dead keys
const quotaDay = () => new Date(Date.now() - 8 * 3600e3).toISOString().slice(0, 10);
const deadKeys = (() => {
  try { const o = JSON.parse(localStorage.getItem("dm_dead") || "{}"); if (o.day !== quotaDay()) return {}; const r = {}; for (const m in o.d) r[m] = new Set(o.d[m]); return r; } catch { return {}; }
})();
function saveDead() {
  const d = {}; for (const m in deadKeys) d[m] = [...deadKeys[m]];
  localStorage.setItem("dm_dead", JSON.stringify({ day: quotaDay(), d })); renderKeys();
}
function geminiBase() {
  const w = $("edgeUrl").value.trim().replace(/\/+$/, "");
  return ($("viaWorker")?.checked && w) ? w + "/gemini" : "https://generativelanguage.googleapis.com";
}
async function gemini(model, body) {
  const ks = keys();
  if (!ks.length) throw new Error("Gemini API key အရင်ထည့်ပါ");
  const dead = deadKeys[model] || (deadKeys[model] = new Set());
  let lastErr = "", netFails = 0;
  for (let attempt = 0; attempt < ks.length * 3; attempt++) {
    const live = ks.filter((k) => !dead.has(k));
    if (!live.length) { const e = new Error("QUOTA: " + model + " ရဲ့ ဒီနေ့ free limit key အားလုံးပြည့်ပြီ"); e.quota = true; throw e; }
    const key = live[keyIdx % live.length];
    let r;
    try {
      r = await fetch(`${geminiBase()}/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, { signal: ABORT?.signal,
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
    } catch (e) {
      lastErr = String(e.message || e); netFails++;
      if (netFails >= 4) { const er = new Error("🌐 အင်တာနက်/VPN ပြတ်သွားတယ် (Failed to fetch)" + ($("viaWorker").checked ? " – Worker URL မှန်မမှန်စစ်ပါ (သို့) Settings မှာ Worker checkbox ပိတ်ပြီး VPN နဲ့စမ်းပါ" : " – VPN/Wi-Fi စစ်ပြီး စတင်မယ် ပြန်နှိပ်ပါ။ ရပြီးသားအသံတွေ ပြန်မလုပ်ရဘူး")); er.net = true; throw er; }
      log(`🌐 ချိတ်ဆက်မှု ပြတ်သွားတယ် – ${netFails * 3}s စောင့်ပြီး ပြန်စမ်းမယ်`);
      await sleep(netFails * 3000); attempt--; continue;
    }
    if (r.ok) return r.json();
    const t = await r.text();
    lastErr = `${r.status}: ${t.slice(0, 200)}`;
    if (/location is not supported/i.test(t)) throw new Error("📍 Google က ဒီနိုင်ငံကနေ မပေးသုံးဘူး – VPN ကို Singapore/Japan/US ပြောင်းပါ (သို့) Settings မှာ \"Gemini ကို Worker ကနေပို့\" ဖွင့်ပါ");
    if (r.status === 429 && /exceeded your current quota|per day|PerDay/i.test(t)) {
      dead.add(key); keyIdx++; saveDead();
      log(`⚠️ Key တစ်ခု ${model} limit ပြည့် – နောက် key ပြောင်းမယ်`);
      continue;
    }
    if (r.status === 429 || r.status >= 500 || r.status === 403) {
      keyIdx++;
      const wait = (keyIdx % live.length === 0) ? 20000 : 1500;
      log(`⚠️ Key limit/error (${r.status}) – နောက် key / ${wait / 1000}s စောင့်...`);
      await sleep(wait);
      continue;
    }
    throw new Error(lastErr);
  }
  throw new Error("Key အားလုံး limit ပြည့်နေတယ် – " + lastErr);
}

function b64(u8) {
  let s = ""; const c = 0x8000;
  for (let i = 0; i < u8.length; i += c) s += String.fromCharCode.apply(null, u8.subarray(i, i + c));
  return btoa(s);
}
function unb64(s) { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

async function doTranscribe() {
  if (!file) throw new Error("Video အရင်ရွေးပါ");
  const ff = await getFF();
  await writeInput(ff);
  const lang = $("lang").value;
  let part;
  if (MODE === "recap") {
    log("🎞️ Video ကို AI ကြည့်လို့ရအောင် သေးအောင်လုပ်နေတယ်...");
    const ha = await hasAudio(ff);
    await ff.exec(["-i", "in.mp4", "-vf", "fps=1,scale=-2:360", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "36", ...(ha ? ["-ac", "1", "-ar", "16000", "-c:a", "aac", "-b:a", "24k"] : ["-an"]), "low.mp4"]);
    const d = await ff.readFile("low.mp4");
    if (d.length > 18e6) throw new Error("Video ရှည်လွန်းတယ် (၁၅ မိနစ်အောက် ဖြတ်ပြီးစမ်းပါ)");
    part = { inline_data: { mime_type: "video/mp4", data: b64(d) } };
  } else if ($("source").value === "screen") {
    log("🎞️ Video ကို သေးအောင်လုပ်နေတယ်...");
    await ff.exec(["-i", "in.mp4", "-an", "-vf", "fps=2,scale=-2:360", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "34", "low.mp4"]);
    const d = await ff.readFile("low.mp4");
    if (d.length > 18e6) throw new Error("Video ရှည်လွန်းတယ်၊ တိုအောင်ဖြတ်ပြီးမှ စမ်းပါ");
    part = { inline_data: { mime_type: "video/mp4", data: b64(d) } };
  } else {
    if (!(await hasAudio(ff))) throw new Error("ဒီ video မှာ အသံမပါဘူး – 'Video ပေါ်က စာတန်း' ကိုရွေးပါ");
    log("🎧 အသံထုတ်နေတယ်...");
    await ff.exec(["-i", "in.mp4", "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", "a.mp3"]);
    const d = await ff.readFile("a.mp3");
    part = { inline_data: { mime_type: "audio/mp3", data: b64(d) } };
  }
  prog(30);
  log("🤖 Gemini စာထုတ် + ဘာသာပြန်နေတယ်...");
  const src = $("source").value === "screen" ? "the burned-in on-screen subtitles/captions (ignore logos and watermarks)" : "the spoken dialogue";
  const g = $("recapG").value;
  const prompt = MODE === "recap" ? `Watch this ${duration ? Math.round(duration) + "-second " : ""}video and write a movie-recap narration in ${lang}, ${$("recapTone").value}, like popular Myanmar movie recap channels (narrator tells what is happening and why, uses character descriptions like "the young man" / "the girl" if names unknown, hooks the viewer at the start).
Split it into timed segments that follow what is on screen at that moment, covering the whole video with no long gaps.
Return ONLY a JSON array. Each item: {"start": seconds, "end": seconds, "orig": short description of the scene, "tr": ${lang} narration, "g": "${g}"}.
Segments 3-7 seconds, ONE or two short sentences each, in order, not overlapping. Each narration must fit its slot (short enough to be spoken naturally in the slot). Describe ONLY what really happens on screen and in the dialogue – do not make things up.` : `Transcribe ${src} of this ${duration ? Math.round(duration) + "-second " : ""}clip into timed segments, then translate each into natural, spoken, emotional ${lang} suitable for dubbing a drama (not word-by-word; fix obvious transcription mistakes; keep names consistent; convert money units naturally).
LISTEN to how each line is actually said in the original audio (shouting, crying, whispering, angry, scared, laughing, calm...) and keep the same emotion and intensity in the translation (use "!" for shouting, "..." for hesitation).
Return ONLY a JSON array. Each item: {"start": seconds (number), "end": seconds (number), "orig": original text, "tr": ${lang} translation, "g": "m" or "f" (speaker gender, guess if unsure), "emo": one of "shout","angry","cry","sad","whisper","happy","laugh","scared","normal" (as heard in the original voice), "how": very short English description of how the original line is delivered (e.g. "screaming in rage", "sobbing quietly", "teasing, playful"), "spk": speaker label "A","B","C"... (the SAME person always gets the SAME label for the whole clip; different people get different labels – identify them by their voice), "age": "child","young","adult" or "old", "voice": very short English description of that speaker's natural voice (e.g. "deep husky middle-aged man", "soft high young girl")}.
Only make a segment where a character ACTUALLY speaks – no segment during silence, music or action. "start"/"end" must be exactly when that line is heard. If one person talks for a long time, split it at their natural pauses into separate short segments with their real times.
Keep segments 1-6 seconds, ONE short sentence each, in order, not overlapping.${MODE === "sub" ? " If the audio is a SONG: make ONE segment for EACH sung lyric line (every line, including repeated choruses) with its exact sung start/end time – never merge two lyric lines into one segment, never skip lines. If the audio is ALREADY in ${lang}: do NOT translate or rewrite – tr must be EXACTLY the words heard (verbatim lyrics, same as orig)." + (lyrGet() && lyrAI() ? " The CORRECT lyrics are given below, but their line breaks may be wrong or missing. YOU split them into segments exactly the way they are SUNG (one sung phrase per segment, in order, with its exact sung start/end time). Every segment's orig and tr must be copied EXACTLY from these lyrics, character for character, in order – never fix, change, add, translate or drop a word; if a part is sung again, it is written again in the lyrics.\nLYRICS:\n" + lyrGet() + "\n" : "") + (lyrGet() && !lyrAI() ? " The CORRECT lyrics are given below, one line per segment, in order. Use them EXACTLY (same spelling) as orig and tr – do not change a single word; your only job is to find when each line is sung.\nLYRICS:\n" + lyrGet() + "\n" : "") : ""} Each "tr" must be speakable within its slot: short enough to say naturally within its slot (about 2.5-3 words or 6-8 syllables per second). Translate the MEANING correctly and naturally like a real professional drama dub in ${lang}; never invent dialogue that is not said.`;
  const reqBody = { contents: [{ parts: [part, { text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.4, maxOutputTokens: 65536 } };
  let arr, why = "";
  for (const m of [...new Set(["gemini-3.8-flash", "gemini-3.6-flash", $("textModel").value.trim()])]) {
    let res;
    try { res = await gemini(m, reqBody); }
    catch (e) { if (e.net || /location/.test(e.message)) throw e; log(`↪️ ${m} မရ – နောက် model`); why = e.message; continue; }
    const c = res.candidates?.[0];
    const txt = (c?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
    arr = parseArr(txt);
    if (arr && arr.length) { log(`🧠 ${m} နဲ့ ရေးတယ်`); break; }
    why = c?.finishReason || res.promptFeedback?.blockReason || "empty";
    log(`↪️ ${m} အဖြေ မပြည့်စုံ (${why}) – နောက် model`); arr = null;
  }
  if (!arr) throw new Error("AI အဖြေ မဖတ်နိုင်ဘူး (" + why + ")၊ ခဏနေ ထပ်စမ်းပါ");
  segs = arr.filter((s) => s && s.tr).map((s) => ({ start: +s.start || 0, end: +s.end || (+s.start + 2), orig: s.orig || "", tr: String(s.tr).trim(), g: MODE === "recap" ? g : (s.g === "f" ? "f" : "m"), emo: EMO[s.emo] ? s.emo : "normal", how: String(s.how || "").slice(0, 80), spk: MODE === "recap" ? "N" : String(s.spk || (s.g === "f" ? "F" : "M")).trim().slice(0, 3).toUpperCase(), age: ["child", "young", "adult", "old"].includes(s.age) ? s.age : "adult", voice: String(s.voice || "").slice(0, 60) }));
  segs.sort((a, b) => a.start - b.start);
  fitDur(true);
  segs = MODE === "sub" ? splitPhr(segs) : splitLong(segs);
  if (MODE === "sub" && lyrGet() && lyrAI()) { segs = lyrSnap(segs, lyrGet()); log("📝 သင့်စာအတိုင်း (စာလုံး မပြောင်းဘဲ) " + segs.length + " ကြောင်း ခွဲပြီး"); }
  renderSegs(); saveSegs();
  if (MODE !== "recap") { const m = speakerMap(); log("👥 ဇာတ်ကောင် " + Object.entries(m).map(([id, v]) => `${id}${v.g === "f" ? "♀" : "♂"}→${v.voice}`).join(", ")); }
  prog(100);
  log(`✅ စာကြောင်း ${segs.length} ကြောင်းရပြီ။`);
}
$("btnTranscribe").onclick = () => run(async () => { await doTranscribe(); log("🎞️ Video အောက်က timeline မှာ ညှိ/ပြင်ပြီး စတင်မယ် နှိပ်ပါ"); });

$("btnPaste").onclick = () => {
  const lines = $("paste").value.split("\n").map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return;
  if (segs.length) {
    lines.forEach((l, i) => { if (segs[i]) segs[i].tr = l; else segs.push({ start: segs[segs.length - 1].end, end: segs[segs.length - 1].end + 3, orig: "", tr: l, g: "m" }); });
    if (lines.length < segs.length) log(`⚠️ စာ ${lines.length} ကြောင်း၊ အချိန် ${segs.length} ပိုင်း – ကျန်တာ မူလအတိုင်းထားတယ်`);
  } else {
    const d = duration || lines.length * 4;
    const step = d / lines.length;
    segs = lines.map((l, i) => ({ start: +(i * step).toFixed(2), end: +((i + 1) * step - 0.1).toFixed(2), orig: "", tr: l, g: "m" }));
  }
  renderSegs();
  log(`✅ စာ ${lines.length} ကြောင်း ထည့်ပြီး`);
};

// စာရှည်တဲ့အပိုင်းကို ဝါကျအလိုက် ခွဲ၊ အချိန်ကို စာလုံးအရေအတွက်အလိုက် ဝေ
function splitLong(arr, maxLen = 60) {
  const out = [];
  for (const s of arr) {
    const t = s.tr.trim();
    if (t.length <= maxLen) { out.push(s); continue; }
    let parts = t.split(/(?<=[။!?！？]|\.\.\.|…)\s*/).map((x) => x.trim()).filter(Boolean);
    // still too long → break at ၊ or spaces
    parts = parts.flatMap((p) => {
      if (p.length <= maxLen * 1.3) return [p];
      const bits = p.split(/(?<=၊)\s*|\s+/).filter(Boolean); const res = []; let cur = "";
      for (const b of bits) { if ((cur + " " + b).trim().length > maxLen && cur) { res.push(cur.trim()); cur = b; } else cur = (cur + " " + b).trim(); }
      if (cur) res.push(cur); return res;
    });
    parts = parts.reduce((acc, p) => { const l = acc.length - 1; if (l >= 0 && (acc[l] + " " + p).length <= maxLen) acc[l] += " " + p; else acc.push(p); return acc; }, []);
    if (parts.length < 2) { out.push(s); continue; }
    const total = parts.reduce((n, p) => n + p.length, 0), span = s.end - s.start; let t0 = s.start;
    parts.forEach((p, i) => {
      const d = span * p.length / total;
      out.push({ ...s, start: +t0.toFixed(2), end: +(t0 + d - (i < parts.length - 1 ? 0.05 : 0)).toFixed(2), tr: p, orig: i === 0 ? s.orig : "" });
      t0 += d;
    });
  }
  return out;
}
// v63: AI အချိန်တွေ video အရှည်ကျော်ရင် အချိုးကျ ချုံ့ / စာကြောင်းအချိန် ရွှေ့
function fitDur(auto) {
  if (!segs.length || !duration) return false;
  const mx = Math.max(...segs.map((s) => s.end));
  if (mx <= duration + 0.5) { if (!auto) toast("အချိန်တွေ video အရှည်ထဲမှာ ရှိပြီးသား", "ok"); return false; }
  const k = (duration - 0.2) / mx;
  segs.forEach((s) => { s.start = +(s.start * k).toFixed(2); s.end = +(s.end * k).toFixed(2); });
  log(`📏 အချိန်တွေ video (${duration.toFixed(1)}s) ကိုကျော်နေလို့ အချိုးကျ ညှိလိုက်တယ်`);
  return true;
}
// v64: ရှည်တဲ့ စာကြောင်းကို သီချင်းစာကြောင်းတစ်ကြောင်းချင်း ခွဲ (အချိန် အချိုးကျ ခန့်မှန်း)
function splitPhr(arr, maxLen = 48) {
  const out = [];
  for (const s of arr) {
    let parts = String(s.tr).split(/(?<=\.\.\.|…|။|!|\?)\s*|\n+/).map((x) => x.trim()).filter((x) => x && !/^[.…။]+$/.test(x));
    parts = parts.flatMap((p) => {
      if (p.length <= maxLen) return [p];
      const w = p.split(/\s+/).filter(Boolean); if (w.length < 2) return [p];
      const n = Math.ceil(p.length / maxLen), tgt = p.length / n, res = []; let cur = "";
      for (const b of w) { if (cur && (cur + " " + b).length > tgt * 1.15 && res.length < n - 1) { res.push(cur); cur = b; } else cur = cur ? cur + " " + b : b; }
      if (cur) res.push(cur); return res;
    });
    if (parts.length < 2) { out.push(s); continue; }
    const tot = parts.reduce((n, p) => n + p.length, 0), span = s.end - s.start; let t0 = s.start;
    parts.forEach((p, i) => { const d = span * p.length / tot; out.push({ ...s, start: +t0.toFixed(2), end: +(t0 + d - (i < parts.length - 1 ? 0.05 : 0)).toFixed(2), tr: p, orig: i === 0 ? s.orig : "" }); t0 += d; });
  }
  return out;
}
// v66: သီချင်းဖွင့်ထားပြီး စာကြောင်းစတိုင်း နှိပ် → အချိန်အမှန်
function tapSync() {
  const v = $("preview"); if (!v || !v.src || !segs.length) return uiAlert("Video နဲ့ စာကြောင်း အရင်ရှိရမယ်", "👆");
  let i = 0; const lag = 0.25; // လက်နှိပ်တာ နောက်ကျတာကို နုတ်
  const p = document.createElement("div"); p.id = "tapP";
  p.innerHTML = `<div class="tpn"></div><div class="tpt"></div><button type="button" class="tpb">👆 စပြီ</button><div class="tpr"><button type="button" class="tpu">↩️</button><button type="button" class="tpx">⏹ ပြီးပြီ</button></div>`;
  document.body.appendChild(p);
  const show = () => { p.querySelector(".tpn").textContent = i < segs.length ? `${i + 1}/${segs.length} – ဒီစာကြောင်း စဆိုတာနဲ့ နှိပ်ပါ` : "အကုန်ပြီးပြီ – ⏹ နှိပ်ပါ"; p.querySelector(".tpt").textContent = segs[i]?.tr || ""; };
  const fin = () => { const last = segs[segs.length - 1]; if (i >= segs.length && last && last.end <= last.start) last.end = +Math.min(duration || v.currentTime, last.start + 6).toFixed(2);
    v.pause(); p.remove(); renderSegs(); saveSegs(); toast(`${Math.min(i, segs.length)} ကြောင်း ညှိပြီး`, "ok"); };
  p.querySelector(".tpb").onclick = () => {
    if (i >= segs.length) return;
    const t = Math.max(0, +(v.currentTime - lag).toFixed(2));
    if (i > 0) segs[i - 1].end = Math.max(segs[i - 1].start + 0.3, +(t - 0.05).toFixed(2));
    segs[i].start = t; segs[i].end = t; i++;
    if (i >= segs.length) segs[i - 1].end = +Math.min(duration || t + 5, t + 6).toFixed(2);
    window.paintSub?.(); show();
  };
  p.querySelector(".tpu").onclick = () => { if (i > 0) { i--; v.currentTime = Math.max(0, (segs[i - 1]?.start ?? 0)); } show(); };
  p.querySelector(".tpx").onclick = fin;
  window.scrollTo({ top: 0, behavior: "smooth" }); v.currentTime = 0; v.play().catch(() => {}); show();
}
// v83: simple timeline – no drag. Tap a box → − / + to make start/end earlier/later. Live caption on the video.
const TL = { sel: -1, raf: 0, bak: null, el: null, stop: 0, cur: -2 };
const tlF = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
function tlMount() {
  if (TL.el) return TL.el; const v = $("preview"), wrap = document.querySelector(".pwrap"); if (!v || !wrap) return null;
  const p = document.createElement("div"); p.id = "tlP"; p.className = "hidden";
  p.innerHTML = `<div class="tlh"><button type="button" class="tlpl">▶</button><span class="tlt">0:00.0</span><span class="tlhint">အကွက်နှိပ် → − + နဲ့ ညှိ</span><button type="button" class="tlu" title="မူလအချိန်">↩️</button></div><div class="tlw"><div class="tlb"></div></div><div class="tlc hidden"><div class="tlrw"><span>စ</span><button type="button" data-a="s" data-d="-0.1">−</button><b class="tls"></b><button type="button" data-a="s" data-d="0.1">+</button></div><div class="tlrw"><span>ဆုံး</span><button type="button" data-a="e" data-d="-0.1">−</button><b class="tle"></b><button type="button" data-a="e" data-d="0.1">+</button></div><input class="tled" placeholder="စာပြင်ရန်"></div><button type="button" class="tlmk">🎬 Video ထုတ်မယ်</button>`;
  wrap.after(p); TL.el = p;
  p.querySelector(".tlmk").onclick = () => { const b = ["btnSubVid", "btnDub"].map($).find((x) => x && x.offsetParent) || $("btnSubVid"); if (!b) return;
    $("preview")?.pause(); b.click(); setTimeout(() => $("progress")?.scrollIntoView({ behavior: "smooth", block: "center" }), 150); };
  if (!$("liveCap")) { const c = document.createElement("div"); c.id = "liveCap"; wrap.appendChild(c); }
  const lane = p.querySelector(".tlb"), tt = p.querySelector(".tlt"), pl = p.querySelector(".tlpl"), ed = p.querySelector(".tled"), ctl = p.querySelector(".tlc");
  const D = () => duration || v.duration || (segs.length ? segs[segs.length - 1].end + 2 : 10);
  const now = () => { const t = v.currentTime; return segs.findIndex((x) => t >= x.start && t < x.end); };
  TL.cap = () => { const i = now(); tt.textContent = tlF(v.currentTime);
    if (i === TL.cur) return; TL.cur = i;
    lane.querySelectorAll(".tlk").forEach((k) => k.classList.toggle("now", +k.dataset.i === i));
    const c = $("liveCap"); if (!c) return; const s = segs[i];
    c.textContent = s ? s.tr || s.orig || "" : ""; c.style.top = sfGet().y + "%";
    c.classList.toggle("hidden", !s || p.classList.contains("hidden") || $("subOn").checked);
    if ($("subOn").checked) window.paintSub?.(); };
  const pick = (i) => { TL.sel = i; const s = segs[i];
    lane.querySelectorAll(".tlk").forEach((k) => k.classList.toggle("sel", +k.dataset.i === i));
    ctl.classList.toggle("hidden", !s); if (!s) return;
    p.querySelector(".tls").textContent = tlF(s.start); p.querySelector(".tle").textContent = tlF(s.end) + ` (${(s.end - s.start).toFixed(1)}s)`;
    if (document.activeElement !== ed) ed.value = s.tr || s.orig || ""; };
  const playLine = (i) => { const s = segs[i]; if (!s) return; TL.stop = s.end; v.currentTime = s.start; v.play().catch(() => {}); };
  TL.layout = () => { lane.innerHTML = "";
    segs.forEach((s, i) => { const b = document.createElement("button"); b.type = "button"; b.className = "tlk"; b.dataset.i = i;
      b.innerHTML = `<small>${i + 1}</small><span></span>`; b.querySelector("span").textContent = s.tr || s.orig || ""; lane.appendChild(b); });
    TL.cur = -2; pick(TL.sel < segs.length ? TL.sel : -1); TL.cap(); };
  lane.addEventListener("click", (e) => { const b = e.target.closest(".tlk"); if (!b) return; const i = +b.dataset.i; pick(i); playLine(i); });
  let tmr = 0;
  const step = (a, d) => {
    const i = TL.sel, s = segs[i]; if (!s) return; if (!TL.bak) TL.bak = segs.map((x) => [x.start, x.end]);
    const MIN = 0.3, GAP = 0.03, pv = segs[i - 1], nx = segs[i + 1], r = (x) => +x.toFixed(2), end = D();
    const pushN = () => { if (nx && s.end > nx.start) { nx.start = s.end; if (nx.end - nx.start < MIN) nx.end = r(Math.min(end, nx.start + MIN)); delete nx.audio; } };
    const pushP = () => { if (pv && s.start < pv.end) { pv.end = s.start; if (pv.end - pv.start < MIN) pv.start = r(Math.max(0, pv.end - MIN)); delete pv.audio; } };
    if (a === "s") { s.start = r(Math.max(0, Math.min(s.end - GAP, s.start + d))); pushP(); }
    else { s.end = r(Math.max(s.start + GAP, Math.min(end, s.end + d))); pushN(); }
    delete s.audio; saveSegs(); pick(i); TL.cur = -2; v.pause(); v.currentTime = a === "s" ? s.start : Math.max(s.start, s.end - 0.05); TL.cap();
    clearTimeout(tmr); tmr = setTimeout(() => playLine(i), 800); };
  ctl.querySelectorAll("button[data-a]").forEach((btn) => {
    let rep = 0, hold = 0; const stop = () => { clearTimeout(hold); clearInterval(rep); };
    btn.addEventListener("pointerdown", (e) => { e.preventDefault(); stop(); const a = btn.dataset.a, d = +btn.dataset.d; step(a, d);
      hold = setTimeout(() => (rep = setInterval(() => step(a, d), 80)), 300); });
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => btn.addEventListener(ev, stop));
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  });
  const tick = () => { if (TL.stop && v.currentTime >= TL.stop) { TL.stop = 0; v.pause(); } TL.cap(); if (!v.paused) TL.raf = requestAnimationFrame(tick); };
  pl.onclick = () => { TL.stop = 0; v.paused ? v.play().catch(() => {}) : v.pause(); };
  v.addEventListener("play", () => { pl.textContent = "⏸"; cancelAnimationFrame(TL.raf); TL.raf = requestAnimationFrame(tick); });
  v.addEventListener("pause", () => { pl.textContent = "▶"; cancelAnimationFrame(TL.raf); TL.cap(); });
  v.addEventListener("seeked", () => TL.cap());
  ed.addEventListener("input", () => { const s = segs[TL.sel]; if (!s) return; s.tr = ed.value; delete s.audio; const k = lane.querySelector(`.tlk[data-i="${TL.sel}"] span`); if (k) k.textContent = ed.value; TL.cur = -2; TL.cap(); window.paintSub?.(); });
  ed.addEventListener("change", () => { saveSegs(); renderSegs(); });
  p.querySelector(".tlu").onclick = async () => { if (!TL.bak) return toast("ပြောင်းထားတာ မရှိသေးဘူး", "ok"); if (!(await uiModal({ icon: "↩️", text: "အချိန်တွေကို မူလအတိုင်း ပြန်ထားမလား?", ok: "ပြန်ထားမယ်", cancel: "မလုပ်ဘူး" }))) return;
    TL.bak.forEach(([a, b], i) => { if (segs[i]) { segs[i].start = a; segs[i].end = b; } }); TL.bak = null; saveSegs(); renderSegs(); window.paintSub?.(); };
  return p;
}
function tlSync() {
  const v = $("preview"), p = tlMount(); if (!p) return;
  const on = !!(segs.length && v && v.src); p.classList.toggle("hidden", !on); if (!on) { TL.bak = null; TL.sel = -1; $("liveCap")?.classList.add("hidden"); return; }
  TL.layout();
}
const tlEdit = () => { tlSync(); TL.el?.scrollIntoView({ behavior: "smooth", block: "center" }); };
function shiftFrom(i, d) {
  for (let j = i; j < segs.length; j++) { const s = segs[j]; s.start = Math.max(0, +(s.start + d).toFixed(2)); s.end = Math.max(s.start + 0.3, +(s.end + d).toFixed(2)); }
  renderSegs(); saveSegs();
}
// v74: paste correct lyrics → put them on the timed lines (and tell Gemini next time)
const lyrKey = () => "ry_lyr:" + vidKey();
function lyrGet() { try { return vidKey() ? localStorage.getItem(lyrKey()) || "" : ""; } catch (e) { return ""; } }
function lyrBtn() {
  const b = $("btnLyr0"); if (!b) return; const n = lyrGet().split("\n").filter(Boolean).length;
  b.textContent = n ? `📝 စာ ${n} ကြောင်း ထည့်ထားပြီး – ပြင်မယ်` : "📝 စာတန်းထိုးမယ့် စာ ထည့်မယ်"; b.classList.toggle("on", !!n);
}
setTimeout(() => { const b = $("btnLyr0"); if (b) b.onclick = () => { if (!file) return toast("🎬 Video အရင်ရွေးပါ", "err"); lyrFix(); }; lyrBtn(); }, 0);
const lyrAI = () => { try { return localStorage.getItem("ry_lyrAI:" + vidKey()) !== "0"; } catch (e) { return true; } };
// v82: put the user's exact words onto timed segments – boundaries follow the AI's split, words never change
function lyrSnap(arr, text) {
  const W = String(text).replace(/\[[^\]]*\]/g, " ").split(/\s+/).filter((x) => x && !/^\(.*\)$/.test(x)); if (!W.length || !arr.length) return arr;
  const z = (s) => String(s || "").replace(/\s+/g, "").length, cw = [0]; W.forEach((w) => cw.push(cw[cw.length - 1] + w.length));
  const lens = arr.map((s) => Math.max(1, z(s.tr || s.orig))), tot = lens.reduce((x, y) => x + y, 0), TW = cw[W.length];
  let acc = 0, prev = 0; const out = [];
  arr.forEach((s, i) => {
    acc += lens[i]; let k;
    if (i === arr.length - 1) k = W.length;
    else { const tg = (acc / tot) * TW; k = prev + 1; for (let j = prev + 1; j <= W.length; j++) if (Math.abs(cw[j] - tg) < Math.abs(cw[k] - tg)) k = j; const mx = W.length - (arr.length - 1 - i); if (mx > prev) k = Math.min(k, mx); }
    if (k <= prev) { if (out.length) out[out.length - 1].end = s.end; return; }
    const t = W.slice(prev, k).join(" "); out.push({ ...s, orig: t, tr: t }); delete out[out.length - 1].audio; prev = k;
  });
  return out;
}
async function lyrFix() {
  const p = uiModal({ icon: "📝", text: "သီချင်းစာ အမှန်ကို ကူးထည့်ပါ။", ok: "ထည့်မယ်", cancel: "မလုပ်တော့ဘူး" });
  const m = [...document.querySelectorAll(".mshade .modal")].pop();
  const ta = document.createElement("textarea"); ta.className = "lyrTa"; ta.rows = 9;
  ta.value = lyrGet() || segs.map((s) => (s.tr || s.orig || "").trim()).join("\n");
  m.insertBefore(ta, m.querySelector(".mbtns"));
  const ck = document.createElement("label"); ck.className = "lyrCk"; ck.innerHTML = `<input type="checkbox"> ✂️ စာကြောင်းကို AI က သီချင်းဆိုတဲ့အတိုင်း ခွဲပေး (စာလုံး မပြောင်းဘူး)`;
  const cb = ck.querySelector("input"); cb.checked = lyrAI(); m.insertBefore(ck, m.querySelector(".mbtns"));
  if (!(await p)) return;
  try { localStorage.setItem("ry_lyrAI:" + vidKey(), cb.checked ? "1" : "0"); } catch (e) {}
  const L = ta.value.split(/\r?\n/).map((x) => x.replace(/\[[^\]]*\]/g, "").trim()).filter((x) => x && !/^\(.*\)$/.test(x));
  if (!L.length) return;
  try { if (vidKey()) localStorage.setItem(lyrKey(), L.join("\n")); } catch (e) {} lyrBtn();
  if (!segs.length) { toast("📝 သိမ်းပြီး – 🚀 နှိပ်ရင် ဒီစာအတိုင်း သုံးမယ်", "ok"); return; }
  if (cb.checked) { segs = lyrSnap(segs, L.join("\n")); toast(`✅ သင့်စာအတိုင်း ${segs.length} ကြောင်း ထည့်ပြီး – timeline မှာ ညှိပါ`, "ok"); }
  else if (L.length === segs.length) {
    segs.forEach((s, i) => { s.orig = L[i]; s.tr = L[i]; delete s.audio; });
    toast(`✅ ${L.length} ကြောင်း အစားထိုးပြီး`, "ok");
  } else {
    const n0 = segs.length, a0 = segs[0].start, a1 = segs[segs.length - 1].end, g = segs[0].g || "f", tot = L.reduce((t, x) => t + x.length, 0);
    let t = a0; segs = L.map((x) => { const d = ((a1 - a0) * x.length) / tot, s = { start: +t.toFixed(2), end: +(t + d).toFixed(2), orig: x, tr: x, g, emo: "normal" }; t += d; return s; });
    uiAlert(`စာ ${L.length} ကြောင်း၊ အရင် ${n0} ကြောင်းနဲ့ မတူလို့ အချိန်ကို ခန့်မှန်းပြီး ခွဲထားတယ်။ 👆 နှိပ်ပြီး ညှိ ကို ဆက်နှိပ်ပါ။`, "📝");
  }
  renderSegs(); saveSegs();
}

function renderSegs() {
  const box = $("segs"); box.innerHTML = "";
  if (!$("segFit")) { const t = document.createElement("div"); t.id = "segFit"; t.className = "segtools";
    t.innerHTML = `<button type="button" id="btnFit">📏 Video အရှည်နဲ့ ညှိ</button><button type="button" id="btnSplit">✂️ စာကြောင်းခွဲ</button><button type="button" id="btnOrig">📋 မူရင်းစာ အတိုင်း</button><button type="button" id="btnLyr">📝 စာအမှန် ထည့်</button><span class="small">▶ နားထောင် · −/+ ဒီကြောင်းကနေ နောက်ဆုံးထိ ၀.၅ စက္ကန့် ရွှေ့</span>`;
    box.parentNode.insertBefore(t, box); t.querySelector("#btnFit").onclick = () => { if (fitDur(false)) { renderSegs(); saveSegs(); } };
     t.querySelector("#btnLyr").onclick = lyrFix;
    t.querySelector("#btnOrig").onclick = () => { let n = 0; segs.forEach((s) => { if (s.orig && s.orig.trim()) { s.tr = s.orig.trim(); n++; } }); renderSegs(); saveSegs(); toast(n ? `${n} ကြောင်း မူရင်းစာနဲ့ အစားထိုးပြီး` : "မူရင်းစာ မရှိဘူး", "ok"); };
    t.querySelector("#btnSplit").onclick = () => { const n = segs.length; segs = splitPhr(segs); renderSegs(); saveSegs(); toast(segs.length > n ? `${n} → ${segs.length} ကြောင်း ခွဲပြီး` : "ခွဲစရာ မရှိတော့ဘူး", "ok"); }; }
  $("segBox").classList.toggle("hidden", !segs.length); $("segN").textContent = segs.length; tlSync();
  segs.forEach((s, i) => {
    const d = document.createElement("div"); d.className = "seg";
    d.innerHTML = `<div class="top">#${i + 1}
      <input type="number" step="0.1" value="${s.start}" data-k="start"> →
      <input type="number" step="0.1" value="${s.end}" data-k="end">
      <select data-k="g"><option value="m">♂</option><option value="f">♀</option></select>
      ${MODE === "recap" ? "" : `<input data-k="spk" class="spk" title="ဇာတ်ကောင် (A, B, C...)" maxlength="3">`}
      <select data-k="emo">${Object.entries(EMO).map(([k, v]) => `<option value="${k}">${v.l}</option>`).join("")}</select>
      <button class="del">✕</button></div>
      <div class="segsh"><button type="button" data-a="play">▶</button><button type="button" data-a="m">−0.5</button><button type="button" data-a="p">+0.5</button></div>
      ${s.orig ? `<div class="orig"></div>` : ""}
      <textarea data-k="tr"></textarea>`;
    if (s.orig) d.querySelector(".orig").textContent = s.orig;
    d.querySelector("textarea").value = s.tr;
    d.querySelector('[data-k="g"]').value = s.g;
    if (d.querySelector('[data-k="spk"]')) d.querySelector('[data-k="spk"]').value = s.spk || "";
    d.querySelector('[data-k="emo"]').value = s.emo || "normal";
    d.querySelectorAll("[data-k]").forEach((el) => (el.oninput = el.onchange = () => {
      const k = el.dataset.k; s[k] = (k === "start" || k === "end") ? parseFloat(el.value) || 0 : (k === "spk" ? el.value.trim().toUpperCase() : el.value); if (k === "emo") s.how = ""; saveSegs();
    }));
    d.querySelector(".del").onclick = () => { segs.splice(i, 1); renderSegs(); saveSegs(); };
    d.querySelector('[data-a="m"]').onclick = () => shiftFrom(i, -0.5);
    d.querySelector('[data-a="p"]').onclick = () => shiftFrom(i, 0.5);
    d.querySelector('[data-a="play"]').onclick = () => { const v = $("preview"); if (!v || !v.src) return; v.currentTime = s.start; v.play().catch(() => {}); clearTimeout(v._st); v._st = setTimeout(() => v.pause(), Math.max(500, (s.end - s.start) * 1000)); window.scrollTo({ top: 0, behavior: "smooth" }); };
    box.appendChild(d);
  });
  window.paintSub?.();
}

// ---------- TTS ----------
// ---------- IndexedDB: page ပိတ်/refresh လုပ်လည်း ရပြီးသားအသံနဲ့ စာကြောင်း မပျောက်အောင် ----------
const idb = (() => { let d; const open = () => d || (d = new Promise((r, j) => { const q = indexedDB.open("recapyoon", 1); q.onupgradeneeded = () => q.result.createObjectStore("kv"); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); }));
  const tx = async (m, f) => { const db = await open(); return new Promise((r, j) => { const t = db.transaction("kv", m); const q = f(t.objectStore("kv")); t.oncomplete = () => r(q && q.result); t.onerror = () => j(t.error); }); };
  return { get: (k) => tx("readonly", (o) => o.get(k)).catch(() => undefined), set: (k, v) => tx("readwrite", (o) => o.put(v, k)).catch(() => {}), del: (k) => tx("readwrite", (o) => o.delete(k)).catch(() => {}), keys: () => tx("readonly", (o) => o.getAllKeys()).catch(() => []) }; })();
const vidKey = () => file ? `v:${file.name}:${file.size}` : "";
const saveSegs = () => { if (vidKey()) idb.set(vidKey() + ":segs", JSON.parse(JSON.stringify(segs))); };
const ttsCache = new Map(); // ရပြီးသားအသံ သိမ်းထား – error တက်ရင် ပြန်နှိပ်တဲ့အခါ အစကပြန်မလုပ်ရ
async function tts(seg) {
  const e = $("engine").value;
  const k = [e, seg.spk, seg.age, seg.voice, e === "edge" ? $("edgeRate").value + "/" + $("edgePitch").value : voiceFor(seg), $("style").value, $("followEmo").checked, seg.emo, seg.how, seg.tr].join("|");
  if (ttsCache.has(k) && !ttsCache.get(k).g && (ttsCache.get(k).ext !== "mp3" || ttsCache.get(k).e)) return ttsCache.get(k);
  const saved = await idb.get("t:" + k);
  if (saved && saved.wav && !saved.g && (saved.ext !== "mp3" || saved.e)) { ttsCache.set(k, saved); return saved; }
  let r;
  if (e === "edge") r = await edgeTts(seg);
  else {
    try { r = await geminiTts(seg.tr, voiceFor(seg), seg); }
    catch (er) {
      if (er.net) throw er;
      log("↪️ ဒီစာကြောင်း Gemini မရ – Edge အသံနဲ့ အစားထိုး");
      try { r = await edgeTts(seg); } catch (e2) { log("⏸️ Gemini limit ပြည့်လို့ ရပ်ထားတယ် – ရပြီးသားအသံတွေ သိမ်းထားတယ်။ Key အသစ်ထည့် (သို့) 2:30 PM နောက်မှ 🚀 ပြန်နှိပ်ရင် ကျန်တာပဲ ဆက်လုပ်မယ်"); throw er; }
    }
  }
  if (!r.g && (r.ext !== "mp3" || r.e)) { ttsCache.set(k, r); idb.set("t:" + k, r); }
  return r;
}
let actx = null;
async function mp3Duration(u8) {
  actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  const buf = await actx.decodeAudioData(u8.slice().buffer);
  return buf.duration;
}
let edgeWarned = false;
async function edgeTts(seg) {
  const base = $("edgeUrl").value.trim().replace(/\/+$/, "");
  const eps = [...(/^https?:/.test(location.protocol) ? [location.origin + "/api/tts"] : []), ...(base ? [base + "/tts"] : [])];
  const t = seg.tr;
  let rate = +$("edgeRate").value, pitch = +$("edgePitch").value, vol = 0;
  if (/[!！]/.test(t)) { pitch += 6; vol = 30; rate += 8; }
  if (/(\.\.\.|…)/.test(t)) { rate -= 12; pitch -= 3; }
  if (/[?？]/.test(t)) { pitch += 3; }
  if ($("followEmo").checked && EMO[seg.emo]) { const [dr, dp, dv] = EMO[seg.emo].edge; rate += dr; pitch += dp; vol = Math.max(vol, 0) + dv; }
  const voice = seg.g === "f" ? $("edgeFemale").value : $("edgeMale").value;
  if (MODE !== "recap") { // Edge မှာ မြန်မာအသံ ၂ မျိုးပဲရှိလို့ ဇာတ်ကောင်အလိုက် pitch ခွဲ
    const sp = speakerMap()[seg.spk || seg.g];
    if (sp) { pitch += [0, -12, 12, -22, 20, -6, 6][sp.k % 7]; rate += [0, -4, 5, -6, 6, 0, 3][sp.k % 7]; }
    pitch += { child: 18, young: 5, adult: 0, old: -10 }[seg.age] || 0;
  }
  let lastErr = "";
  for (let i = 0; i < 3 * eps.length; i++) {
    const ep = eps[i % eps.length];
    try {
      const r = await fetch(ep, { signal: ABORT?.signal,
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: t, voice, rate: sgn(rate) + "%", pitch: sgn(pitch) + "Hz", volume: sgn(vol) + "%", fallback: false }), // Google အသံ မသုံး
      });
      if (!r.ok || !/audio/.test(r.headers.get("Content-Type") || "")) throw new Error((await r.text()).slice(0, 200));
      if (r.headers.get("X-Engine") === "google" && !edgeWarned) { edgeWarned = true; log("⚠️ Edge မရ (" + decodeURIComponent(r.headers.get("X-Edge-Error") || "") + ") – Google အသံနဲ့ ဆက်လုပ်နေတယ်"); }
      const mp3 = new Uint8Array(await r.arrayBuffer());
      return { wav: mp3, dur: await mp3Duration(mp3), ext: "mp3", g: r.headers.get("X-Engine") === "google", e: r.headers.get("X-Engine") === "edge" };
    } catch (e) { lastErr = e.message; await sleep(800); }
  }
  throw new Error("Edge အသံ မရဘူး: " + lastErr + (eps.length ? "" : " (Vercel မှာ api/tts.js တင်ပါ)"));
}
const NEW_TTS = "gemini-3.8-flash-tts";
function lineStyle(text, seg) {
  const vd = seg && seg.voice && MODE !== "recap" ? `in the voice of a ${seg.voice}, ` : "";
  return vd + lineStyle0(text, seg);
}
function lineStyle0(text, seg) {
  if (seg && $("followEmo").checked && EMO[seg.emo] && (seg.emo !== "normal" || seg.how)) {
    return [EMO[seg.emo]?.say, seg.how, "keep the exact emotion and loudness of the original actor"].filter(Boolean).join(", ");
  }
  let st = $("style").value;
  if (/[!！]/.test(text)) st += ", loud and intense";
  if (/(\.\.\.|…)/.test(text)) st += ", with hesitation";
  return st;
}
async function geminiTtsOne(model, text, voice, seg) {
  try { return await geminiTtsTry(model, text, voice, seg, true); }
  catch (e) { if (!e.noaudio) throw e; }
  // style ကြောင့် အသံမထွက်ရင် style မပါဘဲ ထပ်စမ်း
  return await geminiTtsTry(model, text.replace(/[\u0000-\u001f*_#"“”]/g, " ").trim(), voice, null, false);
}
async function geminiTtsTry(model, text, voice, seg, styled) {
  const legacy = /2\.5-.*tts|3\.1-flash-tts-preview/.test(model);
  const body = legacy
    ? { contents: [{ parts: [{ text: styled ? `Say this ${lineStyle(text, seg)}: ${text}` : `Read aloud in ${$("lang").value}: ${text}` }] }] }
    : { contents: [{ parts: styled ? [{ text, speech_metadata: { style: lineStyle(text, seg) } }] : [{ text }] }] };
  body.generationConfig = { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } };
  const res = await gemini(model, body);
  const p = res.candidates?.[0]?.content?.parts?.find((x) => x.inlineData || x.inline_data);
  const id = p && (p.inlineData || p.inline_data);
  if (!id) { const er = new Error("အသံ မထွက်ဘူး (" + model + ")"); er.noaudio = true; throw er; }
  const bytes = unb64(id.data);
  // 3.8 TTS returns a full WAV (RIFF); older models return raw PCM
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const rate = dv.getUint32(24, true), ch = dv.getUint16(22, true), bits = dv.getUint16(34, true);
    let o = 12, dataLen = bytes.length - 44;
    while (o + 8 <= bytes.length) {
      const idc = String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
      const sz = dv.getUint32(o + 4, true);
      if (idc === "data") { dataLen = Math.min(sz, bytes.length - o - 8); break; }
      o += 8 + sz + (sz & 1);
    }
    return { wav: bytes, dur: dataLen / (rate * ch * (bits / 8)), ext: "wav" };
  }
  const rate = parseInt((id.mimeType || id.mime_type || "").match(/rate=(\d+)/)?.[1] || "24000");
  return { wav: wavFromPcm(bytes, rate), dur: bytes.length / 2 / rate, ext: "wav" };
}
const TTS_FALLBACK = ["gemini-2.5-flash-preview-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-pro-preview-tts"];
const deadTts = new Set(); // ဒီတစ်ခါသုံးနေတုန်း limit ပြည့်တဲ့ model တွေ ထပ်မစမ်း
async function geminiTts(text, voice, seg) {
  const first = $("ttsModel").value.trim() || NEW_TTS;
  let chain = [first, NEW_TTS, ...TTS_FALLBACK].filter((m, i, a) => a.indexOf(m) === i && !deadTts.has(m));
  if (!chain.length) { deadTts.clear(); chain = [first, NEW_TTS, ...TTS_FALLBACK].filter((m, i, a) => a.indexOf(m) === i); } // key အသစ်ရှိရင် ပြန်စမ်း
  let last;
  for (const m of chain) {
    try { return await geminiTtsOne(m, text, voice, seg); }
    catch (e) {
      last = e;
      if (e.net) throw e;
      if (e.quota || /\b(404|NOT_FOUND)\b/.test(e.message)) { deadTts.add(m); log(`↪️ ${m} မရ – နောက် model စမ်းမယ်`); continue; }
      if (e.noaudio) { log(`↪️ ${m} ဒီစာကြောင်း အသံမထွက် – နောက် model`); continue; }
      throw e;
    }
  }
  throw new Error((last?.message || "") + " | အသံ model အားလုံး limit ပြည့်ပြီ – မနက်ဖြန်ပြန်စမ်း (သို့) key အသစ်ထည့် (သို့) Edge အသံသုံးပါ");
}
function wavFromPcm(pcm, rate) {
  const h = new ArrayBuffer(44), v = new DataView(h);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + pcm.length, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, pcm.length, true);
  const out = new Uint8Array(44 + pcm.length); out.set(new Uint8Array(h), 0); out.set(pcm, 44); return out;
}
// ဇာတ်ကောင်တစ်ယောက်ချင်း အသံမတူအောင် ခွဲပေး
const AGE_POOL = {
  m: { child: ["Leda", "Puck", "Sadachbia"], young: ["Puck", "Fenrir", "Achird", "Sadachbia", "Zubenelgenubi"], adult: ["Orus", "Charon", "Alnilam", "Iapetus", "Umbriel", "Algieba"], old: ["Algenib", "Rasalgethi", "Schedar", "Sadaltager"] },
  f: { child: ["Leda", "Laomedeia", "Zephyr"], young: ["Leda", "Zephyr", "Laomedeia", "Autonoe", "Erinome"], adult: ["Kore", "Aoede", "Despina", "Sulafat", "Callirrhoe", "Pulcherrima"], old: ["Gacrux", "Vindemiatrix", "Achernar"] },
};
function speakerMap() {
  const map = {}, used = new Set(), idx = {}; let n = 0;
  for (const s of segs) {
    const id = s.spk || s.g; if (map[id]) continue;
    const g = s.g === "f" ? "f" : "m";
    const mine = g === "f" ? $("femaleVoice").value : $("maleVoice").value;
    let v;
    if (!used.has(mine) && !Object.values(map).some((x) => x.g === g)) v = mine; // ပထမဆုံးဇာတ်ကောင် = ကိုယ်ရွေးထားတဲ့အသံ
    else v = [...(AGE_POOL[g][s.age] || []), ...AGE_POOL[g].adult, ...(g === "f" ? FEMALE : MALE)].find((x) => !used.has(x)) || mine;
    used.add(v); idx[g] = (idx[g] || 0) + 1;
    map[id] = { g, voice: v, k: idx[g] - 1, n: n++, age: s.age };
  }
  return map;
}
const voiceFor = (s) => (MODE === "recap" ? (s.g === "f" ? $("femaleVoice").value : $("maleVoice").value) : (speakerMap()[s.spk || s.g]?.voice || (s.g === "f" ? $("femaleVoice").value : $("maleVoice").value)));

$("btnTest").onclick = () => run(async () => {
  if (!segs.length) throw new Error("စာကြောင်း အရင်ထုတ်ပါ");
  log("🔊 အသံစမ်းနေတယ်...");
  const { wav, ext } = await tts(segs[0]);
  const a = $("testAudio"); a.src = URL.createObjectURL(new Blob([wav], { type: ext === "mp3" ? "audio/mpeg" : "audio/wav" })); a.classList.add("show"); a.play();
  log("✅ ရပြီ");
});

// ---------- subtitles ----------
function srt() {
  const t = (x) => { const ms = Math.round(x * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
  return segs.map((s, i) => `${i + 1}\n${t(s.start)} --> ${t(s.end)}\n${s.tr}\n`).join("\n");
}
$("btnSrt").onclick = () => {
  if (!segs.length) return log("⚠️ စာကြောင်း မရှိသေးဘူး");
  const url = URL.createObjectURL(new Blob([srt()], { type: "text/plain" }));
  const a = $("dl"); a.href = url; a.download = "subtitles.srt"; a.classList.remove("hidden"); a.textContent = "⬇️ SRT Download";
};

function splitWords(text) {
  if (window.Intl && Intl.Segmenter) {
    try { return [...new Intl.Segmenter("my", { granularity: "word" }).segment(text)].map((x) => x.segment); } catch (e) {}
  }
  return text.split(/(\s+)/);
}
const SF = {
  fonts: [["noto", "Noto Sans", '"Noto Sans Myanmar"', 700], ["serif", "Serif", '"Noto Serif Myanmar"', 700], ["padauk", "Padauk", '"Padauk"', 700], ["khyay", "Khyay", '"Myanmar Khyay"', 400]],
  styles: [["box", "⬛ Box"], ["outline", "🅰️ Outline"], ["shadow", "🌫️ Shadow"], ["glow", "✨ Glow"], ["card", "⬜ White card"]],
  colors: [["#ffffff", "White"], ["#ffd400", "Yellow"], ["#22d3ee", "Cyan"], ["#4ade80", "Green"], ["#fb7185", "Pink"]],
  anims: [["none", "⏹ မရှိ"], ["fade", "🌫️ Fade"], ["pop", "💥 Pop"], ["slide", "⬆️ Slide"], ["bounce", "🏀 Bounce"], ["shake", "〰️ Shake"], ["type", "⌨️ Typing"], ["kara", "🎤 Karaoke"]],
};
const sfGet = () => ({ font: localStorage.getItem("ry_sfFont") || "noto", style: localStorage.getItem("ry_sfStyle") || "box", color: localStorage.getItem("ry_sfColor") || "#ffffff", size: +(localStorage.getItem("ry_sfSize") || 100), x: +(localStorage.getItem("ry_subX") || 50), y: +(localStorage.getItem("ry_subY") || 88), w: +(localStorage.getItem("ry_subW") || 90), anim: localStorage.getItem("ry_sfAnim") || "none" });
async function subPng(text, W, col) {
  const o = sfGet(); if (col) o.color = col; const F = SF.fonts.find((f) => f[0] === o.font) || SF.fonts[0];
  await document.fonts.load(`${F[3]} 20px ${F[2]}`, "မြန်မာ").catch(() => {});
  const c = document.createElement("canvas"); const x = c.getContext("2d");
  let fs = Math.max(14, Math.round(W * 0.04 * o.size / 100)), font, lines;
  const wrap = () => {
    font = `${F[3]} ${fs}px ${F[2]}, "Noto Sans Myanmar", sans-serif`; x.font = font;
    const maxW = W * Math.min(100, Math.max(25, o.w)) / 100 - fs * 0.7; lines = []; let cur = "";
    for (const w of splitWords(text)) {
      if (x.measureText(cur + w).width > maxW && cur.trim()) { lines.push(cur.trim()); cur = w.trimStart(); } else cur += w;
    }
    if (cur.trim()) lines.push(cur.trim());
  };
  const fs0 = fs; wrap();
  while (lines.length > 3 && fs > fs0 * 0.7) { fs = Math.round(fs * 0.92); wrap(); } // ရှည်ရင် စာလုံးနည်းနည်းသေးပြီး အကုန်ပြ
  const lh = Math.round(fs * 1.6), pad = Math.round(fs * (o.style === "glow" ? 0.6 : 0.35));
  const tw = Math.min(W, Math.ceil(Math.max(...lines.map((l) => x.measureText(l).width)) + pad * 2));
  c.width = tw + (tw % 2); c.height = lines.length * lh + pad * 2; c.height += c.height % 2;
  const y = c.getContext("2d"); y.font = font; y.textAlign = "center"; y.textBaseline = "middle"; y.lineJoin = "round";
  const rr = (fill) => { y.fillStyle = fill; y.beginPath(); y.roundRect ? y.roundRect(0, 0, c.width, c.height, fs * 0.3) : y.rect(0, 0, c.width, c.height); y.fill(); };
  let txt = o.color;
  if (o.style === "box") rr("rgba(0,0,0,0.55)");
  if (o.style === "card") { rr("rgba(255,255,255,0.92)"); txt = o.color === "#ffffff" ? "#111" : o.color; }
  lines.forEach((l, i) => {
    const ty = pad + lh * i + lh / 2, cx = c.width / 2;
    y.save();
    if (o.style === "shadow") { y.shadowColor = "rgba(0,0,0,0.9)"; y.shadowBlur = fs * 0.35; y.shadowOffsetY = fs * 0.08; }
    if (o.style === "glow") { y.shadowColor = o.color; y.shadowBlur = fs * 0.5; }
    if (o.style === "box" || o.style === "outline" || o.style === "glow") { y.lineWidth = Math.max(3, fs * (o.style === "outline" ? 0.18 : 0.12)); y.strokeStyle = "#000"; y.strokeText(l, cx, ty); }
    if (o.style === "card" && txt !== "#111") { y.lineWidth = Math.max(2, fs * 0.08); y.strokeStyle = "#000"; y.strokeText(l, cx, ty); }
    y.fillStyle = txt; y.fillText(l, cx, ty); y.restore();
  });
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  return { data: new Uint8Array(await blob.arrayBuffer()), h: c.height, w: c.width };
}
// v111: one animated subtitle line → filter parts ({IN}/{OUT} = video labels)
async function subAnim(ff, i, s, A, xe, ye, idx, args) {
  const S = +s.start.toFixed(2), D = Math.max(0.3, +(s.end - s.start).toFixed(2)), loop = (f) => args.push("-loop", "1", "-framerate", "25", "-t", D.toFixed(2), "-i", f);
  loop(`s${i}.png`); let n = 1, ch = `[${idx}:v]format=rgba`;
  const pre = [];
  if (A === "kara") { // ပြောနေတုန်း အရောင်ပြောင်းသွား
    const o = sfGet(), hc = o.color === "#ffd400" ? "#22d3ee" : "#ffd400";
    const k = await subPng(s.tr, vW || 720, hc); await ff.writeFile(`k${i}.png`, k.data); loop(`k${i}.png`); n = 2;
    pre.push(`[${idx + 1}:v]format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*lte(X,W*T/${(D * 0.95).toFixed(2)})'[kh${i}]`);
    ch = `[${idx}:v]format=rgba[kb${i}];[kb${i}][kh${i}]overlay=0:0:format=auto,format=rgba`;
  }
  if (A === "type") ch += `,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*lte(X,W*T/${Math.min(D * 0.7, 2.5).toFixed(2)})'`;
  if (A !== "type" && A !== "kara") ch += `,fade=t=in:st=0:d=0.25:alpha=1`;
  if (D > 0.8) ch += `,fade=t=out:st=${(D - 0.2).toFixed(2)}:d=0.2:alpha=1`;
  ch += `,setpts=PTS+${S}/TB[sa${i}]`;
  let x = xe, y = ye; const u = `(t-${S})`;
  if (A === "slide") y = `${ye}+H*0.06*max(0\\,1-${u}/0.3)`;
  if (A === "bounce") y = `${ye}-H*0.015*abs(sin(${u}*5))`;
  if (A === "shake") x = `${xe}+W*0.006*sin(${u}*25)`;
  if (A === "pop") y = `${ye}-H*0.05*exp(-${u}*7)*cos(${u}*22)`; // spring
  return { fc: [...pre, ch, `{IN}[sa${i}]overlay=${x}:${y}:eof_action=pass:eval=frame{OUT}`], n };
}
// position of a subtitle png (w,h) on a W×H frame from the saved centre point
const subXY = () => { const o = sfGet(); return [`max(0\\,min(W-w\\,W*${(o.x / 100).toFixed(3)}-w/2))`, `max(0\\,min(H-h\\,H*${(o.y / 100).toFixed(3)}-h/2))`]; };

// ---------- build ----------
async function build(withVoice) {
  if (!file) throw new Error("Video အရင်ရွေးပါ");
  if (!segs.length) { await doTranscribe(); if (!segs.length) throw new Error("စာကြောင်း မရဘူး၊ ထပ်စမ်းပါ"); }
  const ff = await getFF();
  await writeInput(ff);
  const audioIn = await hasAudio(ff);
  const args = ["-i", "in.mp4"];
  let idx = 1;
  const vf = []; let vlabel = "[0:v]";
  if ($("mirror").checked) { vf.push(`[0:v]hflip[vm]`); vlabel = "[vm]"; }

  // blur band
  if ($("blurOn").checked) {
    const B = blurRect(), st = +$("blurS").value || 20;
    vf.push(`${vlabel}split[vb0][vb1]`, `[vb1]crop=trunc(iw*${B.w}/2)*2:trunc(ih*${B.h}/2)*2:iw*${B.x}:ih*${B.y},boxblur=${Math.min(st, 40)}:2[vbb]`, `[vb0][vbb]overlay=W*${B.x}:H*${B.y}[vblur]`);
    vlabel = "[vblur]";
  }
  if ($("borderOn").checked) { vf.push(`${vlabel}drawbox=x=0:y=0:w=iw:h=ih:color=0x8b5cf6@1:t=16[vbd]`); vlabel = "[vbd]"; }
  // subtitles
  if ($("subOn").checked) {
    log("💬 စာတန်းပုံတွေ ဆွဲနေတယ်...");
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i]; if (!s.tr.trim()) continue;
      const p = await subPng(s.tr, vW || 720);
      await ff.writeFile(`s${i}.png`, p.data);
      const [xexpr, yexpr] = subXY();
      const out = `[vs${i}]`, A = sfGet().anim;
      if (A === "none" || !SF.anims.some((a) => a[0] === A)) {
        args.push("-i", `s${i}.png`);
        vf.push(`${vlabel}[${idx}:v]overlay=${xexpr}:${yexpr}:enable='between(t,${s.start.toFixed(2)},${s.end.toFixed(2)})'${out}`);
        vlabel = out; idx++; continue;
      }
      // v111 စာတန်း animation
      const { fc: af, n } = await subAnim(ff, i, s, A, xexpr, yexpr, idx, args);
      vf.push(...af.map((x) => x.replace("{IN}", vlabel).replace("{OUT}", out)));
      vlabel = out; idx += n;
    }
  }
  if ($("small720").checked && Math.min(vW, vH) > 720) { vf.push(`${vlabel}scale=${vW > vH ? "-2:720" : "720:-2"}:flags=lanczos[vsc]`); vlabel = "[vsc]"; } // v91: short side → 720 (vertical used to become 405x720)
  if (vlabel === "[0:v]") { vf.push(`[0:v]null[vout]`); } else { vf.push(`${vlabel}null[vout]`); }

  // audio
  const af = []; let alabel = null;
  if (withVoice) {
    const mix = [];
    const ov = $("muteOrig").checked ? 0 : ($("origVol").value === "" ? 10 : +$("origVol").value) / 100;
    if (audioIn && ov > 0) { af.push(`[0:a]aresample=24000,aformat=channel_layouts=mono,volume=${ov}[base]`); }
    else { af.push(`anullsrc=r=24000:cl=mono,atrim=0:${duration.toFixed(2)}[base]`); }
    mix.push("[base]");
    let tEnd = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i]; if (!s.tr.trim()) continue;
      log(`🔊 အသံ ${i + 1}/${segs.length} ...`);
      prog((i / segs.length) * 60);
      const { wav, dur, ext, g: isG } = await tts(s);
      await ff.writeFile(`v${i}.${ext}`, new Uint8Array(wav).slice()); // copy: ffmpeg transfer က cache ကို detach မလုပ်အောင်
      args.push("-i", `v${i}.${ext}`);
      const next = segs[i + 1];
      const st = Math.max(s.start, tEnd); // အရင်စကား မဆုံးခင် မထပ်ပြော
      const slot = Math.max(0.5, (next ? next.start : duration) - st);
      // Google အသံ (မိန်းမအသံ တစ်မျိုးတည်း) ဆိုရင် ဇာတ်ကောင်အလိုက် pitch ပြောင်း၊ ခံစားချက်အလိုက် အကျယ်/အမြန်
      let f = 1, vol = 1.6, emoT = 1;
      if (isG) {
        const sp = MODE === "recap" ? null : speakerMap()[s.spk || s.g];
        const k = sp ? sp.k : 0;
        f = s.g === "f" ? [1, 1.07, 0.95, 1.12][k % 4] : [0.78, 0.72, 0.84, 0.69][k % 4];
        f *= { child: 1.15, young: 1.03, adult: 1, old: 0.94 }[s.age] || 1;
        if ($("followEmo").checked) {
          vol = { shout: 2.4, angry: 2.2, scared: 1.9, laugh: 1.9, happy: 1.8, cry: 1.4, sad: 1.3, whisper: 1.0 }[s.emo] || 1.6;
          emoT = { shout: 1.1, angry: 1.08, scared: 1.12, happy: 1.05, laugh: 1.05, cry: 0.92, sad: 0.9, whisper: 0.93 }[s.emo] || 1;
        }
      }
      let tempo = Math.min(1.6, Math.max(dur * emoT > slot ? (dur * emoT) / slot : emoT, 0.85));
      tempo = dur / tempo > slot ? Math.min(1.6, dur / slot) : tempo;
      tEnd = st + dur / tempo + 0.1;
      const ms = Math.round(st * 1000);
      const shift = f !== 1 ? `asetrate=${Math.round(24000 * f)},aresample=24000,atempo=${(1 / f).toFixed(3)},` : "";
      af.push(`[${idx}:a]aresample=24000,aformat=channel_layouts=mono,${shift}atempo=${tempo.toFixed(3)},volume=${vol},adelay=${ms}|${ms},apad[a${i}]`);
      mix.push(`[a${i}]`); idx++;
      if ($("engine").value !== "edge") await sleep(400);
    }
    af.push(`${mix.join("")}amix=inputs=${mix.length}:duration=first:dropout_transition=0,volume=${mix.length},alimiter=limit=0.95[aout]`);
    alabel = "[aout]";
  }

  const fc = [...vf, ...af].join(";");
  args.push("-filter_complex", fc, "-map", "[vout]");
  if (alabel) args.push("-map", alabel, "-c:a", "aac", "-b:a", "128k");
  else if (audioIn) args.push("-map", "0:a", "-c:a", "copy");
  args.push("-c:v", "libx264", "-preset", "ultrafast", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-t", duration.toFixed(2), "out.mp4");
  log("🎬 Video ပေါင်းနေတယ် (ဖုန်းမှာ မိနစ်အနည်းငယ်ကြာနိုင်)...");
  prog(65);
  const rc = await ff.exec(args);
  if (rc !== 0) throw new Error("Video ပေါင်းတာ မအောင်မြင်ဘူး (code " + rc + ")");
  const data = await ff.readFile("out.mp4");
  const url = URL.createObjectURL(new Blob([data.buffer], { type: "video/mp4" }));
  const r = $("result"); r.src = url; r.classList.add("show");
  const a = $("dl"); a.href = url; a.download = (withVoice ? "dubbed_" : "subbed_") + (file.name.replace(/\.\w+$/, "")) + ".mp4"; a.classList.remove("hidden"); a.textContent = "⬇️ Video Download";
  prog(100);
  log("✅ ပြီးပါပြီ!");
  lastOut = { blob: new Blob([data.buffer], { type: "video/mp4" }), nm: a.download };
  { const d = document.createElement("a"); d.className = "mbtn ghost2"; d.href = url; d.download = a.download; d.textContent = "⬇️ Download"; d.onclick = (e) => { e.preventDefault(); dlPick(lastOut.blob, lastOut.nm); };
    uiModal({ icon: "🎉", title: "Video ရပါပြီ!", text: a.download, ok: "▶️ ကြည့်မယ်", extra: d }).then((v) => { if (v) { r.scrollIntoView({ behavior: "smooth", block: "center" }); r.play().catch(() => {}); } }); }
  histAdd(a.download, new Blob([data.buffer], { type: "video/mp4" }));
}
// ---------- v36: video ဖျက် + Download size ----------
var lastOut = null;
$("vClear").onclick = () => {
  file = null; $("file").value = "";
  const v = $("preview"); v.pause(); v.removeAttribute("src"); v.load(); v.classList.remove("show");
  $("vClear").classList.add("hidden"); $("vinfo").textContent = ""; $("blurBox")?.classList.add("hidden");
  $("dropLbl").innerHTML = "📹 <b>Video ရွေးရန် နှိပ်ပါ</b><small>MP4 • ၃ မိနစ်အောက် အကောင်းဆုံး</small>";
  duration = 0; vW = 0; vH = 0; segs = []; renderSegs(); toast("Video ဖျက်ပြီး", "ok");
};
$("dl").addEventListener("click", (e) => { if (lastOut && /\.mp4$/i.test($("dl").download)) { e.preventDefault(); dlPick(lastOut.blob, lastOut.nm); } });
function saveBlob(blob, nm) { const u = URL.createObjectURL(blob), x = document.createElement("a"); x.href = u; x.download = nm; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
async function dlPick(blob, nm) { return saveBlob(blob, nm);
  let sel = 0;
  const box = document.createElement("div"); box.className = "qbox";
  [[0, "မူရင်း"], [480, "480p"], [720, "720p"], [1080, "1080p"]].forEach(([q, t]) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "qc" + (q === 0 ? " on" : ""); b.textContent = t;
    b.onclick = () => { sel = q; box.querySelectorAll(".qc").forEach((x) => x.classList.toggle("on", x === b)); }; box.appendChild(b);
  });
  const sh = document.createElement("label"); sh.className = "qsh"; sh.innerHTML = '<input type="checkbox" checked> ✨ ပိုကြည်အောင် (Sharpen)'; box.appendChild(sh);
  if (!await uiModal({ icon: "⬇️", title: "Video Size ရွေးပါ", text: `မူရင်း ${(blob.size / 1048576).toFixed(1)} MB`, ok: "Download", cancel: "မလုပ်တော့ဘူး", extra: box })) return;
  const sharp = sh.querySelector("input").checked;
  if (!sel && !sharp) return saveBlob(blob, nm);
  try {
    pill(true); prog(0); log(`⏳ ${sel ? sel + "p " : ""}${sharp ? "ပိုကြည်အောင် " : ""}လုပ်နေတယ်...`);
    const ff = await getFF();
    await ff.writeFile("q_in.mp4", new Uint8Array(await blob.arrayBuffer()));
    const dim = await new Promise((r) => { const t = document.createElement("video"), u = URL.createObjectURL(blob); t.preload = "metadata"; t.onloadedmetadata = () => { r([t.videoWidth, t.videoHeight]); URL.revokeObjectURL(u); }; t.onerror = () => r([0, 0]); t.src = u; });
    const fl = [];
    if (sel) fl.push((dim[0] > dim[1] ? `scale=-2:${sel}` : `scale=${sel}:-2`) + ":flags=lanczos");
    if (sharp) fl.push("hqdn3d=1.5:1.5:3:3", sel && sel > Math.min(dim[0], dim[1]) ? "unsharp=5:5:1.1:5:5:0.0" : "unsharp=5:5:0.7:5:5:0.0", "eq=contrast=1.04:saturation=1.08");
    const sc = fl.join(",");
    const rc = await ff.exec(["-i", "q_in.mp4", "-vf", sc, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", "q_out.mp4"]);
    if (rc !== 0) throw new Error("code " + rc);
    const d = await ff.readFile("q_out.mp4");
    try { await ff.deleteFile("q_in.mp4"); await ff.deleteFile("q_out.mp4"); } catch {}
    prog(100); log("✅ Video ရပြီ");
    saveBlob(new Blob([d.buffer], { type: "video/mp4" }), nm.replace(/\.mp4$/i, "") + (sel ? `_${sel}p` : "") + (sharp ? "_hd" : "") + ".mp4");
  } catch (e) { log("❌ Size ပြောင်းတာ မရဘူး: " + (e.message || e)); }
  finally { pill(false); }
}
// ---------- History ----------
function playModal(blob, nm) {
  const url = URL.createObjectURL(blob), v = document.createElement("video");
  v.src = url; v.controls = true; v.playsInline = true; v.autoplay = true; v.className = "show"; v.style.cssText = "width:100%;max-height:60vh;border-radius:12px;background:#000";
  const dl = document.createElement("a"); dl.className = "mbtn ghost2"; dl.href = url; dl.download = nm; dl.textContent = "⬇️ Download"; dl.onclick = (e) => { e.preventDefault(); dlPick(blob, nm); };
  const wrap = document.createElement("div"); wrap.style.cssText = "display:flex;flex-direction:column;width:100%;gap:8px"; wrap.append(v, dl);
  uiModal({ icon: "🎬", title: nm, ok: "ပိတ်မယ်", extra: wrap }).then(() => { v.pause(); setTimeout(() => URL.revokeObjectURL(url), 1500); });
}
var HCOL = ["#7850c8", "#1e8c5a", "#d25a1e", "#3c5ab4", "#dc465a", "#1a6fe8"];
async function renderHist() {
  renderHomeHist();
  const box = $("hist"); if (!box) return;
  const ks = (await idb.keys()).filter((k) => String(k).startsWith("h:")).sort().reverse();
  box.innerHTML = ks.length ? "" : "<p class='hempty'>လုပ်ထားတဲ့ video မရှိသေးဘူး</p>"; jobRow();
  let i = 0;
  for (const k of ks) {
    const it = await idb.get(k); if (!it) continue;
    const nm = String(it.name || "video.mp4"), d = new Date(+k.slice(2));
    const row = document.createElement("div"); row.className = "hh";
    row.innerHTML = `<span class="av">▶</span><span class="tx"><b></b><small></small></span><span class="hbtns"><button type="button" class="hb pl" title="ကြည့်">▶</button><a class="hb dl" title="Download">⬇</a><button type="button" class="hb rm" title="ဖျက်">✕</button></span>`;
    row.querySelector(".av").style.background = HCOL[i++ % HCOL.length];
    row.querySelector("b").textContent = nm;
    row.querySelector("small").textContent = `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · ${(it.blob.size / 1048576).toFixed(1)} MB`;
    const dl = row.querySelector(".dl"); dl.href = "#"; dl.onclick = (e) => { e.preventDefault(); dlPick(it.blob, nm); };
    const play = () => playModal(it.blob, nm);
    row.querySelector(".pl").onclick = play; row.querySelector(".av").onclick = play;
    row.querySelector(".rm").onclick = async () => { if (await uiConfirm(it.did ? "ဒီ video ဖျက်မလား? (Google Drive ထဲကပါ ဖျက်မယ်)" : "ဒီ video ဖျက်မလား?")) { await idb.del(k); if (it.did) DRV?.del(it.did); renderHist(); } };
    if (it.did) row.querySelector(".av").textContent = "☁";
    box.appendChild(row);
  }
  DRV?.renderRemote(box, ks);
}
// Google/mp3 အသံဟောင်းတွေ အလိုလို ရှင်း
(async () => { let n = 0; for (const k of await idb.keys()) if (String(k).startsWith("t:")) { const v = await idb.get(k); if (v && (v.g || (v.ext === "mp3" && !v.e))) { await idb.del(k); n++; } } if (n) log(`🧹 Google အသံဟောင်း ${n} ကြောင်း ဖျက်ပြီး`); })();
$("clearCache").onclick = async () => {
  if (!await uiConfirm("သိမ်းထားတဲ့ အသံ/စာကြောင်း cache အကုန်ဖျက်မလား? (History video တွေ မဖျက်ဘူး)")) return;
  for (const k of await idb.keys()) if (/^(t:|v:)/.test(String(k))) await idb.del(k);
  ttsCache.clear(); log("🧹 Cache ဖျက်ပြီး – နောက်တစ်ခါ အသံအသစ်ကနေ ပြန်လုပ်မယ်");
};
// ---------- v32 home ----------
async function renderHomeHist() {
  const box = $("homeHist"); if (!box) return;
  const tok = (renderHomeHist.t = (renderHomeHist.t || 0) + 1);
  const ks = (await idb.keys()).filter((k) => String(k).startsWith("h:")).sort().reverse().slice(0, 3);
  if (tok !== renderHomeHist.t) return;
  box.innerHTML = ks.length ? "" : "<p class='hempty'>လုပ်ထားတဲ့ video မရှိသေးဘူး</p>"; jobRow();
  ks.forEach(async (k, i) => {
    const it = await idb.get(k); if (!it) return;
    const r = document.createElement("div"); r.className = "hh";
    const nm = String(it.name || "video"), d = new Date(+k.slice(2));
    r.innerHTML = `<span class="av"></span><span class="tx"><b></b><small></small></span><button type="button">ကြည့်</button>`;
    r.querySelector(".av").textContent = (nm.replace(/^recapyoon[_-]?/i, "")[0] || "V").toUpperCase();
    r.querySelector(".av").style.background = HCOL[i % HCOL.length];
    r.querySelector("b").textContent = nm;
    r.querySelector("small").textContent = `${d.toLocaleDateString()} · ${(it.blob.size / 1048576).toFixed(1)} MB`;
    r.querySelector("button").onclick = () => playModal(it.blob, nm);
    box.appendChild(r);
  });
}
{
  let F = "all";
  const apply = () => {
    const q = ($("hSearch")?.value || "").trim().toLowerCase();
    document.querySelectorAll("#fTiles .ft").forEach((t) => t.classList.toggle("off", !((F === "all" || t.dataset.cat === F) && (!q || t.dataset.k.toLowerCase().includes(q)))));
  };
  document.querySelectorAll("#hChips .hc").forEach((c) => (c.onclick = () => { F = c.dataset.f; document.querySelectorAll("#hChips .hc").forEach((x) => x.classList.toggle("on", x === c)); apply(); }));
  if ($("hSearch")) $("hSearch").oninput = apply;
  document.querySelectorAll('#fTiles .ft[data-blur]').forEach((t) => t.addEventListener("click", () => setTimeout(() => { const cb = $("blurOn"); if (cb && !cb.checked) { cb.checked = true; cb.onchange?.(); syncChips(); } }, 50)));
}
renderHist();
$("btnDub").onclick = () => run(() => build(true));
$("btnSubVid").onclick = () => run(() => { if (!$("subOn").checked) $("subOn").checked = true; return build(false); });

$("btnTTS").onclick = () => run(async () => {
  const parts = $("ttsText").value.split(/\n\s*\n|\n/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) throw new Error("စာရိုက်ထည့်ပါ");
  const ff = await getFF();
  const names = [];
  for (let i = 0; i < parts.length; i++) {
    log(`🔊 ${i + 1}/${parts.length}`);
    const { wav, ext } = await tts({ tr: parts[i], g: $("ttsG").value });
    const n = `t${i}.${ext}`; await ff.writeFile(n, new Uint8Array(wav).slice()); names.push(n);
    prog(((i + 1) / parts.length) * 85);
    if ($("engine").value !== "edge") await sleep(400);
  }
  const args = [];
  names.forEach((n) => args.push("-i", n));
  const fl = names.map((_, i) => `[${i}:a]aresample=24000,aformat=channel_layouts=mono,apad=pad_dur=0.35[a${i}]`).join(";") +
    ";" + names.map((_, i) => `[a${i}]`).join("") + `concat=n=${names.length}:v=0:a=1[out]`;
  await ff.exec([...args, "-filter_complex", fl, "-map", "[out]", "-c:a", "libmp3lame", "-b:a", "96k", "voice.mp3"]);
  const out = await ff.readFile("voice.mp3");
  const url = URL.createObjectURL(new Blob([out], { type: "audio/mpeg" }));
  $("ttsAudio").src = url; $("ttsAudio").classList.add("show");
  $("ttsDl").href = url; $("ttsDl").classList.remove("hidden");
  prog(100); log("✅ အသံဖိုင် ရပြီ");
});

// JSON array ကို အဖြေထဲက ရှာထုတ် – ပြတ်နေရင် နောက်ဆုံးပြည့်စုံတဲ့ item အထိ ယူ
function parseArr(txt) {
  let t = String(txt || "").replace(/```json|```/g, "").trim();
  const a = t.indexOf("["); if (a < 0) return null; t = t.slice(a);
  try { const v = JSON.parse(t.slice(0, t.lastIndexOf("]") + 1)); if (Array.isArray(v)) return v; } catch (e) {}
  for (let i = t.lastIndexOf("}"); i > 0; i = t.lastIndexOf("}", i - 1)) {
    try { const v = JSON.parse(t.slice(0, i + 1) + "]"); if (Array.isArray(v)) return v; } catch (e) {}
  }
  return null;
}
function stopUI(on) {
  let b = $("btnStop");
  if (!b) { b = document.createElement("button"); b.type = "button"; b.id = "btnStop"; b.className = "stopb"; b.textContent = "⏹ ရပ်မယ်"; b.onclick = (e) => { e.stopPropagation(); cancelJob(); }; }
  const lg = $("log"); if (lg && b.parentNode !== lg.parentNode) lg.parentNode.insertBefore(b, lg);
  b.classList.toggle("hidden", !on); b.disabled = false;
  const p = $("fpill"); if (p) { let s = p.querySelector(".pstop"); if (!s) { s = document.createElement("button"); s.type = "button"; s.className = "pstop"; s.textContent = "⏹"; s.onclick = (e) => { e.stopPropagation(); cancelJob(); }; p.appendChild(s); } s.classList.toggle("hidden", !on); s.disabled = false; }
}
async function run(fn) {
  if (busy) return log("⏳ လုပ်နေတုန်းပါ၊ ခဏစောင့်ပါ");
  busy = true; CANCEL = false; ABORT = new AbortController(); document.querySelectorAll("button").forEach((b) => (b.disabled = true)); pill(true); prog(0); stopUI(true);
  try { await Promise.race([fn(), new Promise((_, j) => (CXREJ = j))]); }
  catch (e) {
    if (e.cx || CANCEL) { $("log").textContent += "⏹ ရပ်လိုက်ပြီ – ရပြီးသားအသံတွေ သိမ်းထားတယ်၊ 🚀 ပြန်နှိပ်ရင် ဆက်လုပ်မယ်\n"; $("log").scrollTop = 1e9; toast("⏹ ရပ်လိုက်ပြီ", "info"); }
    else { console.error(e); log("❌ " + (e.message || e)); }
  }
  finally { CXREJ = null; busy = false; pill(false); stopUI(false); prog(0); document.querySelectorAll("button").forEach((b) => (b.disabled = false)); }
}
function fmt(s) { return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`; }
route();

// ---------- draggable blur box ----------
function blurRect() {
  const c = (v, a, b) => Math.max(a, Math.min(b, v));
  const y = c(+$("blurY").value || 78, 0, 97) / 100, h = c(+$("blurH").value || 16, 3, 100) / 100;
  const x = c(+$("blurX").value || 0, 0, 97) / 100, w = c(+$("blurW").value || 100, 5, 100) / 100;
  return { x, y: Math.min(y, 1 - h), w: Math.min(w, 1 - x), h };
}
(function () {
  const box = $("blurBox"), v = $("preview"), hd = $("bbH");
  ["blurY", "blurH", "blurX", "blurW", "blurS"].forEach((k) => { const sv = localStorage.getItem("dm_" + k); if (sv) $(k).value = sv; });
  $("blurSV").textContent = $("blurS").value;
  $("blurS").oninput = () => { $("blurSV").textContent = $("blurS").value; localStorage.setItem("dm_blurS", $("blurS").value); box.style.backdropFilter = `blur(${$("blurS").value / 3}px)`; };
  const place = () => { const B = blurRect(); Object.assign(box.style, { left: B.x * 100 + "%", top: B.y * 100 + "%", width: B.w * 100 + "%", height: B.h * 100 + "%", backdropFilter: `blur(${$("blurS").value / 3}px)` }); };
  const show = () => { const on = $("blurOn").checked && v.classList.contains("show"); box.classList.toggle("hidden", !on); $("blurCtl").classList.toggle("hidden", !$("blurOn").checked); if (on) place(); };
  const save = () => ["blurY", "blurH", "blurX", "blurW"].forEach((k) => localStorage.setItem("dm_" + k, $(k).value));
  let drag = null;
  const start = (mode) => (e) => { e.preventDefault(); e.stopPropagation(); const r = v.getBoundingClientRect(), B = blurRect(); drag = { mode, r, B, sx: e.clientX, sy: e.clientY }; box.setPointerCapture?.(e.pointerId); };
  box.addEventListener("pointerdown", start("move")); hd.addEventListener("pointerdown", start("size"));
  box.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.sx) / drag.r.width, dy = (e.clientY - drag.sy) / drag.r.height, B = drag.B;
    if (drag.mode === "move") { $("blurX").value = (Math.max(0, Math.min(1 - B.w, B.x + dx)) * 100).toFixed(1); $("blurY").value = (Math.max(0, Math.min(1 - B.h, B.y + dy)) * 100).toFixed(1); }
    else { $("blurW").value = (Math.max(0.05, Math.min(1 - B.x, B.w + dx)) * 100).toFixed(1); $("blurH").value = (Math.max(0.03, Math.min(1 - B.y, B.h + dy)) * 100).toFixed(1); }
    place();
  });
  const end = () => { if (drag) { drag = null; save(); } };
  box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
  ["blurY", "blurH"].forEach((k) => $(k).addEventListener("input", place));
  v.addEventListener("loadedmetadata", show);
  document.addEventListener("click", (e) => { if (e.target.closest(".chip.tog")) setTimeout(show, 0); });
  show();
})();// ---------- v39: video ကို အပေါ်ဆွဲရင်လည်း ကပ်ပြ ----------
(function () {
  const pw = document.querySelector(".pwrap"), v = $("preview"); if (!pw || true) return; // v62: floating mini video off
  const sp = document.createElement("div"); sp.className = "pwsp"; pw.parentNode.insertBefore(sp, pw);
  let H = 0, raf = 0;
  const chk = () => {
    raf = 0;
    const bar = document.querySelector(".tgbar"), hb = bar ? bar.getBoundingClientRect().bottom : 0;
    const vis = v.classList.contains("show") && sp.offsetParent !== null;
    const fl = pw.classList.contains("float");
    if (!fl) H = pw.offsetHeight;
    const top = sp.getBoundingClientRect().top;
    const want = vis && H > 0 && top + H * 0.6 < hb;
    if (want !== fl) {
      pw.classList.toggle("float", want); sp.style.height = want ? H + "px" : "0";
      pw.style.top = want ? hb + 6 + "px" : "";
    }
  };
  const q = () => { if (!raf) raf = requestAnimationFrame(chk); };
  addEventListener("scroll", q, { passive: true }); addEventListener("resize", q); addEventListener("hashchange", () => setTimeout(q, 50));
  v.addEventListener("loadedmetadata", q); v.addEventListener("emptied", () => { pw.classList.remove("float"); sp.style.height = "0"; });
})();

// ---------- v41 Profile ----------
(function () {
  let id = localStorage.getItem("dm_pid"); if (!id) { id = "RY-" + Math.floor(10000 + Math.random() * 90000); localStorage.setItem("dm_pid", id); }
  const paint = () => {
    const nm = localStorage.getItem("dm_pname") || "RecapYoon User", img = localStorage.getItem("dm_pimg");
    $("pName").textContent = nm; $("pIni").textContent = (nm.trim()[0] || "R").toUpperCase(); $("pId").textContent = "ID: " + id;
    $("pImg").style.display = img ? "block" : "none"; if (img) $("pImg").src = img; $("pIni").style.display = img ? "none" : "";
  };
  window.renderProfile = async () => {
    paint();
    const k = keys().length; $("psK").textContent = k; $("prK").textContent = k;
    const n = (await idb.keys()).filter((x) => String(x).startsWith("h:")).length; $("psV").textContent = n; $("prH").textContent = n;
    try { const e = await navigator.storage.estimate(); $("psS").textContent = (e.usage / 1048576).toFixed(0) + " MB"; } catch { $("psS").textContent = "-"; }
    $("prV").textContent = "အသံ – " + ($("engine").value === "edge" ? "Edge (Thiha/Nilar)" : "Gemini");
  };
  $("pFile").onchange = () => {
    const f = $("pFile").files[0]; if (!f) return;
    const im = new Image(), u = URL.createObjectURL(f);
    im.onload = () => { const c = document.createElement("canvas"), s = 256, m = Math.min(im.width, im.height); c.width = c.height = s;
      c.getContext("2d").drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, s, s);
      localStorage.setItem("dm_pimg", c.toDataURL("image/jpeg", 0.85)); URL.revokeObjectURL(u); paint(); toast("ပုံ ပြောင်းပြီး", "ok"); };
    im.src = u;
  };
  $("pEdit").onclick = async () => {
    const inp = document.createElement("input"); inp.value = localStorage.getItem("dm_pname") || ""; inp.placeholder = "နာမည်"; inp.maxLength = 24; inp.className = "pin";
    if (await uiModal({ icon: "✏️", title: "နာမည် ပြင်မယ်", ok: "သိမ်းမယ်", cancel: "မလုပ်တော့ဘူး", extra: inp }) && inp.value.trim()) { localStorage.setItem("dm_pname", inp.value.trim()); paint(); toast("သိမ်းပြီး", "ok"); }
  };
  $("prC").onclick = (e) => { e.preventDefault(); $("clearCache").click(); };
  paint();
})();

// ---------- v43 App Settings ----------
(function () {
  const ACC = ["#16a34a", "#22c55e", "#1a6fe8", "#0ea5e9", "#4f46e5", "#8b3dff", "#c026d3", "#ec4899", "#f43f5e", "#ef3a2f", "#f97316", "#f59e0b", "#d4a00a", "#84cc16", "#0ea5b7", "#14b8a6", "#64748b", "#a16207"];
  const FONTS = [["normal", "Normal", ""], ["bold", "Bold", "font-weight:900"], ["bi", "Bold Italic", "font-style:italic;font-weight:900"], ["script", "Script", "font-family:'Dancing Script',cursive"], ["hand", "Hand", "font-family:Caveat,cursive"], ["pacifico", "Pacifico", "font-family:Pacifico,cursive;font-size:18px"], ["elegant", "Elegant", "font-family:'Playfair Display',serif"], ["eitalic", "Elegant Italic", "font-family:'Playfair Display',serif;font-style:italic"], ["serif", "Serif", "font-family:Georgia,serif"], ["round", "Rounded", "font-family:Nunito,sans-serif;font-weight:800"], ["comic", "Comic", "font-family:'Comic Neue',cursive"], ["mono", "Mono", "font-family:monospace"]];
  const mk = (box, v, html, cls, style) => { const b = document.createElement("button"); b.type = "button"; b.dataset.v = v; b.className = cls; if (style) b.setAttribute("style", style); b.innerHTML = html; box.appendChild(b); return b; };
  for (const [k, t] of Object.entries(RYS.themes)) mk($("apTheme"), k, `<i></i><i></i><u></u><span>${t[0]}</span>`, "apt", `--a:${t[1]};--b:${t[8] ? t[5] : t[6]};--c:${t[8] ? "#9aa6ff" : "#1a6fe8"}`);
  for (const [k, n, st] of FONTS) mk($("apFont"), k, `<b style="${st}">Aa</b><span>${n}</span>`, "apf");
  for (const [k, t] of Object.entries(RYS.decos)) mk($("apDeco"), k, `<b></b><span>${k[0].toUpperCase() + k.slice(1)}</span>`, "apd").querySelector("b").textContent = t.replace("RecapYoon", "RY");
  ACC.forEach((c) => mk($("apAcc"), c, "", "", "background:" + c));
  const groups = [["apTheme", "ry_theme", "classic"], ["apFont", "ry_font", "normal"], ["apDeco", "ry_deco", "heart"], ["apAcc", "ry_accent", "#1a6fe8"], ["apSize", "ry_size", "def"]];
  const mark = () => groups.forEach(([id, k, d]) => { const v = localStorage.getItem(k) || d; $(id).querySelectorAll("button").forEach((b) => b.classList.toggle("sel", b.dataset.v === v)); });
  groups.forEach(([id, k]) => $(id).querySelectorAll("button").forEach((b) => (b.onclick = () => { localStorage.setItem(k, b.dataset.v); RYS.apply(); mark(); })));
  $("apCache").onclick = (e) => { e.preventDefault(); $("clearCache").click(); };
  $("apReset").onclick = async (e) => { e.preventDefault(); if (await uiConfirm("ဆက်တင်တွေ မူလအတိုင်း ပြန်ထားမလား?", "↺")) { groups.forEach(([, k]) => localStorage.removeItem(k)); RYS.apply(); mark(); toast("မူလအတိုင်း ပြန်ထားပြီး", "ok"); } };
  mark();
})();

// ---------- v44 UI language (Gemini translates the UI; English is primary) ----------
(function () {
  const LANGS = [["en","English","English"],["my","Burmese","မြန်မာ"],["ru","Russian","Русский"],["es","Spanish","Español"]];
  const RTL = ["ar","fa","he","ur"];
  const orig = new WeakMap(), origAttr = new WeakMap();
  const SKIP = "script,style,textarea,input,select,option,code,pre,#log,[translate=no],.notr";
  let lang = ["en","my","ru","es"].includes(localStorage.getItem("ry_lang")) ? localStorage.getItem("ry_lang") : "en", dict = {}, busy = false, timer = 0, fillProg = null;
  const load = () => { dict = (window.RYI18N && RYI18N[lang]) || {}; };
  const FR = (window.RYFRAG || []).slice().sort((x, y) => y[0].length - x[0].length);
  const frag = (s) => { if (lang === "my" || !/[\u1000-\u109f]/.test(s)) return s; for (const [m, e] of FR) if (s.includes(m)) s = s.split(m).join(e); return s; };
  const need = (s) => /\p{L}/u.test(s) && s.trim().length > 0 && s.length < 400;
  function collect() {
    const out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement && !n.parentElement.closest(SKIP) ? 1 : 2 });
    for (let n; (n = w.nextNode());) { if (!orig.has(n)) { if (!need(n.nodeValue)) continue; orig.set(n, n.nodeValue); } out.push(n); }
    return out;
  }
  function attrs() {
    return [...document.querySelectorAll("[placeholder],[title]")].filter((e) => !e.closest("[translate=no],.notr"));
  }
  function paint() {
    const miss = new Set();
    for (const n of collect()) { const o = orig.get(n), k = o.trim(); const t = lang === "_src" ? null : dict[k]; const v = t ? o.replace(k, t) : frag(o); if (n.nodeValue !== v) n.nodeValue = v; if (!t) miss.add(k); }
    for (const e of attrs()) { let m = origAttr.get(e); if (!m) { m = {}; for (const a of ["placeholder","title"]) if (e.getAttribute(a)) m[a] = e.getAttribute(a); origAttr.set(e, m); }
      for (const a in m) { const k = m[a].trim(); if (!need(k)) continue; const t = dict[k]; e.setAttribute(a, t || frag(m[a])); if (!t) miss.add(k); } }
    document.documentElement.lang = lang; document.documentElement.dir = RTL.includes(lang) ? "rtl" : "ltr";
    return [...miss];
  }
  async function fill(miss) { return; /* v48: built-in dictionary, no AI */
    while (busy) await sleep(200);
    if (!miss.length || !keys().length) return;
    busy = true;
    const name = (LANGS.find((l) => l[0] === lang) || LANGS[0])[1];
    try {
      for (let i = 0; i < miss.length; i += 60) {
        const part = miss.slice(i, i + 60);
        const prompt = `You translate the UI of a mobile video dubbing app into ${name}. Translate EVERY string fully into ${name}, including common English UI words such as Home, Profile, Settings, History, Video, Key, Language, Edit Info, Loading, Confirm, Cancel, Close, Small, Default, Large, Themes, Font, Appearance, Accent color, Text size. Do NOT translate only these proper names: RecapYoon, Gemini, Edge, Thiha, Nilar, RY, MB, HD, API. Keep emojis, numbers and symbols. Keep it short like real app buttons. If a string is already written in ${name}, return it unchanged. Return ONLY a JSON array of strings, same length and order.\n` + JSON.stringify(part);
        let j;
        for (const m of [...new Set([$("textModel").value.trim(), "gemini-3.6-flash"])]) {
          try { j = await gemini(m, { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } }); break; } catch (e) { if (e.net) throw e; }
        }
        const arr = JSON.parse(j?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "[]");
        if (Array.isArray(arr)) part.forEach((k, x) => { if (typeof arr[x] === "string" && arr[x].trim()) dict[k] = arr[x].trim(); });
        localStorage.setItem("ry_i18n2_" + lang, JSON.stringify(dict));
        if (fillProg) fillProg(Math.min(i + 60, miss.length), miss.length); else paint();
      }
    } catch (e) { console.warn("i18n", e); }
    busy = false;
  }
  const run = () => { clearTimeout(timer); timer = setTimeout(() => { obs.disconnect(); const m = paint(); obs.observe(document.body, { childList: true, subtree: true, characterData: true }); fill(m); }, 30); };
  const obs = new MutationObserver((ms) => { if (ms.some((r) => r.type === "childList" ? [...r.addedNodes].some((n) => n.nodeType !== 1 || !n.closest || !n.closest("#log")) : !orig.has(r.target) || r.target.nodeValue !== (dict[orig.get(r.target).trim()] ? orig.get(r.target).replace(orig.get(r.target).trim(), dict[orig.get(r.target).trim()]) : orig.get(r.target)))) {
    for (const r of ms) if (r.type === "characterData" && orig.has(r.target)) { const o = orig.get(r.target), k = o.trim(); const cur = dict[k] ? o.replace(k, dict[k]) : frag(o); if (r.target.nodeValue !== cur) orig.delete(r.target); }
    run(); } });
  const setLabel = () => { const l = LANGS.find((x) => x[0] === lang) || LANGS[0]; if ($("pLangN")) $("pLangN").textContent = l[2]; };
  function loader(on, txt) {
    let L = document.getElementById("lgLoad");
    if (!on) { if (L) { L.classList.remove("in"); setTimeout(() => L.remove(), 200); } return; }
    if (!L) { L = document.createElement("div"); L.id = "lgLoad"; L.className = "mshade notr"; L.innerHTML = `<div class="modal lgbox"><div class="lgspin"></div><h3>Changing language…</h3><p id="lgPct">Loading...</p></div>`; document.body.appendChild(L); requestAnimationFrame(() => L.classList.add("in")); }
    if (txt) $("lgPct").textContent = txt;
  }
  async function applyNow() {
    obs.disconnect();
    const miss = paint();
    if (false) {
      loader(true, "Loading... 0%");
      fillProg = (d, t) => loader(true, `Loading... ${Math.round((d / t) * 100)}%`);
      await fill(miss); fillProg = null;
      paint(); loader(false);
    }
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    const nat = (LANGS.find((x) => x[0] === lang) || LANGS[0])[2];
    toast("🌐 " + nat, "ok");
  }
  async function pick() {
    let sel = lang;
    const box = document.createElement("div"); box.className = "langlist notr";
    for (const [c, n, nat] of LANGS) { const b = document.createElement("button"); b.type = "button"; b.dataset.c = c; b.className = "lgi" + (c === lang ? " sel" : ""); b.innerHTML = `<b></b><small></small><em>✓</em>`; b.querySelector("b").textContent = nat; b.querySelector("small").textContent = n;
      b.onclick = () => { sel = c; box.querySelectorAll(".lgi").forEach((x) => x.classList.toggle("sel", x.dataset.c === c)); };
      box.appendChild(b); }
    setTimeout(() => { const m = document.querySelector(".mshade .modal"); if (m) m.classList.add("notr"); box.querySelector(".sel")?.scrollIntoView({ block: "center" }); }, 50);
    const ok = await uiModal({ icon: "🌐", title: "Language", ok: "Confirm", cancel: "Cancel", extra: box });
    if (!ok || sel === lang) return;
    lang = sel; localStorage.setItem("ry_lang", sel); load(); setLabel();
    await applyNow();
  }
  window.RYLang = { pick, set: (c) => { lang = c; localStorage.setItem("ry_lang", c); load(); setLabel(); applyNow(); } };
  if ($("pLang")) $("pLang").onclick = pick;
  load(); setLabel();
  paint(); document.documentElement.classList.remove("lp");
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
})();

// ---------- v49 target language per tool (Gemini text+TTS languages) ----------
(function () {
  // [code, prompt name, English, native, Edge male, Edge female, color]
  const TL = [
    ["MY","Burmese (Myanmar)","Burmese","မြန်မာ","my-MM-ThihaNeural","my-MM-NilarNeural","#d49a14"],
    ["EN","English","English","English","en-US-GuyNeural","en-US-JennyNeural","#1a6fe8"],
    ["RU","Russian","Russian","Русский","ru-RU-DmitryNeural","ru-RU-SvetlanaNeural","#c8323c"],
    ["ES","Spanish","Spanish","Español","es-ES-AlvaroNeural","es-ES-ElviraNeural","#e6781e"],
    ["ZH","Chinese (Simplified)","Chinese","中文","zh-CN-YunxiNeural","zh-CN-XiaoxiaoNeural","#d22828"],
    ["TH","Thai","Thai","ไทย","th-TH-NiwatNeural","th-TH-PremwadeeNeural","#3c50aa"],
    ["JA","Japanese","Japanese","日本語","ja-JP-KeitaNeural","ja-JP-NanamiNeural","#b4285a"],
    ["KO","Korean","Korean","한국어","ko-KR-InJoonNeural","ko-KR-SunHiNeural","#288c8c"],
    ["VI","Vietnamese","Vietnamese","Tiếng Việt","vi-VN-NamMinhNeural","vi-VN-HoaiMyNeural","#d23c3c"],
    ["ID","Indonesian","Indonesian","Bahasa Indonesia","id-ID-ArdiNeural","id-ID-GadisNeural","#b42828"],
    ["HI","Hindi","Hindi","हिन्दी","hi-IN-MadhurNeural","hi-IN-SwaraNeural","#e08c1e"],
    ["BN","Bengali","Bengali","বাংলা","bn-BD-PradeepNeural","bn-BD-NabanitaNeural","#1e8c50"],
    ["TA","Tamil","Tamil","தமிழ்","ta-IN-ValluvarNeural","ta-IN-PallaviNeural","#a0501e"],
    ["TE","Telugu","Telugu","తెలుగు","te-IN-MohanNeural","te-IN-ShrutiNeural","#7850b4"],
    ["MR","Marathi","Marathi","मराठी","mr-IN-ManoharNeural","mr-IN-AarohiNeural","#c8641e"],
    ["AR","Arabic","Arabic","العربية","ar-EG-ShakirNeural","ar-EG-SalmaNeural","#1e7850"],
    ["TR","Turkish","Turkish","Türkçe","tr-TR-AhmetNeural","tr-TR-EmelNeural","#c81e32"],
    ["FR","French","French","Français","fr-FR-HenriNeural","fr-FR-DeniseNeural","#2850b4"],
    ["DE","German","German","Deutsch","de-DE-ConradNeural","de-DE-KatjaNeural","#3c3c3c"],
    ["IT","Italian","Italian","Italiano","it-IT-DiegoNeural","it-IT-ElsaNeural","#1e8c3c"],
    ["PT","Portuguese (Brazil)","Portuguese","Português","pt-BR-AntonioNeural","pt-BR-FranciscaNeural","#1e963c"],
    ["NL","Dutch","Dutch","Nederlands","nl-NL-MaartenNeural","nl-NL-ColetteNeural","#e66e14"],
    ["PL","Polish","Polish","Polski","pl-PL-MarekNeural","pl-PL-ZofiaNeural","#c8283c"],
    ["RO","Romanian","Romanian","Română","ro-RO-EmilNeural","ro-RO-AlinaNeural","#1e46a0"],
    ["UK","Ukrainian","Ukrainian","Українська","uk-UA-OstapNeural","uk-UA-PolinaNeural","#1e64c8"],
  ];
  const QUICK = ["MY", "EN", "RU", "ES"];
  const vn = (v) => v.split("-")[2].replace("Neural", "");
  const sel = $("lang");
  sel.innerHTML = TL.map((t) => `<option value="${t[1]}">${t[3]}</option>`).join("");
  function setT(code, save = true) {
    const t = TL.find((x) => x[0] === code) || TL[0];
    sel.value = t[1];
    $("edgeMale").innerHTML = `<option value="${t[4]}">${vn(t[4])}</option>`;
    $("edgeFemale").innerHTML = `<option value="${t[5]}">${vn(t[5])}</option>`;
    $("tlToC").textContent = t[0]; $("tlToC").style.setProperty("--c", t[6]); $("tlToN").textContent = t[2];
    $("tlVoice").textContent = `🔊 ${t[3]} – Edge: 👨 ${vn(t[4])} · 👩 ${vn(t[5])} | Gemini voice ✓`;
    if ($("edgeNote")) $("edgeNote").textContent = `👨 ${vn(t[4])} နဲ့ 👩 ${vn(t[5])} – အသံဖတ်တာ limit မရှိ။ စာထုတ်/ဘာသာပြန်တာကတော့ Gemini key သုံးတယ်`;
    $("tlQuick").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === t[0]));
    if (save) localStorage.setItem("ry_tgt", t[0]);
  }
  for (const c of QUICK) { const t = TL.find((x) => x[0] === c); const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.dataset.v = c; b.innerHTML = `<i class="lgc" style="--c:${t[6]}">${c}</i>${t[2]}`; b.onclick = () => setT(c); $("tlQuick").appendChild(b); }
  const more = document.createElement("button"); more.type = "button"; more.className = "chip"; more.textContent = "+ More"; more.onclick = () => openSheet(); $("tlQuick").appendChild(more);
  async function openSheet() {
    let pick = localStorage.getItem("ry_tgt") || "MY";
    const box = document.createElement("div"); box.className = "tlsheet";
    const q = document.createElement("input"); q.placeholder = "Search language"; q.className = "tlsearch"; box.appendChild(q);
    const list = document.createElement("div"); list.className = "langlist"; box.appendChild(list);
    for (const t of TL) {
      const b = document.createElement("button"); b.type = "button"; b.className = "lgi" + (t[0] === pick ? " sel" : ""); b.dataset.c = t[0]; b.dataset.s = (t[2] + " " + t[3] + " " + t[0]).toLowerCase();
      b.innerHTML = `<b><i class="lgc" style="--c:${t[6]}">${t[0]}</i> ${t[2]} · ${t[3]}</b><small>Voices: ${vn(t[4])}, ${vn(t[5])} + Gemini</small><em>✓</em>`;
      b.onclick = () => { pick = t[0]; list.querySelectorAll(".lgi").forEach((x) => x.classList.toggle("sel", x.dataset.c === pick)); };
      list.appendChild(b);
    }
    q.oninput = () => { const s = q.value.toLowerCase().trim(); list.querySelectorAll(".lgi").forEach((x) => (x.style.display = !s || x.dataset.s.includes(s) ? "" : "none")); };
    setTimeout(() => list.querySelector(".sel")?.scrollIntoView({ block: "center" }), 60);
    if (await uiModal({ icon: "🌐", title: "Translate into…", ok: "Confirm", cancel: "Cancel", extra: box })) setT(pick);
  }
  $("tlTo").onclick = openSheet;
  const saved = localStorage.getItem("ry_tgt");
  setT(saved || (TL.find((t) => t[1] === sel.value) || TL[0])[0], false);
})();


// ---------- v58 AI song ----------
(function () {
  const STY = { pop: "catchy modern pop", ballad: "emotional slow ballad, piano and strings", rock: "energetic rock, electric guitars and drums", hiphop: "hip-hop beat with rap verses and a sung hook", lofi: "chill lo-fi, soft drums, warm keys", folk: "traditional Myanmar folk style with saung harp and pat waing feel" };
  const VOX = { m: "male lead vocal", f: "female lead vocal", d: "male and female duet", i: "instrumental only, no vocals" };
  const btnBusy = (b, on) => { b.disabled = on; b.style.opacity = on ? ".6" : ""; };
  $("sgWrite").onclick = async () => {
    const topic = $("sgTopic").value.trim();
    if (!topic) return uiAlert("ဘာအကြောင်း သီချင်းလဲ ရေးထည့်ပါ", "🎵");
    const lang = $("sgLang").value, inst = $("sgVoice").value === "i";
    const prompt = `Write an ORIGINAL song (never copy existing lyrics) in ${lang} about: ${topic}.\nGenre: ${STY[$("sgStyle").value]}. Vocals: ${VOX[$("sgVoice").value]}.\n` +
      (inst ? "It is instrumental: lyrics must be an empty string.\n" : "Use section tags [Verse 1] [Chorus] [Verse 2] [Bridge] [Chorus]. Natural, singable, rhyming where the language allows. About 2-3 minutes long.\n") +
      `Return JSON: {"title": "...", "style": "short English music style prompt with genre, instruments, BPM, mood, vocal type (no artist names)", "lyrics": "..."}`;
    btnBusy($("sgWrite"), true);
    try {
      let j, err;
      for (const m of [...new Set([$("textModel").value.trim(), "gemini-3.8-flash", "gemini-3.6-flash"])]) {
        try { j = await gemini(m, { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.9 } }); break; } catch (e) { err = e; if (e.net) throw e; }
      }
      if (!j) throw err || new Error("?");
      const t = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
      const o = JSON.parse(t.replace(/^```json|```$/g, "").trim());
      $("sgTitle").value = o.title || ""; $("sgPrompt").value = o.style || ""; $("sgLyrics").value = o.lyrics || "";
      toast("✅ သီချင်းစာ ရပြီ", "ok");
    } catch (e) { uiAlert(String(e.message || e)); }
    btnBusy($("sgWrite"), false);
  };
  const fullPrompt = () => {
    const st = $("sgPrompt").value.trim() || `${STY[$("sgStyle").value]}, ${VOX[$("sgVoice").value]}`;
    const ly = $("sgLyrics").value.trim();
    return `Create a full song${$("sgTitle").value.trim() ? ` called "${$("sgTitle").value.trim()}"` : ""}.\nStyle: ${st}\n` + (ly ? `Sing these lyrics in ${$("sgLang").value}:\n\n${ly}` : "Instrumental only, no vocals.");
  };
  $("sgGem").onclick = async () => {
    if (!$("sgLyrics").value.trim() && $("sgVoice").value !== "i") return uiAlert("သီချင်းစာ အရင်ရေးပါ (သို့) ✍️ နှိပ်ပါ", "🎵");
    try { await navigator.clipboard.writeText(fullPrompt()); toast("📋 ကူးပြီး – Gemini မှာ Paste လုပ်ပါ", "ok"); } catch { uiAlert("Copy မရဘူး – စာကို ကိုယ်တိုင်ကူးပါ"); }
    setTimeout(() => window.open("https://gemini.google.com/app", "_blank"), 400);
  };
  const findAudio = (o) => { if (!o || typeof o !== "object") return null; if (o.type === "audio" && o.data) return o; if (o.inlineData?.data && /audio/.test(o.inlineData.mimeType || "")) return { data: o.inlineData.data, mime_type: o.inlineData.mimeType }; for (const v of Object.values(o)) { const r = findAudio(v); if (r) return r; } return null; };
  $("sgLyria").onclick = async () => {
    if (!$("sgLyrics").value.trim() && $("sgVoice").value !== "i") return uiAlert("သီချင်းစာ အရင်ရေးပါ (သို့) ✍️ နှိပ်ပါ", "🎵");
    if (!(await uiConfirm("Lyria 3.5 က အလကား မရပါ – billing ဖွင့်ထားတဲ့ key ဆို တစ်ပုဒ် $0.08 ကျမယ်။ Free key ဆို error ပြမယ်။ ဆက်လုပ်မလား?", "🎶"))) return;
    const ks = keys(); if (!ks.length) return uiAlert("Gemini API key အရင်ထည့်ပါ", "🔑");
    btnBusy($("sgLyria"), true); toast("🎶 သီချင်းထုတ်နေတယ် (၁-၂ မိနစ်)...");
    let last = "";
    for (const k of ks) {
      try {
        const r = await fetch(`${geminiBase()}/v1beta/interactions?key=${encodeURIComponent(k)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: "lyria-3.5", input: fullPrompt() }) });
        const t = await r.text();
        if (!r.ok) { last = `${r.status}: ${t.slice(0, 160)}`; continue; }
        const au = findAudio(JSON.parse(t));
        if (!au) { last = "audio မပါ"; continue; }
        const bin = Uint8Array.from(atob(au.data), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bin], { type: au.mime_type || "audio/mpeg" }));
        $("sgAudio").src = url; $("sgAudio").classList.remove("hidden");
        $("sgDl").href = url; $("sgDl").download = ($("sgTitle").value.trim() || "recapyoon_song") + ".mp3"; $("sgDl").classList.remove("hidden");
        toast("✅ သီချင်း ရပြီ", "ok"); btnBusy($("sgLyria"), false); return;
      } catch (e) { last = String(e.message || e); }
    }
    btnBusy($("sgLyria"), false);
    uiAlert((/40[13]|429|billing|free tier|quota/i.test(last) ? "💳 ဒီ key မှာ billing မဖွင့်ထားလို့ မရပါ – 📋 Gemini မှာ အလကား ထုတ်တဲ့ ခလုတ်ကို သုံးပါ\n\n" : "❌ မရဘူး\n\n") + last);
  };
})();


// ---------- v59 AI story video ----------
(function () {
  let scenes = [];
  const dims = () => $("stAR").value === "16:9" ? [1280, 720] : [720, 1280];
  $("stImg").addEventListener("change", () => { const own = $("stImg").value === "own"; if (own) $("stFiles").click(); $("stFilesN").classList.toggle("hidden", !own); });
  $("stFiles").onchange = () => { const n = $("stFiles").files.length; $("stFilesN").textContent = n ? `🖼️ ${n} ပုံ ရွေးပြီး` : ""; if (n) { $("stN").value = String(Math.min(8, Math.max(1, n))); syncChips(); } };
  function draw() {
    const box = $("stScenes"); box.innerHTML = "";
    scenes.forEach((s, i) => {
      const d = document.createElement("div"); d.className = "seg";
      d.innerHTML = `<p class="lbl">🎬 ${i + 1}</p>`;
      const t = document.createElement("textarea"); t.rows = 3; t.value = s.text; t.oninput = () => (s.text = t.value);
      const p = document.createElement("input"); p.value = s.img; p.placeholder = "Image prompt (English)"; p.oninput = () => (s.img = p.value);
      d.append(t, p); box.appendChild(d);
    });
  }
  $("stWrite").onclick = () => run(async () => {
    const topic = $("stTopic").value.trim(); if (!topic) throw new Error("ဘာအကြောင်း video လဲ ရေးထည့်ပါ");
    const n = +$("stN").value, lang = $("lang").value;
    const prompt = `Write an ORIGINAL short narrated video story in ${lang} about: ${topic}.\nExactly ${n} scenes. Each scene: "text" = narration in ${lang}, 1-2 short spoken sentences (max 140 characters), and "img" = a vivid English image prompt for that scene (cinematic, same characters and style across scenes, no text in image, no real celebrities).\nReturn ONLY a JSON array: [{"text":"...","img":"..."}]`;
    log("✍️ ဇာတ်ညွှန်း ရေးနေတယ်...");
    let arr, err;
    for (const m of [...new Set([$("textModel").value.trim(), "gemini-3.8-flash", "gemini-3.6-flash"])]) {
      try { const j = await gemini(m, { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.9 } }); arr = parseArr(j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("")); if (arr?.length) break; } catch (e) { err = e; if (e.net) throw e; }
    }
    if (!arr?.length) throw err || new Error("ဇာတ်ညွှန်း မရဘူး၊ ထပ်စမ်းပါ");
    scenes = arr.map((x) => ({ text: String(x.text || ""), img: String(x.img || "") })); draw();
    log(`✅ ${scenes.length} ခန်း ရပြီ – ပြင်ချင်ရင် ပြင်ပြီး 🎬 နှိပ်ပါ`);
  });
  const loadImg = (src) => new Promise((ok, no) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => ok(im); im.onerror = () => no(new Error("ပုံ မရဘူး")); im.src = src; });
  async function aiImage(prompt, W, H, i) {
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 600))}?width=${W}&height=${H}&nologo=true&seed=${Date.now() % 100000 + i}`;
    for (let k = 0; k < 4; k++) {
      try { const r = await fetch(url); if (r.ok && /image/.test(r.headers.get("Content-Type") || "")) { const b = await r.blob(); return [await loadImg(URL.createObjectURL(b)), true]; } } catch (e) {}
      log(`⏳ ပုံ ${i + 1} – ${(k + 1) * 5}s စောင့်ပြီး ပြန်စမ်းမယ်`); await sleep((k + 1) * 5000);
    }
    return [null, false];
  }
  async function frame(im, W, H, crop, text, i) { // 1.2x canvas so ffmpeg can pan
    const c = document.createElement("canvas"); c.width = Math.round(W * 1.2 / 2) * 2; c.height = Math.round(H * 1.2 / 2) * 2;
    const x = c.getContext("2d");
    if (im) {
      const sw = im.naturalWidth, sh = im.naturalHeight * (crop ? 0.94 : 1); // crop hides the free-image watermark
      const sc = Math.max(c.width / sw, c.height / sh), dw = sw * sc, dh = sh * sc;
      x.drawImage(im, 0, 0, sw, sh, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
    } else {
      const g = x.createLinearGradient(0, 0, c.width, c.height); const hue = (i * 57) % 360;
      g.addColorStop(0, `hsl(${hue},60%,30%)`); g.addColorStop(1, `hsl(${hue + 40},60%,12%)`); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
    }
    const b = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    return new Uint8Array(await b.arrayBuffer());
  }
  const pieces = (t) => (t.match(/[^။.!?！？]+[။.!?！？]*/g) || [t]).map((s) => s.trim()).filter(Boolean);
  $("stMake").onclick = () => run(async () => {
    if (!scenes.length) throw new Error("ဇာတ်ညွှန်း အရင်ရေးပါ (✍️)");
    const own = $("stImg").value === "own", files = [...$("stFiles").files];
    if (own && !files.length) throw new Error("ဓာတ်ပုံ အရင်ရွေးပါ");
    const [W, H] = dims(), ff = await getFF(), names = [];
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i]; if (!s.text.trim()) continue;
      log(`🎬 ${i + 1}/${scenes.length} – ပုံ`);
      let im = null, crop = false;
      if (own) im = await loadImg(URL.createObjectURL(files[i % files.length])).catch(() => null);
      else [im, crop] = await aiImage(s.img || s.text, W, H, i);
      await ff.writeFile(`si${i}.jpg`, await frame(im, W, H, crop, s.text, i));
      log(`🎬 ${i + 1}/${scenes.length} – အသံ`);
      const v = await tts({ tr: s.text.trim(), g: $("ttsG").value || "m" });
      const an = `sa${i}.${v.ext}`; await ff.writeFile(an, new Uint8Array(v.wav).slice());
      const dur = (v.dur || 4) + 0.6;
      const ps = pieces(s.text), tot = ps.reduce((n, p) => n + p.length, 0) || 1; let t0 = 0;
      const subIn = [], ov = [];
      for (let k = 0; k < ps.length; k++) {
        const png = await subPng(ps[k], W); const pn = `ss${i}_${k}.png`; await ff.writeFile(pn, png.data);
        const t1 = k === ps.length - 1 ? dur : t0 + (v.dur || 4) * ps[k].length / tot;
        subIn.push("-i", pn); ov.push([t0, t1]); t0 = t1;
      }
      const dir = i % 4, D = dur.toFixed(2);
      const xs = ["(iw-ow)*t/" + D, "(iw-ow)*(1-t/" + D + ")", "(iw-ow)/2", "(iw-ow)/2"][dir], ys = ["(ih-oh)/2", "(ih-oh)/2", "(ih-oh)*t/" + D, "(ih-oh)*(1-t/" + D + ")"][dir];
      let fl = `[0:v]crop=${W}:${H}:x='${xs}':y='${ys}',fps=25,format=yuv420p[v0]`, last = "v0";
      ov.forEach(([a, b], k) => { fl += `;[${last}][${k + 2}:v]overlay=${subXY()[0]}:${subXY()[1]}:enable='between(t,${a.toFixed(2)},${b.toFixed(2)})'[o${k}]`; last = `o${k}`; });
      fl += `;[1:a]aresample=44100,aformat=channel_layouts=mono,apad=pad_dur=0.6[a]`;
      await ff.exec(["-loop", "1", "-t", D, "-i", `si${i}.jpg`, "-i", an, ...subIn, "-filter_complex", fl, "-map", `[${last}]`, "-map", "[a]", "-t", D, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "26", "-c:a", "aac", "-b:a", "96k", `sv${i}.mp4`]);
      names.push(`sv${i}.mp4`); prog(((i + 1) / scenes.length) * 90);
      if ($("engine").value !== "edge") await sleep(400);
    }
    if (!names.length) throw new Error("⚠️ စာကြောင်း မရှိသေးဘူး");
    await ff.writeFile("st.txt", new TextEncoder().encode(names.map((n) => `file '${n}'`).join("\n")));
    log("🎬 Video ပေါင်းနေတယ် (ဖုန်းမှာ မိနစ်အနည်းငယ်ကြာနိုင်)...");
    await ff.exec(["-f", "concat", "-safe", "0", "-i", "st.txt", "-c", "copy", "-movflags", "+faststart", "story.mp4"]);
    const data = await ff.readFile("story.mp4");
    const blob = new Blob([data.buffer], { type: "video/mp4" }), url = URL.createObjectURL(blob);
    const nm = "ai_video_" + Date.now() + ".mp4";
    const r = $("result"); r.src = url; r.classList.add("show");
    const a = $("dl"); a.href = url; a.download = nm; a.classList.remove("hidden"); a.textContent = "⬇️ Video Download";
    lastOut = { blob, nm }; prog(100); log("✅ ပြီးပါပြီ!");
    histAdd(nm, blob);
    r.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  const findB64 = (o, kind) => { if (!o || typeof o !== "object") return null; if (o.type === kind && o.data) return o; for (const v of Object.values(o)) { const r = findB64(v, kind); if (r) return r; } return null; };
  $("stOmni").onclick = async () => {
    const topic = $("stTopic").value.trim() || scenes.map((s) => s.img).join(". ");
    if (!topic) return uiAlert("ဘာအကြောင်း video လဲ ရေးထည့်ပါ", "🎞️");
    if (!(await uiConfirm("Gemini Omni video က အလကား မရပါ – billing ဖွင့်ထားတဲ့ key လိုတယ် (၁၅ စက္ကန့် တစ်ခုကို ငွေကျမယ်)။ Free key ဆို error ပြမယ်။ ဆက်လုပ်မလား?", "✨"))) return;
    const ks = keys(); if (!ks.length) return uiAlert("Gemini API key အရင်ထည့်ပါ", "🔑");
    log("✨ AI video ထုတ်နေတယ် (မိနစ်အနည်းငယ်)..."); pill(true);
    let last = "";
    for (const k of ks) {
      try {
        const r = await fetch(`${geminiBase()}/v1beta/interactions?key=${encodeURIComponent(k)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: "gemini-omni-1.2-flash", input: topic, response_format: { type: "video", aspect_ratio: $("stAR").value } }) });
        const t = await r.text();
        if (!r.ok) { last = `${r.status}: ${t.slice(0, 160)}`; continue; }
        const v = findB64(JSON.parse(t), "video"); if (!v) { last = "video မပါ"; continue; }
        const blob = new Blob([unb64(v.data)], { type: "video/mp4" }), url = URL.createObjectURL(blob), nm = "omni_" + Date.now() + ".mp4";
        const rv = $("result"); rv.src = url; rv.classList.add("show");
        const a = $("dl"); a.href = url; a.download = nm; a.classList.remove("hidden"); lastOut = { blob, nm };
        histAdd(nm, blob); pill(false); log("✅ ပြီးပါပြီ!"); return;
      } catch (e) { last = String(e.message || e); }
    }
    pill(false);
    uiAlert((/40[13]|429|billing|free tier|quota|not available/i.test(last) ? "💳 ဒီ key မှာ billing မဖွင့်ထားလို့ မရပါ – 🎬 အလကား Video ထုတ်တဲ့ ခလုတ်ကို သုံးပါ\n\n" : "❌ မရဘူး\n\n") + last);
  };
})();


// ---------- v60 subtitle position + style ----------
(function () {
  const box = $("subBox"), img = $("subImg"), v = $("preview");
  const chipRow = (id, items, key, def, lab) => {
    const row = $(id); row.innerHTML = "";
    items.forEach((it) => { const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.dataset.v = it[0]; b.innerHTML = lab(it); b.onclick = () => { localStorage.setItem(key, it[0]); mark(); paint(); }; row.appendChild(b); });
  };
  const mark = () => { const o = sfGet(); [["sfFont", o.font], ["sfStyle", o.style], ["sfColor", o.color], ["sfAnim", o.anim]].forEach(([id, val]) => $(id)?.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b.dataset.v === val))); };
  chipRow("sfFont", SF.fonts, "ry_sfFont", "noto", (f) => `<span style="font-family:${f[2].replace(/"/g, "'")};font-weight:${f[3]}">က ${f[1]}</span>`);
  chipRow("sfStyle", SF.styles, "ry_sfStyle", "box", (s) => s[1]);
  chipRow("sfColor", SF.colors, "ry_sfColor", "#ffffff", (c) => `<i style="background:${c[0]}"></i>${c[1]}`);
  if ($("sfAnim")) chipRow("sfAnim", SF.anims, "ry_sfAnim", "none", (a) => a[1]);
  $("sfSize").value = sfGet().size; $("sfSizeV").textContent = sfGet().size + "%";
  $("sfSize").oninput = () => { localStorage.setItem("ry_sfSize", $("sfSize").value); $("sfSizeV").textContent = $("sfSize").value + "%"; paint(); };
  let tok = 0;
  async function paint() {
    const on = $("subOn").checked && v.classList.contains("show");
    $("subCtl").classList.toggle("hidden", !$("subOn").checked); box.classList.toggle("hidden", !on);
    if (!on) return;
    const my = ++tok, W = vW || v.videoWidth || 720;
    const cs = segs.find((s) => v.currentTime >= s.start && v.currentTime < s.end); const sample = cs ? cs.tr || cs.orig || " " : (segs.find((s) => s.tr && s.tr.trim()) || {}).tr || "ဒီနေရာမှာ စာတန်းပေါ်မယ်";
    const p = await subPng(sample, W); if (my !== tok) return;
    const u = URL.createObjectURL(new Blob([p.data], { type: "image/png" }));
    img.onload = () => URL.revokeObjectURL(u); img.src = u;
    const an = sfGet().anim; img.className = ""; void img.offsetWidth; if (an !== "none") img.className = "sa-" + an;
    const bw = Math.max(25, Math.min(100, sfGet().w));
    box.style.width = bw + "%"; img.style.width = Math.min(100, (p.w / W) * 100 / bw * 100) + "%";
    place();
  }
  function place() {
    const o = sfGet(), r = v.getBoundingClientRect(), bw = box.offsetWidth / (r.width || 1) * 100, bh = box.offsetHeight / (r.height || 1) * 100;
    const x = Math.max(bw / 2, Math.min(100 - bw / 2, o.x)), y = Math.max(bh / 2, Math.min(100 - bh / 2, o.y));
    box.style.left = x + "%"; box.style.top = y + "%";
  }
  let drag = null;
  const hd = $("sbH");
  box.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); const o = sfGet(); drag = { r: v.getBoundingClientRect(), sx: e.clientX, sy: e.clientY, x: o.x, y: o.y, w: o.w, size: e.target === hd }; box.setPointerCapture?.(e.pointerId); });
  box.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (drag.size) { const nw = Math.max(25, Math.min(100, drag.w + (e.clientX - drag.sx) / drag.r.width * 200)); localStorage.setItem("ry_subW", nw.toFixed(1)); box.style.width = nw + "%"; place(); return; }
    const nx = Math.max(0, Math.min(100, drag.x + (e.clientX - drag.sx) / drag.r.width * 100)), ny = Math.max(0, Math.min(100, drag.y + (e.clientY - drag.sy) / drag.r.height * 100));
    localStorage.setItem("ry_subX", nx.toFixed(1)); localStorage.setItem("ry_subY", ny.toFixed(1)); place();
  });
  const end = () => { const s = drag?.size; drag = null; if (s) paint(); }; box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
  v.addEventListener("loadedmetadata", paint); addEventListener("resize", place);
  document.addEventListener("click", (e) => { if (e.target.closest(".chip.tog")) setTimeout(paint, 0); });
  window.paintSub = paint; mark(); paint();
})();

// ---------- v84 account: Gmail+password register, username/Gmail login, Telegram login, cloud sync (videos stay on phone) ----------
(function () {
  const box = $("acc"); if (!box) return;
  const S = () => (localStorage.getItem("ry_auth") || "").replace(/\/+$/, ""), T = () => localStorage.getItem("ry_tok") || "";
  const me = () => { try { return JSON.parse(localStorage.getItem("ry_me") || "null"); } catch (e) { return null; } };
  const api = async (path, body, method) => {
    const r = await fetch(S() + path, { method: method || (body ? "POST" : "GET"), headers: { "content-type": "application/json", ...(T() ? { authorization: "Bearer " + T() } : {}) }, body: body ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined });
    const j = await r.json().catch(() => ({ err: "Server error " + r.status })); if (!r.ok || j.err) { if (r.status === 401 && T() && path.startsWith("/data")) out(true); throw new Error(j.err || "Error " + r.status); } return j; };
  const SKIP = ["ry_tok", "ry_me", "ry_auth", "dm_pimg"];
  const pack = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^(ry_|dm_)/.test(k) && !SKIP.includes(k)) o[k] = localStorage.getItem(k); } return JSON.stringify({ at: Date.now(), ls: o }); };
  const done = async (j) => { localStorage.setItem("ry_tok", j.token); localStorage.setItem("ry_me", JSON.stringify(j.user)); paint(); toast("✅ " + j.user.name + " ဝင်ပြီး", "ok");
    try { const d = (await api("/data")).data; if (d && d.ls && (await uiModal({ icon: "☁️", text: "Cloud ထဲမှာ သိမ်းထားတာ ရှိတယ်။ ဒီဖုန်းထဲ ပြန်ယူမလား?", ok: "ပြန်ယူမယ်", cancel: "မယူဘူး" }))) pull(d); } catch (e) {} };
  const pull = (d) => { Object.entries(d.ls).forEach(([k, v]) => localStorage.setItem(k, v)); toast("✅ ပြန်ယူပြီး – app ပြန်ဖွင့်နေတယ်", "ok"); setTimeout(() => location.reload(), 900); };
  const out = (silent) => { localStorage.removeItem("ry_tok"); localStorage.removeItem("ry_me"); paint(); if (!silent) toast("Logout လုပ်ပြီး", "ok"); };
  window.ryTg = async (u) => { document.querySelector(".mshade")?.click(); try { await done(await api("/tg", u)); } catch (e) { toast(e.message, "err"); } };
  async function open(tab) {
    const f = document.createElement("div"); f.className = "accf";
    f.innerHTML = `<div class="acct"><button type="button" data-t="in">Login</button><button type="button" data-t="up">Register</button></div>
      <input class="aS" placeholder="Server URL (https://...workers.dev)" inputmode="url">
      <input class="aU" placeholder="Username" autocomplete="username" autocapitalize="none">
      <input class="aE" placeholder="Gmail" type="email" autocomplete="email" autocapitalize="none">
      <input class="aI" placeholder="Username သို့ Gmail" autocomplete="username" autocapitalize="none">
      <input class="aP" placeholder="Password" type="password" autocomplete="current-password">
      <div class="atg"></div>`;
    const q = (c) => f.querySelector(c), set = (t) => { tab = t; f.querySelectorAll(".acct button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
      q(".aU").hidden = q(".aE").hidden = t !== "up"; q(".aI").hidden = t !== "in"; };
    f.querySelectorAll(".acct button").forEach((b) => (b.onclick = () => set(b.dataset.t))); set(tab || "in");
    q(".aS").value = S(); q(".aS").hidden = !!S();
    if (S()) api("/cfg").then((c) => { if (!c.bot) return; const s = document.createElement("script"); s.async = true; s.src = "https://telegram.org/js/telegram-widget.js?22";
      s.setAttribute("data-telegram-login", c.bot); s.setAttribute("data-size", "large"); s.setAttribute("data-radius", "12"); s.setAttribute("data-onauth", "ryTg(user)"); s.setAttribute("data-request-access", "write"); q(".atg").appendChild(s); }).catch(() => {});
    if (!(await uiModal({ icon: "🔐", title: "RecapYoon Account", ok: "ဝင်မယ်", cancel: "မလုပ်တော့ဘူး", extra: f }))) return;
    if (q(".aS").value.trim()) localStorage.setItem("ry_auth", q(".aS").value.trim());
    if (!S()) { toast("Server URL ထည့်ပါ", "err"); return open(tab); }
    try { await done(tab === "up" ? await api("/register", { username: q(".aU").value, email: q(".aE").value, password: q(".aP").value }) : await api("/login", { id: q(".aI").value, password: q(".aP").value })); }
    catch (e) { toast(e.message, "err"); open(tab); }
  }
  function paint() {
    const u = T() && me();
    if (!u) { box.innerHTML = `<button type="button" class="accb">🔐 Login / Register</button>`; box.querySelector("button").onclick = () => open("in"); return; }
    box.innerHTML = `<div class="accu"><b></b><small></small></div><div class="accr"><button type="button" data-a="up">☁️ သိမ်း</button><button type="button" data-a="down">⬇️ ပြန်ယူ</button><button type="button" data-a="out">Logout</button></div>`;
    box.querySelector("b").textContent = "👤 " + u.name; box.querySelector("small").textContent = u.email || (u.tg ? "Telegram @" + u.tg : "");
    box.querySelectorAll("[data-a]").forEach((b) => (b.onclick = async () => {
      try { if (b.dataset.a === "up") { await api("/data", pack(), "PUT"); toast("☁️ Cloud ထဲ သိမ်းပြီး", "ok"); }
        else if (b.dataset.a === "down") { const d = (await api("/data")).data; if (!d) return toast("Cloud ထဲ ဘာမှ မသိမ်းရသေးဘူး", "ok"); if (await uiConfirm("ဒီဖုန်းထဲက setting တွေကို cloud ထဲကဟာနဲ့ အစားထိုးမလား?", "⬇️")) pull(d); }
        else if (await uiConfirm("Logout လုပ်မလား?", "👋")) out(); } catch (e) { toast(e.message, "err"); } }));
  }
  paint();
})();

// ---------- v99 Google Drive sync (user's own Drive, scope drive.file, no backend) ----------
async function histAdd(name, blob) {
  const k = "h:" + Date.now();
  await idb.set(k, { name, blob }); renderHist();
  DRV?.upVideo(k, name, blob);
}
var DRV = (() => {
  const CID = "1071828099462-feqk4qs3tid3d7s2pppfhaugt1hjbdm0.apps.googleusercontent.com";
  const SC = "https://www.googleapis.com/auth/drive.file", API = "https://www.googleapis.com/drive/v3/files", UP = "https://www.googleapis.com/upload/drive/v3/files";
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  let tok = null, exp = 0, tc = null, folder = LS("ry_drvF") || "", remote = [], busy = false;
  const on = () => LS("ry_drv") === "1";
  const gis = () => window.google?.accounts?.oauth2 ? Promise.resolve() : new Promise((r, j) => { const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.onload = r; s.onerror = () => j(new Error("Google login မဖွင့်နိုင်ဘူး")); document.head.appendChild(s); });
  try { const c = JSON.parse(LS("ry_drvT") || "null"); if (c && c.e > Date.now() + 60000) { tok = c.t; exp = c.e; } } catch (e) {}
  let armed = false;
  const arm = () => { if (armed || !on()) return; armed = true; const f = () => { document.removeEventListener("pointerup", f, true); armed = false; sync(true); }; document.addEventListener("pointerup", f, true); };
  async function token(interactive) {
    if (tok && Date.now() < exp - 60000) return tok;
    // Browsers block a login popup that is not started by a tap: wait for the user's next tap instead
    if (!interactive && navigator.userActivation && !navigator.userActivation.isActive) { arm(); throw new Error("tap"); }
    await gis();
    return new Promise((r, j) => {
      tc = google.accounts.oauth2.initTokenClient({ client_id: CID, scope: SC, callback: (t) => { if (t.error) return j(new Error(t.error)); tok = t.access_token; exp = Date.now() + (+t.expires_in || 3600) * 1000; LS("ry_drvT", JSON.stringify({ t: tok, e: exp })); r(tok); }, error_callback: (e) => j(new Error(e.type || "login cancel")) });
      tc.requestAccessToken({ prompt: interactive ? "consent" : "", hint: LS("ry_drvE") || undefined });
    });
  }
  async function api(url, o = {}, raw) {
    const t = await token(false);
    const r = await fetch(url, { ...o, headers: { Authorization: "Bearer " + t, ...(o.headers || {}) } });
    if (r.status === 401) { tok = null; LS("ry_drvT", null); return api(url, o, raw); }
    if (!r.ok && r.status !== 204) throw new Error("Drive " + r.status + " " + (await r.text()).slice(0, 120));
    return raw ? r : r.status === 204 ? null : r.json();
  }
  async function dir() {
    if (folder) { try { const f = await api(`${API}/${folder}?fields=id,trashed`); if (!f.trashed) return folder; } catch (e) {} }
    const q = encodeURIComponent("name='RecapYoon' and mimeType='application/vnd.google-apps.folder' and trashed=false");
    const l = await api(`${API}?q=${q}&fields=files(id)&spaces=drive`);
    folder = l.files[0]?.id || (await api(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "RecapYoon", mimeType: "application/vnd.google-apps.folder" }) })).id;
    LS("ry_drvF", folder); return folder;
  }
  async function find(name) { const q = encodeURIComponent(`name='${name}' and '${await dir()}' in parents and trashed=false`); return (await api(`${API}?q=${q}&fields=files(id)`)).files[0]?.id; }
  async function putJson(name, obj) {
    const id = await find(name), body = JSON.stringify(obj);
    if (id) return api(`${UP}/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body });
    const fd = new FormData();
    fd.append("m", new Blob([JSON.stringify({ name, parents: [await dir()] })], { type: "application/json" }));
    fd.append("f", new Blob([body], { type: "application/json" }));
    return api(`${UP}?uploadType=multipart`, { method: "POST", body: fd });
  }
  async function getJson(name) { const id = await find(name); return id ? api(`${API}/${id}?alt=media`) : null; }
  // ---- settings + subtitles ----
  const skip = /^(ry_job|ry_last|ry_drv|ry_auth|ry_i18n2_|dm_ffmt)/;
  function setDump() { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^(dm_|ry_)/.test(k) && !skip.test(k)) o[k] = localStorage.getItem(k); } return o; }
  async function subsDump() { const o = {}; for (const k of await idb.keys()) if (/^v:.*:segs$/.test(String(k))) o[k] = await idb.get(k); return o; }
  async function pushMeta() { await putJson("settings.json", setDump()); await putJson("subtitles.json", await subsDump()); }
  async function pullMeta() {
    const st = await getJson("settings.json"); let ch = 0;
    if (st) for (const [k, v] of Object.entries(st)) if (!skip.test(k) && LS(k) !== v) { if (k === "dm_keys" && LS(k) && v.length < LS(k).length) continue; LS(k, v); ch++; }
    const sb = await getJson("subtitles.json"); if (sb) for (const [k, v] of Object.entries(sb)) if (!(await idb.get(k))) await idb.set(k, v);
    return ch;
  }
  // ---- videos ----
  async function upVideo(k, name, blob) {
    if (!on()) return;
    try {
      log("☁️ Drive ထဲ တင်နေတယ်… " + (blob.size / 1048576).toFixed(0) + " MB");
      const t = await token(false);
      const s = await fetch(`${UP}?uploadType=resumable`, { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": String(blob.size) }, body: JSON.stringify({ name, parents: [await dir()], appProperties: { ry: k } }) });
      const loc = s.headers.get("Location"); if (!s.ok || !loc) throw new Error("Drive " + s.status);
      const r = await fetch(loc, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: blob });
      if (!r.ok) throw new Error("Drive " + r.status);
      const f = await r.json(), it = await idb.get(k); if (it) await idb.set(k, { ...it, did: f.id });
      log("☁️ Drive ထဲ သိမ်းပြီး"); renderHist(); pushMeta().catch(() => {});
    } catch (e) { if (e.message === "tap") return log("☁️ Screen ကို တစ်ချက်နှိပ်ရင် Drive ထဲ တင်ပေးမယ်"); log("⚠️ Drive တင်မရ: " + (e.message || e) + " – ဖုန်းထဲမှာတော့ ရှိတယ်"); }
  }
  async function list() {
    const q = encodeURIComponent(`'${await dir()}' in parents and mimeType='video/mp4' and trashed=false`);
    let out = [], pt = "";
    do { const l = await api(`${API}?q=${q}&fields=nextPageToken,files(id,name,size,createdTime,appProperties)&pageSize=200${pt ? "&pageToken=" + pt : ""}`); out = out.concat(l.files); pt = l.nextPageToken; } while (pt);
    return out;
  }
  async function del(id) {
    try { await api(`${API}/${id}`, { method: "DELETE" }); }
    catch (e) { if (!/Drive 404/.test(e.message || "")) { log("⚠️ Drive ဖျက်မရ: " + (e.message || e)); return; } } // 404 = already gone from Drive, treat as deleted
    remote = remote.filter((f) => f.id !== id);
  }
  async function fetchBlob(f) { log("☁️ Drive ကနေ ယူနေတယ်…"); const r = await api(`${API}/${f.id}?alt=media`, {}, true); return new Blob([await r.blob()], { type: "video/mp4" }); }
  function renderRemote(box, ks) {
    if (!on() || !remote.length) return;
    const have = new Set(ks.map(String));
    const ids = new Set(); // local items already linked
    remote.filter((f) => !have.has(f.appProperties?.ry || "")).forEach((f) => {
      if (box.querySelector(".hempty")) box.innerHTML = "";
      const row = document.createElement("div"); row.className = "hh";
      row.innerHTML = `<span class="av" style="background:#1a6fe8">☁</span><span class="tx"><b></b><small></small></span><span class="hbtns"><button type="button" class="hb pl">▶</button><button type="button" class="hb rm">✕</button></span>`;
      row.querySelector("b").textContent = f.name;
      row.querySelector("small").textContent = `${new Date(f.createdTime).toLocaleDateString()} · ${(+f.size / 1048576).toFixed(1)} MB · Drive`;
      const play = async () => { try { pill(true); const b = await fetchBlob(f); const k = f.appProperties?.ry || "h:" + Date.parse(f.createdTime); await idb.set(k, { name: f.name, blob: b, did: f.id }); pill(false); renderHist(); playModal(b, f.name); } catch (e) { pill(false); if (/Drive 404/.test(e.message || "")) { remote = remote.filter((x) => x.id !== f.id); renderHist(); return log("☁️ ဒီ video Drive ထဲမှာ မရှိတော့ဘူး – စာရင်းကနေ ဖယ်လိုက်ပြီ"); } log("❌ " + (e.message || e)); } };
      row.querySelector(".pl").onclick = play; row.querySelector(".av").onclick = play;
      row.querySelector(".rm").onclick = async () => { if (await uiConfirm("Drive ထဲက ဒီ video ဖျက်မလား?")) { await del(f.id); renderHist(); } };
      box.appendChild(row);
    });
  }
  async function sync(quiet) {
    if (!on() || busy) return; busy = true;
    try {
      const ch = await pullMeta();
      remote = await list();
      // local videos not yet on Drive -> upload
      const ids = new Set(remote.map((f) => f.id));
      for (const k of (await idb.keys()).filter((x) => String(x).startsWith("h:"))) {
        const it = await idb.get(k); if (!it) continue;
        if (it.did && !ids.has(it.did)) { await idb.set(k, { ...it, did: undefined }); continue; } // deleted on another device: keep local copy only
        if (!it.did && it.blob) await upVideo(k, it.name, it.blob);
      }
      remote = await list();
      await pushMeta(); renderHist(); paint();
      if (!quiet) log("☁️ Drive နဲ့ ညှိပြီး – video " + remote.length);
      if (ch && !quiet) log("☁️ Setting " + ch + " ခု Drive ကနေ ယူပြီး – refresh လုပ်ရင် အကုန်သက်ရောက်မယ်");
    } catch (e) { if (!quiet && e.message !== "tap") log("⚠️ Drive: " + (e.message || e)); }
    finally { busy = false; }
  }
  async function connect() {
    try {
      await token(true); LS("ry_drv", "1");
      try { const a = await api("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName,photoLink)"); LS("ry_drvE", a.user.emailAddress); if (!LS("dm_pname") && a.user.displayName) LS("dm_pname", a.user.displayName); if (!LS("dm_pimg") && a.user.photoLink) LS("dm_pimg", a.user.photoLink); } catch (e) {}
      gateOff(); window.dispatchEvent(new HashChangeEvent("hashchange"));
      paint(); await sync(false);
    } catch (e) { if ($("gErr")) $("gErr").textContent = "Login မရ: " + (e.message || e) + " – ပြန်နှိပ်ပါ"; else uiAlert("Google Drive ချိတ်မရ: " + (e.message || e), "☁️"); }
  }
  async function menu() {
    if (!on()) return connect();
    const ok = await uiModal({ icon: "☁️", title: "Google Drive", text: (LS("ry_drvE") || "") + "\nVideo, စာတန်း, setting တွေ Drive ထဲ RecapYoon folder မှာ သိမ်းထားတယ်", ok: "🔄 Sync", cancel: "ဖြုတ်မယ်" });
    if (ok) return sync(false);
    if (await uiConfirm("Drive ချိတ်ထားတာ ဖြုတ်မလား? (Drive ထဲက file တွေ မဖျက်ဘူး)")) { try { if (tok) google.accounts.oauth2.revoke(tok, () => {}); } catch (e) {} tok = null; remote = []; LS("ry_drv", null); LS("ry_drvT", null); LS("ry_drvE", null); LS("ry_drvF", null); folder = ""; location.reload(); }
  }
  function paint() { const e = $("prDe"); if (e) e.textContent = on() ? (LS("ry_drvE") || "ချိတ်ပြီး").replace(/@.*/, "") + " ✓" : "ချိတ်မယ်"; }
  if ($("prD")) $("prD").onclick = (e) => { e.preventDefault(); menu(); };
  // ---- welcome login screen (first open) ----
  function gateOff() { document.documentElement.classList.remove("gated"); const g = $("ryGate"); if (g) { g.style.opacity = "0"; setTimeout(() => g.remove(), 250); } }
  function gate() {
    if (on()) return gateOff();
    gis().catch(() => {});
    let g = $("ryGate");
    if (!g) return; // gate HTML is written by index.html before the page draws
    document.documentElement.classList.add("gated");
    $("gGo").onclick = () => { $("gErr").textContent = ""; connect(); };
  }
  setTimeout(gate, 0);
  paint();
  let pend = 0; const soon = () => { if (!on() || !tok) return; clearTimeout(pend); pend = setTimeout(() => pushMeta().catch(() => {}), 8000); };
  const _set = idb.set; idb.set = (k, v) => { const p = _set(k, v); if (/^v:.*:segs$/.test(String(k))) soon(); return p; };
  if (on()) { if (tok) setTimeout(() => sync(true), 2500); else arm(); }
  return { upVideo, del, renderRemote, sync, connect };
})();


// ---------- v108 Agnes + Anam video ----------
(function () {
  const g = (k) => localStorage.getItem(k) || "";
  $("agK").value = g("ry_agK"); $("anK").value = g("ry_anK"); $("anW").value = g("ry_anW");
  $("saveVK").onclick = () => { localStorage.setItem("ry_agK", $("agK").value.trim()); localStorage.setItem("ry_anK", $("anK").value.trim()); localStorage.setItem("ry_anW", $("anW").value.trim().replace(/\/+$/, "")); uiAlert("သိမ်းပြီးပါပြီ", "✅"); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const show = async (url, nm) => {
    const rv = $("result"), a = $("dl");
    try {
      const r = await fetch(url); if (!r.ok) throw 0;
      const blob = await r.blob(), u = URL.createObjectURL(blob);
      rv.src = u; a.href = u; a.download = nm; lastOut = { blob, nm }; histAdd(nm, blob);
    } catch (e) { rv.src = url; a.href = url; a.target = "_blank"; a.removeAttribute("download"); }
    rv.classList.add("show"); a.classList.remove("hidden"); pill(false); log("✅ ပြီးပါပြီ!");
  };
  $("stAgnes").onclick = async () => {
    const k = g("ry_agK"); if (!k) { location.hash = "#settings"; return uiAlert("Agnes AI key အရင်ထည့်ပါ", "🔑"); }
    const topic = $("stTopic").value.trim(); if (!topic) return uiAlert("ဘာအကြောင်း video လဲ ရေးထည့်ပါ", "🎞️");
    const H = { Authorization: "Bearer " + k, "Content-Type": "application/json" };
    log("🆓 Agnes video ထုတ်နေတယ်..."); pill(true);
    try {
      let r = await fetch("https://apihub.agnes-ai.com/v1/videos", { method: "POST", headers: H, body: JSON.stringify({ model: "agnes-video-2.5-flash", prompt: topic, mode: "text", seconds: "5", size: "720P", aspect_ratio: $("stAR").value }) });
      let j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status + ": " + (j.error?.message || j.message || JSON.stringify(j).slice(0, 160)));
      const id = j.video_id || j.id;
      for (let i = 0; i < 200; i++) {
        await sleep(i < 5 ? 3000 : 5000);
        r = await fetch(`https://apihub.agnes-ai.com/agnesapi?video_id=${encodeURIComponent(id)}&model_name=agnes-video-2.5-flash`, { headers: { Authorization: "Bearer " + k } });
        if (r.status === 429) continue;
        j = await r.json().catch(() => ({}));
        if (j.status === "completed" && j.url) return show(j.url, "agnes_" + Date.now() + ".mp4");
        if (j.status === "failed") throw new Error(j.error?.message || "failed");
        if (j.progress != null) log(`⏳ ${j.progress}%`);
      }
      throw new Error("အချိန်ကြာလွန်းတယ်");
    } catch (e) { pill(false); uiAlert("❌ Agnes မရဘူး\n\n" + (e.message || e)); }
  };
  const anH = () => ({ Authorization: "Bearer " + g("ry_anK") });
  $("anLoad").onclick = async () => {
    if (!g("ry_anK")) { location.hash = "#settings"; return uiAlert("Anam AI key အရင်ထည့်ပါ", "🔑"); }
    try {
      const [a, v] = await Promise.all([fetch("https://api.anam.ai/v1/avatars?perPage=100", { headers: anH() }).then((r) => r.json()), fetch("https://api.anam.ai/v1/voices?perPage=100", { headers: anH() }).then((r) => r.json())]);
      const fill = (el, arr, lab) => { el.innerHTML = ""; (arr || []).forEach((x) => { const o = document.createElement("option"); o.value = x.id; o.textContent = lab(x); el.appendChild(o); }); };
      fill($("anAv"), a.data, (x) => x.displayName + (x.variantName ? " · " + x.variantName : ""));
      fill($("anVo"), v.data, (x) => x.displayName + (x.gender ? " · " + x.gender[0] : "") + (x.country ? " · " + x.country : ""));
      log(`👤 ${a.data?.length || 0} avatar · 🔊 ${v.data?.length || 0} အသံ`);
    } catch (e) { uiAlert("❌ စာရင်းမရဘူး – key စစ်ပါ\n\n" + (e.message || e)); }
  };
  $("anMake").onclick = async () => {
    const w = g("ry_anW"); if (!g("ry_anK")) { location.hash = "#settings"; return uiAlert("Anam AI key အရင်ထည့်ပါ", "🔑"); }
    const script = $("stTopic").value.trim(); if (!script) return uiAlert("Avatar ပြောမယ့်စာ ရေးထည့်ပါ", "🗣️");
    if (!$("anAv").value || !$("anVo").value) return uiAlert("🔄 စာရင်းယူ ပြီး Avatar နဲ့ အသံ ရွေးပါ", "👤");
    log("🗣️ Avatar video ထုတ်နေတယ်..."); pill(true);
    try {
      let r = await fetch(w ? w + "/v1/avatar-videos" : location.origin + "/api/anam?p=/v1/avatar-videos", { method: "POST", headers: { ...anH(), "Content-Type": "application/json", "X-Idem": "ry" + Date.now() }, body: JSON.stringify({ script, avatarId: $("anAv").value, voiceId: $("anVo").value }) });
      let j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status + ": " + (j.message || j.error?.message || JSON.stringify(j).slice(0, 160)));
      for (let i = 0; i < 200; i++) {
        await sleep(5000);
        r = await fetch("https://api.anam.ai/v1/avatar-videos/" + encodeURIComponent(j.id), { headers: anH() });
        const s = await r.json().catch(() => ({}));
        if (s.status === "completed" && s.content?.available && s.content.url) return show(s.content.url, "anam_" + Date.now() + ".mp4");
        if (s.status === "failed" || s.status === "cancelled") throw new Error(s.failure?.code || s.status);
        if (s.status) log("⏳ " + s.status);
      }
      throw new Error("အချိန်ကြာလွန်းတယ်");
    } catch (e) { pill(false); uiAlert("❌ Anam မရဘူး\n\n" + (e.message || e) + (g("ry_anW") ? "" : "\n\n💡 404 ဆို Vercel မှာ api/anam.js တင်ပါ")); }
  };
})();
