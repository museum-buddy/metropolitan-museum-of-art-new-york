#!/usr/bin/env python3
"""Validate this content module without third-party dependencies."""
from pathlib import Path
import json, hashlib
from html.parser import HTMLParser

ROOT = Path(__file__).resolve().parents[1]
def read(rel):
    return json.loads((ROOT / rel).read_text(encoding="utf-8"))
def resolve(rel):
    p=(ROOT/rel).resolve()
    assert p.is_relative_to(ROOT),rel
    return p
m=read("manifest.json")
d=read(m["dataFile"])
a=read(m["attributionFile"])
assert d["guideId"]==m["guideId"]==a["guideId"]
assert d["recommendedSchedule"] in ("schedule", "compactSchedule")
stops=d["stops"]
orders={s["order"]:s for s in stops}
ids={s["stableId"]:s for s in stops}
assert len(orders)==len(ids)==len(stops)
assert list(orders)==list(range(1,len(stops)+1))
assert len({s["id"] for s in stops})==len(stops)
part_ids={p["id"] for p in d["parts"]}
for s in stops:
    assert s["part"] in part_ids and s["objects"] and s["galleries"]
    assert all(x in s for x in ["story","mission","missionAnswer","historicalBackground","evidenceNote"])
for key in ("schedule","compactSchedule"):
    visited=[]
    for b in d[key]:
        assert [orders[i]["stableId"] for i in b["stopOrders"]]==b["stopIds"]
        assert all(i in ids for i in b["stopIds"])
        if "visitMinutes" in b:
            assert len(b["visitMinutes"])==len(b["stopIds"])
        assert b.get("walkAndBufferMinutes",0)>=0
        visited.extend(b["stopIds"])
    assert len(set(visited))==len(visited)
    if key=="schedule": assert set(visited)==set(ids)
assetmap={v["assetId"]:v for v in a["assets"]}
allobjects=[o for s in stops for o in s["objects"]]
refs=[o for s in stops for o in s.get("referenceObjects",[])]
assert all(o.get("isMetOnView") is False for o in refs)
assert len(assetmap)==len(allobjects)+len(refs)
for o in allobjects+refs:
    e=assetmap[o["assetId"]]
    assert e["localPath"]==o["imageLocalPath"] and e["officialPage"]==o["pageUrl"]
    if e["localPath"]:
        p=resolve(e["localPath"])
        assert p.is_file()
        content=p.read_bytes()
        assert len(content)==e["bytes"] and hashlib.sha256(content).hexdigest()==e["sha256"]
    else:
        assert e["status"] in ("official-link-only","remote-fallback")
stats=m["stats"]
assert stats["stopCount"]==len(stops) and stats["artworkCount"]==len(allobjects) and stats["externalReferenceCount"]==len(refs)
assert stats["localImageCount"]==sum(bool(v["localPath"]) for v in a["assets"])
for path in [m["schemaFile"],m["previewFile"],m["coverImageLocalPath"]]:
    assert resolve(path).is_file()
class Preview(HTMLParser):
    def __init__(self):
        super().__init__(); self.inside=False; self.payload="";self.images=[];self.stop_count=0
    def handle_starttag(self,t,attrs):
        a=dict(attrs)
        if t=="script" and a.get("id")=="tour-data": self.inside=True
        if t=="img":self.images.append(a["src"])
        if t=="article":self.stop_count+=1
    def handle_endtag(self,t):
        if t=="script": self.inside=False
    def handle_data(self,text):
        if self.inside:self.payload+=text
preview=Preview()
preview_file=resolve(m["previewFile"])
preview.feed(preview_file.read_text(encoding="utf-8"))
assert json.loads(preview.payload)==d and preview.stop_count==len(stops)
for src in preview.images:
    if not src.startswith(("https://","http://")):
        assert (preview_file.parent/src).resolve().is_relative_to(ROOT)
        assert (preview_file.parent/src).is_file()
assert len(preview.images)==stats["localImageCount"]
print(f"PASS: {m['guideId']} | {len(stops)} stops, {len(allobjects)} artworks, {len(refs)} external references, {stats['localImageCount']} local images")
