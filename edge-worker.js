// RecapYoon Edge TTS – Cloudflare Worker (single file, paste into dashboard editor)
// Port of edge-tts (python 7.4.2) drm.generate_sec_ms_gec_v2 using BigInt.
const M = 0xFFFFFFFFn;
const INITIAL = [0x6A09E667n, 0xBB67AE85n, 0x3C6EF372n, 0xA54FF53An, 0x510E527Fn, 0x9B05688Cn, 0x1F83D9ABn, 0x5BE0CD19n];
const STATE = [0xFD9FBEA2n, 0x91243CE7n, 0xBE499094n, 0xCD2E1E0An, 0x6C006F49n, 0x04BD35ABn, 0xFEB0A7E4n, 0x03EFFBD2n];
const SCHEDULE = [0xEB24BF9En, 0x1558691Fn, 0xA0C09EE2n, 0x0CFA32BAn, 0xA622EE8Cn, 0xD1DD9491n, 0xC0DD25A0n, 0xF9E70AB6n, 0xF0C31573n, 0x7058CE4En, 0x7188E606n, 0x00E5AB33n, 0xD258B060n, 0x72766564n];
const K = [0x428A2F98, 0x71374491, 0xB5C0FBCF, 0xE9B5DBA5, 0x3956C25B, 0x59F111F1, 0x923F82A4, 0xAB1C5ED5, 0xD807AA98, 0x12835B01, 0x243185BE, 0x550C7DC3, 0x72BE5D74, 0x80DEB1FE, 0x9BDC06A7, 0xC19BF174, 0xE49B69C1, 0xEFBE4786, 0x0FC19DC6, 0x240CA1CC, 0x2DE92C6F, 0x4A7484AA, 0x5CB0A9DC, 0x76F988DA, 0x983E5152, 0xA831C66D, 0xB00327C8, 0xBF597FC7, 0xC6E00BF3, 0xD5A79147, 0x06CA6351, 0x14292967, 0x27B70A85, 0x2E1B2138, 0x4D2C6DFC, 0x53380D13, 0x650A7354, 0x766A0ABB, 0x81C2C92E, 0x92722C85, 0xA2BFE8A1, 0xA81A664B, 0xC24B8B70, 0xC76C51A3, 0xD192E819, 0xD6990624, 0xF40E3585, 0x106AA070, 0x19A4C116, 0x1E376C08, 0x2748774C, 0x34B0BCB5, 0x391C0CB3, 0x4ED8AA4A, 0x5B9CCA4F, 0x682E6FF3, 0x748F82EE, 0x78A5636F, 0x84C87814, 0x8CC70208, 0x90BEFFFA, 0xA4506CEB, 0xBEF9A3F7, 0xC67178F2].map(BigInt);
const ADJ = 0xC9DC06A7n;
const KB = [...K.slice(0, 14), ADJ, ...K.slice(15)];
const S0ADJ = 0x059C0B80n, S1ADJ = 0x000B92C0n;
const CS = [[0xE82E91B1n, 0xB32700D0n], [0x44DE24C6n, 0x88DFF51Dn], [0x3BEB65BCn, 0x29514038n], [0xC89C5933n, 0xB328CBDFn], [0x8D1EC211n, 0xD405B4D5n], [0x314EF5D5n, 0x26E55F3Cn], [0xE92491B1n, 0x607801C6n], [0xF0A5B9D5n, 0x82B2C1FBn], [0x06064CF3n, 0xFA51A3DAn], [0xDA79FA60n, 0x207CC464n], [0xBED20560n, 0x3C3C74F3n], [0x89F9C9F8n, 0xD2D14B61n], [0x35FA38C6n, 0xBB04A2C1n], [0xCB49E3C6n, 0xC5626167n]];
const CSF = 0x82893933n, CSA0 = 0xF2F90B1An, CSA1 = 0x0B1A0000n;

const rol16 = (v) => { v &= M; return ((v << 16n) | (v >> 16n)) & M; };
const rotr = (x, n) => ((x >> n) | (x << (32n - n))) & M;
const sig0 = (v) => ((v >> 7n) ^ (v << 25n) ^ (v >> 18n) ^ (v << 14n) ^ (v >> 3n)) & M;
const sig1 = (v) => ((v >> 17n) ^ (v << 15n) ^ (v >> 19n) ^ (v << 13n) ^ (v >> 10n)) & M;

