// RecapYoon – Anam relay on Vercel (Edge Function). Adds Idempotency-Key that browsers can't send.
export const config = { runtime: "edge" };
export default async function handler(req) {
  const u = new URL(req.url), p = u.searchParams.get("p") || "";
  if (!p.startsWith("/v1/avatar-videos")) return new Response("RecapYoon Anam relay OK");
  const h = new Headers({ "Content-Type": "application/json" });
  const a = req.headers.get("Authorization"); if (a) h.set("Authorization", a);
  if (req.method === "POST") h.set("Idempotency-Key", req.headers.get("X-Idem") || crypto.randomUUID());
  const r = await fetch("https://api.anam.ai" + p, { method: req.method, headers: h, body: req.method === "POST" ? await req.text() : undefined });
  return new Response(r.body, { status: r.status, headers: { "Content-Type": r.headers.get("Content-Type") || "application/json" } });
}
