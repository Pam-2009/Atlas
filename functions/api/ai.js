// Cloudflare Pages Function: POST /api/ai
// Keeps your Anthropic API key on the server so visitors can never see it.
// Set ANTHROPIC_API_KEY in Cloudflare: Pages project > Settings > Variables and Secrets.

const MODEL = "claude-haiku-5-5"; // fast and low cost; change to "claude-sonnet-5-5" for better answers
const SYSTEM =
  "You are the travel assistant of Atlas, a trip planning website. " +
  "Only help with travel: destinations, places, itineraries, transport, food, stays, weather, costs and packing. " +
  "Politely decline anything unrelated. When the request asks for JSON, return only valid JSON.";

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: "API key not set" }, 503);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Bad request" }, 400); }

  // Basic limits so the endpoint can't be used as a free general-purpose AI.
  const msgs = Array.isArray(body.messages) ? body.messages.slice(-10) : [];
  const clean = msgs
    .filter(m => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map(m => ({ role: m.role, content: m.content.slice(0, 6000) }));
  while (clean.length && clean[0].role !== "user") clean.shift();
  if (!clean.length || clean[clean.length - 1].role !== "user") return json({ error: "Bad request" }, 400);

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({ model: env.AI_MODEL || MODEL, max_tokens: 2000, system: SYSTEM, messages: clean }),
  });

  if (r.status === 429) return json({ error: "Busy" }, 429);
  if (!r.ok) return json({ error: "AI error", status: r.status }, 502);

  const data = await r.json();
  const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  return json({ text });
}
