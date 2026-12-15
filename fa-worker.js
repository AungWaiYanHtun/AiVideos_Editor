// RecapYoon v70: သီချင်းစာ ↔ အသံ အလိုလိုညှိ (Cis-Labs omniasr-ctc-300m forced aligner, Apache-2.0, browser ထဲမှာပဲ run)
import { ForcedAligner, tokenize } from "./fa-aligner.js";
let al = null;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      if (!al) al = await ForcedAligner.load(undefined, { dtype: "q8", device: "wasm", progress_callback: (p) => self.postMessage({ type: "dl", p }) });
      self.postMessage({ type: "loaded" });
    } else if (data.type === "align") {
      const lines = data.lines.map((l) => String(l || "").replace(/\s+/g, " ").trim());
      const counts = lines.map((l) => (l ? tokenize(l, al.vocab, { blank: al.blank, sep: al.sep }).units.length : 0));
      const text = lines.filter(Boolean).join(" ");
      const res = await al.align(data.wav, text, { onProgress: (p) => self.postMessage({ type: "win", p }) });
      const u = res.units; let k = 0;
      const out = counts.map((c) => { if (!c) return null; const a = u[Math.min(k, u.length - 1)], b = u[Math.min(k + c - 1, u.length - 1)]; k += c; return a && b ? [a.start, b.end] : null; });
      self.postMessage({ type: "res", out, nu: u.length, nc: counts.reduce((x, y) => x + y, 0) });
    }
  } catch (e) { self.postMessage({ type: "err", m: String(e?.message || e) }); }
};
