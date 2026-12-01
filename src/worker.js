// Cloudflare Worker for Atlas.
// Serves the website from /public and answers AI requests at POST /api/ai.
// Your API key lives in Cloudflare (Settings > Variables and Secrets > ANTHROPIC_API_KEY), never in the page.

const MODEL = "claude-haiku-5-5"; // fast and low cost; set a variable AI_MODEL = "claude-sonnet-5-5" for better answers
const SYSTEM =
  "You are the travel assistant of Atlas, a trip planning website. " +
  "Only help with travel: destinations, places, itineraries, transport, food, stays, weather, costs and packing. " +
  "Politely decline anything unrelated. When the request asks for JSON, return only valid JSON.";

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

async function handleAI(request, env) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: "API key not set" }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Bad request" }, 400); }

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

// Exchange rates (USD base) from ExchangeRate-API's free feed, cached for 6 hours at Cloudflare's edge.
async function handleRates() {
  try {
    const r = await fetch("https://open.er-api.com/v6/latest/USD", { cf: { cacheTtl: 21600, cacheEverything: true } });
    if (!r.ok) return json({ error: "Rates unavailable" }, 502);
    const d = await r.json();
    if (d.result !== "success" || !d.rates) return json({ error: "Rates unavailable" }, 502);
    return new Response(JSON.stringify({ rates: d.rates, updated: d.time_last_update_utc || "" }), {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
    });
  } catch {
    return json({ error: "Rates unavailable" }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/ai") {
      if (request.method !== "POST") return json({ error: "Use POST" }, 405);
      return handleAI(request, env);
    }
    if (url.pathname === "/api/rates") return handleRates();
    return env.ASSETS.fetch(request);
  },
};
