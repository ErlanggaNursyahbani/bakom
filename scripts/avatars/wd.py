import json, time, urllib.request, urllib.parse
UA = "BakomCOMINT/0.1 (internal dashboard; contact admin@bakom.test)"
_last = [0.0]
def get(url, params=None, raw=False):
    if params:
        url = url + "?" + urllib.parse.urlencode(params)
    if not url.startswith("https://"):  # thumburl comes from the Commons API response: never file:// or http://
        raise ValueError(f"bukan URL https: {url[:80]}")
    wait = 1.05 - (time.time() - _last[0])
    if wait > 0: time.sleep(wait)
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:  # nosemgrep: python.lang.security.audit.dynamic-urllib-use-detected.dynamic-urllib-use-detected -- https-only, checked above
                data = r.read()
            _last[0] = time.time()
            return data if raw else json.loads(data)
        except Exception as e:
            _last[0] = time.time()
            if attempt == 3: raise
            time.sleep(3 * (attempt + 1))
WD = "https://www.wikidata.org/w/api.php"
CM = "https://commons.wikimedia.org/w/api.php"
def search(q, lang):
    return get(WD, {"action":"wbsearchentities","search":q,"language":lang,"uselang":lang,"format":"json","limit":7,"type":"item"}).get("search", [])
def entities(ids, props="claims|descriptions|labels"):
    out = {}
    ids = list(ids)
    for i in range(0, len(ids), 50):
        d = get(WD, {"action":"wbgetentities","ids":"|".join(ids[i:i+50]),"props":props,"languages":"en|id|ms","format":"json"})
        out.update(d.get("entities", {}))
    return out
def claim_vals(ent, p):
    vals = []
    for c in ent.get("claims", {}).get(p, []):
        dv = c.get("mainsnak", {}).get("datavalue", {})
        v = dv.get("value")
        if isinstance(v, dict) and "id" in v: v = v["id"]
        if v is not None: vals.append(v)
    return vals
def lbl(ent, field="labels"):
    d = ent.get(field, {})
    for l in ("en","id","ms"):
        if l in d: return d[l]["value"]
    return ""
