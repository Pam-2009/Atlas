import json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg=b.new_page()
    def h(route):
        r=route.fetch();body=r.text()
        body=body.replace("const HOTELS_ON=false;","const HOTELS_ON=false;window.__A=()=>({COUNTRIES,GUIDES,cname,ADVISORY:[...ADVISORY],CONT_OF});",1)
        route.fulfill(response=r,body=body)
    pg.route('http://127.0.0.1:8765/',h)
    pg.goto('http://127.0.0.1:8765/');pg.wait_for_timeout(1000)
    d=pg.evaluate("""()=>{const A=window.__A();const out=[];for(const code in A.COUNTRIES){for(const city of A.COUNTRIES[code]){const g=A.GUIDES[city];if(!g)continue;out.push({code,country:A.cname(code),city,g})}}return {cities:out,adv:A.ADVISORY,cont:A.CONT_OF}}""")
    json.dump(d,open('tools/cities.json','w'),ensure_ascii=False)
    print(len(d['cities']),json.dumps(d['cities'][0],ensure_ascii=False)[:900])
    b.close()
