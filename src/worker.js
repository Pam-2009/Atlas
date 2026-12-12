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


// Google reviews for a place (Places API, New). Turns on when the secret GOOGLE_PLACES_KEY is set.
// Only the place ID is cached (Google allows that); reviews are fetched fresh and never stored.
const REVIEW_LANGS = new Set(["en", "th"]);
async function handleReviews(request, env, url) {
  if (!env.GOOGLE_PLACES_KEY) return json({ error: "Reviews not set up" }, 503);
  const ref = request.headers.get("referer") || "";
  if (!ref.startsWith(url.origin + "/")) return json({ error: "Forbidden" }, 403);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 200);
  const lang = REVIEW_LANGS.has(url.searchParams.get("lang")) ? url.searchParams.get("lang") : "en";
  if (q.length < 3) return json({ error: "Bad request" }, 400);
  const key = env.GOOGLE_PLACES_KEY;
  try {
    // 1. Find the place ID (IDs-only search), cached for 30 days.
    const cache = caches.default;
    const idKey = new Request(url.origin + "/__placeid?q=" + encodeURIComponent(q.toLowerCase()));
    let id = null;
    const hit = await cache.match(idKey);
    if (hit) id = (await hit.json()).id;
    else {
      const s = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        headers: { "content-type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.id" },
        body: JSON.stringify({ textQuery: q, pageSize: 1 }),
      });
      if (!s.ok) return json({ error: "Search failed" }, 502);
      id = (((await s.json()).places || [])[0] || {}).id || null;
      await cache.put(idKey, new Response(JSON.stringify({ id }), { headers: { "cache-control": "public, max-age=2592000" } }));
    }
    if (!id) return json({ reviews: [] });
    // 2. Fetch rating and reviews (not cached).
    const d = await fetch("https://places.googleapis.com/v1/places/" + encodeURIComponent(id) + "?languageCode=" + lang, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "id,displayName,rating,userRatingCount,reviews,googleMapsUri" },
    });
    if (d.status === 429) return json({ error: "Busy" }, 429);
    if (!d.ok) return json({ error: "Details failed" }, 502);
    const p = await d.json();
    return new Response(JSON.stringify({
      name: p.displayName && p.displayName.text, rating: p.rating || null, count: p.userRatingCount || 0, mapsUrl: p.googleMapsUri || null,
      reviews: (p.reviews || []).slice(0, 5).map(r => ({
        rating: r.rating || null, when: r.relativePublishTimeDescription || "",
        text: (r.text && r.text.text) || (r.originalText && r.originalText.text) || "",
        author: (r.authorAttribution && r.authorAttribution.displayName) || "Google user",
        authorUrl: (r.authorAttribution && r.authorAttribution.uri) || null,
        photo: (r.authorAttribution && r.authorAttribution.photoUri) || null,
      })),
    }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return json({ error: "Reviews unavailable" }, 502);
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
    if (url.pathname === "/api/reviews") return handleReviews(request, env, url);
    return env.ASSETS.fetch(request);
  },
};