function rounds(state, w, first = 0) {
  let [a, b, c, d, e, f, g, h] = state;
  const k = first === 14 ? KB : K;
  for (let i = first; i < 64; i++) {
    const t1 = (h + (rotr(e, 6n) ^ rotr(e, 11n) ^ rotr(e, 25n)) + (g ^ (e & (f ^ g))) + k[i] + w[i]);
    const t2 = (rotr(a, 2n) ^ rotr(a, 13n) ^ rotr(a, 22n)) + ((a & b) | (c & (a | b)));
    h = g; g = f; f = e; e = (d + t1) & M; d = c; c = b; b = a; a = (t1 + t2) & M;
  }
  return [a, b, c, d, e, f, g, h];
}
function expand(w, first = 16) {
  for (let i = first; i < 64; i++) w.push((sig1(w[i - 2]) + w[i - 7] + sig0(w[i - 15]) + w[i - 16]) & M);
}
const be = (bytes) => bytes.reduce((acc, x) => (acc << 8n) | BigInt(x), 0n);

function shaInit(data) {
  const w = new Array(14).fill(0n);
  w.push(be(data.slice(0, 3)));
  w.push(be(data.slice(3, 7)));
  for (let i = 16; i < 30; i++) {
    let v = SCHEDULE[i - 16];
    if (i - 2 >= 14) v += i === 16 ? (sig1(w[i - 2]) ^ S1ADJ) : sig1(w[i - 2]);
    if (i - 7 >= 14) v += w[i - 7];
    if (i - 15 >= 14) v += i === 29 ? (sig0(w[i - 15]) ^ S0ADJ) : sig0(w[i - 15]);
    w.push(v & M);
  }
  w.push((sig1(w[28]) + w[23] + sig0(w[15]) + w[14] + ADJ - K[14]) & M);
  expand(w, 31);
  const wk = rounds(STATE, w, 14);
  return INITIAL.map((x, i) => (x + wk[i]) & M);
}
function shaDigest(data) {
  const len = 57 + data.length;
  const padLen = ((55 - len) % 64 + 64) % 64;
  const tail = [...data.slice(7), 0x80, ...new Array(padLen).fill(0)];
  const bits = BigInt(len * 8);
  for (let i = 7; i >= 0; i--) tail.push(Number((bits >> BigInt(i * 8)) & 0xFFn));
  let st = shaInit(data.slice(0, 7));
  for (let o = 0; o < tail.length; o += 64) {
    const w = [];
    for (let j = 0; j < 16; j++) w.push(be(tail.slice(o + j * 4, o + j * 4 + 4)));
    expand(w);
    const wk = rounds(st, w);
    st = st.map((x, i) => (x + wk[i]) & M);
  }
  const out = [];
  st.forEach((x) => { for (let i = 3; i >= 0; i--) out.push(Number((x >> BigInt(i * 8)) & 0xFFn)); });
  return out;
}
const le32 = (b, o) => BigInt(b[o]) | (BigInt(b[o + 1]) << 8n) | (BigInt(b[o + 2]) << 16n) | (BigInt(b[o + 3]) << 24n);
function wordsLe4Even(data) {
  const p = [...data]; while (p.length % 4) p.push(0);
  const w = []; for (let i = 0; i < p.length; i += 4) w.push(le32(p, i));
  if (w.length % 2) w.push(0n);
  return w;
}
function cs64(data, digest) {
  let ka = le32(digest, 0) | 1n, kb = le32(digest, 4) | 1n;
  const fac = [(ka * CSF) & M, (kb * CSF) & M];
  const terms = CS.map(([c], i) => (c * fac[i % 2]) & M);
  const offs = CS.map(([, o]) => o);
  wordsLe4Even([0, ...data]).forEach((word, i) => {
    let term = word * (i % 2 === 0 ? ka : kb);
    let off = rol16(word) * (i % 2 === 0 ? 0xEF0569FBn : 0xC31713DBn);
    if (i === 0) { term += CSA0 * fac[0]; off += CSA1; }
    terms.push(term & M); offs.push(off & M);
  });
  let swapAcc = 0n, swapLast = 0n, state = 0n, acc = 0n;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1];
    let t = rol16((offs[i] + x) & M);
    let q = (t * 0x76F50F34n) & M;
    swapAcc += (rol16(q) * 0xC3EFEA97n + q) & M;
    t = rol16((offs[i + 1] + y) & M);
    q = (t * 0x1881CE3Cn) & M;
    swapLast = (rol16(q) * 0x35BD1EC9n + q) & M;
    swapAcc = (swapAcc + swapLast) & M;
    state = (state * ka + x) & M;
    state = (rol16(state) * 0xCF98B111n) & M;
    state = (rol16(state) * 0x87085B9Fn) & M;
    state = (rol16(state) * 0x12CEB96Dn) & M;
    state = (rol16(state) * 0x257E1D83n) & M;
    acc += state;
    t = (state * kb + y) & M;
    t = (rol16(t) * 0xA27416F5n) & M;
    t = (rol16(t) * 0xD38396FFn) & M;
    state = (rol16((rol16(t) * 0x7C932B89n) & M) * 0xBFA49F69n) & M;
    acc = (acc + state) & M;
  }
  return [swapLast ^ state, swapAcc ^ acc];
}
const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
const le32bytes = (v) => [0, 1, 2, 3].map((i) => Number((v >> BigInt(i * 8)) & 0xFFn));

const TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
function secMsGec(unix) {
  let t = BigInt(Math.floor(unix)) + 11644473600n;
  t -= t % 300n;
  t *= 10000000n;
  const data = [...new TextEncoder().encode(`${t}${TOKEN}`)];
  const dg = shaDigest(data);
  const [c1, c2] = cs64(data, dg);
  return `${hex([...le32bytes(c1), ...le32bytes(c2)])}-${hex(dg)}`;
}
// RecapYoon Edge TTS Worker (Cloudflare Workers)
// POST /tts  {"text":"...","voice":"my-MM-ThihaNeural","rate":"+0%","pitch":"+0Hz","volume":"+0%"}  -> audio/mpeg

const CHROME = "143.0.3650.75";
const MAJOR = CHROME.split(".")[0];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const uuid = () => crypto.randomUUID().replace(/-/g, "");
const rndHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
function jsDate() {
  const d = new Date();
  const D = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()];
  const Mo = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  const p = (x) => String(x).padStart(2, "0");
  return `${D} ${Mo} ${p(d.getUTCDate())} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} GMT+0000 (Coordinated Universal Time)`;
}
const okVal = (v, re, def) => (typeof v === "string" && re.test(v) ? v : def);

async function synth({ text, voice, rate, pitch, volume }) {
  voice = okVal(voice, /^[a-zA-Z]{2,3}-[A-Za-z]{2,4}-[A-Za-z]+Neural$/, "my-MM-ThihaNeural");
  rate = okVal(rate, /^[+-]\d{1,3}%$/, "+0%");
  pitch = okVal(pitch, /^[+-]\d{1,3}Hz$/, "+0Hz");
  volume = okVal(volume, /^[+-]\d{1,3}%$/, "+0%");
  const url = `https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TOKEN}` +
    `&ConnectionId=${uuid()}&Sec-MS-GEC=${secMsGec(Date.now() / 1000)}&Sec-MS-GEC-Version=2-${CHROME}`;
  const resp = await fetch(url, {
    headers: {
      Upgrade: "websocket",
      Pragma: "no-cache",
      "Cache-Control": "no-cache",
      Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
      "User-Agent": `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${MAJOR}.0.0.0 Safari/537.36 Edg/${MAJOR}.0.0.0`,
      "Accept-Language": "en-US,en;q=0.9",
      Cookie: `muid=${rndHex(16)};`,
    },
  });
  const ws = resp.webSocket;
  if (!ws) throw new Error("Edge websocket failed: " + resp.status);
  ws.accept();

  const chunks = []; const dbg = [];
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Edge timeout")), 25000);
    ws.addEventListener("message", (ev) => {
      if (typeof ev.data === "string") {
        const pm = ev.data.match(/Path:([\w.]+)/); dbg.push(pm ? pm[1] : ev.data.slice(0, 60));
        if (ev.data.includes("Path:turn.end")) { clearTimeout(timer); resolve(); }
      } else {
        const buf = new Uint8Array(ev.data);
        if (buf.length < 2) return;
        const hl = (buf[0] << 8) | buf[1];
        const head = new TextDecoder().decode(buf.subarray(2, 2 + hl));
        if (head.includes("Path:audio")) chunks.push(buf.subarray(2 + hl));
      }
    });
    ws.addEventListener("close", (e) => { dbg.push(`close ${e.code} ${e.reason || ""}`); clearTimeout(timer); resolve(); });
    ws.addEventListener("error", (e) => { clearTimeout(timer); reject(new Error("Edge ws error")); });
  });

  ws.send(`X-Timestamp:${jsDate()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
    `{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`);
  const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${voice}'><prosody pitch='${pitch}' rate='${rate}' volume='${volume}'>${esc(text)}</prosody></voice></speak>`;
  ws.send(`X-RequestId:${uuid()}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${jsDate()}Z\r\nPath:ssml\r\n\r\n${ssml}`);
  await done;
  try { ws.close(); } catch (e) {}
  const total = chunks.reduce((a, c) => a + c.length, 0);
  if (!total) throw new Error("No audio from Edge [" + dbg.join(", ") + "] http " + resp.status);
  const out = new Uint8Array(total); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// Edge မရရင် Google Translate အသံ (မြန်မာ) နဲ့ အစားထိုး – ခံစားချက်မပါ၊ အသံတစ်မျိုးတည်း
async function gtts(text) {
  const parts = []; let cur = "";
  for (const w of String(text).split(/(\s+)/)) { if ((cur + w).length > 180 && cur.trim()) { parts.push(cur.trim()); cur = w; } else cur += w; }
  if (cur.trim()) parts.push(cur.trim());
  const bufs = [];
  for (const p of parts) {
    const r = await fetch("https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=my&q=" + encodeURIComponent(p), { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!r.ok) throw new Error("google tts " + r.status);
    bufs.push(new Uint8Array(await r.arrayBuffer()));
  }
  const out = new Uint8Array(bufs.reduce((a, b) => a + b.length, 0)); let o = 0;
  for (const b of bufs) { out.set(b, o); o += b.length; }
  return out;
}

export default {
  async fetch(req) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const u = new URL(req.url);
    if (u.pathname === "/" ) return new Response("RecapYoon Worker OK", { headers: CORS });
    if (u.pathname.startsWith("/gemini/")) {
      // Gemini proxy: browser -> this worker -> Google (avoids "User location is not supported")
      const target = "https://generativelanguage.googleapis.com" + u.pathname.slice(7) + u.search;
      try {
        const r = await fetch(target, {
          method: req.method,
          headers: { "Content-Type": req.headers.get("Content-Type") || "application/json" },
          body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body,
        });
        const h = new Headers(r.headers);
        Object.entries(CORS).forEach(([k, v]) => h.set(k, v));
        return new Response(r.body, { status: r.status, headers: h });
      } catch (e) {
        return new Response(String(e.message || e), { status: 502, headers: CORS });
      }
    }
    if (u.pathname === "/tts" && req.method === "POST") {
      try {
        const body = await req.json();
        if (!body.text || String(body.text).length > 3000) return new Response("bad text", { status: 400, headers: CORS });
        let mp3, eng = "edge", why = "";
        try { mp3 = await synth(body); } catch (e) { why = String(e.message || e); }
        if (!mp3 && body.fallback !== false) { mp3 = await gtts(body.text); eng = "google"; }
        if (!mp3) throw new Error(why);
        return new Response(mp3, { headers: { ...CORS, "Content-Type": "audio/mpeg", "X-Engine": eng, "X-Edge-Error": encodeURIComponent(why.slice(0, 200)), "Access-Control-Expose-Headers": "X-Engine, X-Edge-Error" } });
      } catch (e) {
        return new Response(String(e.message || e), { status: 502, headers: CORS });
      }
    }
    return new Response("not found", { status: 404, headers: CORS });
  },
};
