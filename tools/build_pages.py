#!/usr/bin/env python3
"""Builds the static guide pages for Atlas from tools/cities.json.

Run tools/dump_data.py first (it reads the guides from the live app), then:
    python3 tools/build_pages.py
Writes public/city/<slug>/index.html, public/country/<slug>/index.html,
public/destinations/index.html and public/sitemap.xml.
"""
import json, os, re, shutil, unicodedata, html, datetime

SITE = "https://atlas.atlastrip.workers.dev"
ROOT = os.path.join(os.path.dirname(__file__), "..", "public")
CONT_NAMES = {"cAsia": "Asia", "cEurope": "Europe", "cAfrica": "Africa", "cAmericas": "Americas",
              "cOceania": "Oceania", "cOther": "Other"}
CONT_ORDER = ["cAsia", "cEurope", "cAmericas", "cOceania", "cAfrica", "cOther"]
TODAY = datetime.date.today().isoformat()

e = lambda s: html.escape(str(s or ""), quote=True)


def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or "x"


def city_slug(c):
    a, b = slug(c["city"]), slug(c["country"])
    return a if a.endswith(b) else a + "-" + b


HEAD = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Atlas Trip Planner">
<meta property="og:title" content="{ogtitle}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/guide.css">
<script type="application/ld+json">{ld}</script>
</head>
<body>
<header class="bar"><div class="in"><a class="logo" href="/">Atlas</a><nav><a href="/">Explore</a><a href="/#trip">My trip</a><a href="/destinations/">All destinations</a></nav></div></header>
<main class="wrap">
"""

FOOT = """</main>
<footer class="foot"><div class="wrap">
<p><a href="/">Atlas Trip Planner</a> · <a href="/destinations/">All destinations</a> · <a href="/#about">About &amp; privacy</a></p>
<p class="mute">Guides are a starting point. Check opening hours, prices and entry rules before you go. Photos from Wikipedia and Wikimedia Commons; tap a photo for its source and licence.</p>
</div></footer>
<script src="/guide.js" defer></script>
<!-- Cloudflare Web Analytics --><script defer src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "460e62ff7cdb40b4b8b10f1dcefb9dc2"}'></script><!-- End Cloudflare Web Analytics -->
</body>
</html>
"""


def page(path, title, ogtitle, desc, ld, body):
    url = SITE + path
    out = HEAD.format(title=e(title), ogtitle=e(ogtitle), desc=e(desc), url=e(url),
                      ld=json.dumps(ld, ensure_ascii=False).replace("</", "<\\/")) + body + FOOT
    d = os.path.join(ROOT, path.strip("/"))
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "index.html"), "w", encoding="utf-8") as f:
        f.write(out)
    return url


def crumbs(items):
    vis = '<nav class="crumbs" aria-label="Breadcrumb">' + " › ".join(
        (f'<a href="{e(u)}">{e(n)}</a>' if u else f'<span aria-current="page">{e(n)}</span>') for n, u in items) + "</nav>"
    ld = {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, **({"item": SITE + u} if u else {})} for i, (n, u) in enumerate(items)]}
    return vis, ld


def plan_link(c, plan=False):
    from urllib.parse import urlencode
    q = {"cc": c["code"], "city": c["city"]}
    if plan:
        q["plan"] = "1"
    return "/?" + urlencode(q)


def main():
    data = json.load(open(os.path.join(os.path.dirname(__file__), "cities.json"), encoding="utf-8"))
    cities, cont = data["cities"], data["cont"]
    for sub in ("city", "country", "destinations"):
        shutil.rmtree(os.path.join(ROOT, sub), ignore_errors=True)

    by_country = {}
    for c in cities:
        c["slug"] = city_slug(c)
        by_country.setdefault(c["code"], []).append(c)
    slugs = [c["slug"] for c in cities]
    assert len(slugs) == len(set(slugs)), "duplicate city slug"
    cslug = {code: slug(cs[0]["country"]) for code, cs in by_country.items()}
    assert len(set(cslug.values())) == len(cslug), "duplicate country slug"

    urls = [SITE + "/", SITE + "/destinations/"]

    # city pages
    for c in cities:
        g, n = c["g"], len(c["g"]["places"])
        city, country = c["city"], c["country"]
        cityname = city if country.lower() not in city.lower() else city.split(",")[0]
        path = f"/city/{c['slug']}/"
        cp = f"/country/{cslug[c['code']]}/"
        cvis, cld = crumbs([("Atlas", "/"), (country, cp), (cityname, None)])
        others = [o for o in by_country[c["code"]] if o is not c]
        places = "".join(
            f'<li class="pl"><div class="ph" data-photo="{e(p["name"] + " " + cityname)}" data-alt="{e(p["name"])}"></div>'
            f'<div class="tx"><p class="meta"><span>{e(p["kind"])}</span><span>{e(p["time"])}</span></p>'
            f'<h3>{i + 1}. {e(p["name"])}</h3><p>{e(p["why"])}</p></div></li>'
            for i, p in enumerate(g["places"]))
        todo = "".join(f"<li>{e(x)}</li>" for x in g.get("todo", []))
        other = ("<section><h2>More in " + e(country) + "</h2><ul class=\"chips\">" + "".join(
            f'<li><a href="/city/{e(o["slug"])}/">{e(o["city"])}</a></li>' for o in others) + "</ul></section>") if others else ""
        body = (cvis +
                f'<div class="cover" data-photo="{e(cityname + " " + country)}" data-size="1600" data-alt="{e(cityname)}"><div class="shade"></div>'
                f'<div class="cap"><p>{e(country)}</p><h1>{e(cityname)} travel guide</h1></div></div>'
                f'<p class="lede">{e(g["summary"])}</p>'
                f'<div class="facts"><div><span>Best time to visit</span>{e(g["bestTime"])}</div><div><span>Getting around</span>{e(g["gettingAround"])}</div></div>'
                f'<div class="cta"><a class="go" href="{e(plan_link(c, True))}">Plan a trip to {e(cityname)}</a><a class="ghost" href="{e(plan_link(c))}">Open in Atlas</a></div>'
                f'<section><h2>{n} places to visit in {e(cityname)}</h2><ol class="places">{places}</ol></section>'
                + (f'<section><h2>Things to do in {e(cityname)}</h2><ul class="todo">{todo}</ul></section>' if todo else "") +
                f'<section class="band"><h2>Plan your days</h2><p>Pick the places you like, set your dates and Atlas lays them out day by day on a map, with times and a budget. Free, no sign-up.</p>'
                f'<a class="go" href="{e(plan_link(c, True))}">Start planning {e(cityname)}</a></section>'
                + other)
        desc = f"{cityname}, {country}: {g['summary']} The top {n} places to visit, the best time to go, getting around, and a free day-by-day trip planner."
        ld = {"@context": "https://schema.org", "@graph": [
            {"@type": "TouristDestination", "name": cityname, "description": g["summary"], "url": SITE + path,
             "containedInPlace": {"@type": "Country", "name": country},
             "includesAttraction": [{"@type": "TouristAttraction", "name": p["name"], "description": p["why"]} for p in g["places"]]},
            cld]}
        urls.append(page(path, f"{cityname} travel guide: {n} best places to visit & trip planner | Atlas",
                         f"{cityname} travel guide", desc[:300], ld, body))

    # country pages
    for code, cs in by_country.items():
        country = cs[0]["country"]
        path = f"/country/{cslug[code]}/"
        cvis, cld = crumbs([("Atlas", "/"), ("All destinations", "/destinations/"), (country, None)])
        cards = "".join(
            f'<li><a class="cc" href="/city/{e(c["slug"])}/"><div class="ph" data-photo="{e(c["city"] + " " + country)}" data-alt="{e(c["city"])}"></div>'
            f'<h3>{e(c["city"])}</h3><p>{e(c["g"]["summary"])}</p><p class="mute">{len(c["g"]["places"])} places</p></a></li>' for c in cs)
        names = ", ".join(c["city"] for c in cs[:4])
        body = (cvis + f'<h1 class="pt">{e(country)} travel guide</h1>'
                f'<p class="lede">Where to go in {e(country)}: {len(cs)} {"city" if len(cs) == 1 else "cities and places"} with the top sights, the best time to visit and how to get around. Pick one to start planning.</p>'
                f'<ul class="cards">{cards}</ul>'
                f'<div class="cta"><a class="go" href="/?cc={e(code)}">Open {e(country)} on the map</a></div>')
        ld = {"@context": "https://schema.org", "@graph": [
            {"@type": "Country", "name": country, "url": SITE + path}, cld]}
        urls.append(page(path, f"{country} travel guide: best places to visit ({names}) | Atlas",
                         f"{country} travel guide", f"Plan a trip to {country}: guides to {names} and more, with top sights, best time to visit and a free day-by-day planner.", ld, body))

    # destinations index
    groups = {}
    for code, cs in by_country.items():
        groups.setdefault(cont.get(code, "cOther"), []).append((cs[0]["country"], code, cs))
    sec = ""
    for k in CONT_ORDER:
        if k not in groups:
            continue
        items = sorted(groups[k])
        sec += f'<section><h2>{CONT_NAMES[k]}</h2><div class="dl">' + "".join(
            f'<div><h3><a href="/country/{e(cslug[code])}/">{e(name)}</a></h3><p>' + " · ".join(
                f'<a href="/city/{e(c["slug"])}/">{e(c["city"])}</a>' for c in cs) + "</p></div>" for name, code, cs in items) + "</div></section>"
    cvis, cld = crumbs([("Atlas", "/"), ("All destinations", None)])
    body = (cvis + f'<h1 class="pt">All destinations</h1><p class="lede">Free travel guides to {len(cities)} cities in {len(by_country)} countries. '
            'Each has the top places to visit, the best time to go and a day-by-day trip planner.</p>' + sec)
    page("/destinations/", f"Travel guides to {len(cities)} cities in {len(by_country)} countries | Atlas",
         "All destinations", f"Free travel guides to {len(cities)} cities in {len(by_country)} countries, with top places, best time to visit and a day-by-day planner.",
         {"@context": "https://schema.org", "@graph": [cld]}, body)

    with open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
        for u in urls:
            f.write(f"  <url><loc>{e(u)}</loc><lastmod>{TODAY}</lastmod></url>\n")
        f.write("</urlset>\n")
    print(len(cities), "city pages,", len(by_country), "country pages,", len(urls), "sitemap URLs")


if __name__ == "__main__":
    main()
