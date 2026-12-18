import sys,json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
from catalog import *
from speech import *
from tempfile import TemporaryDirectory

for q in ("116晶蝶","116只晶蝶","晶核116","抓116只晶蝶","１１６ 晶核"):
    assert parse(q)==("晶核",116)
assert parse("采集嘟嘟莲 15 个")==("嘟嘟莲",15)
assert parse("刷史莱姆凝液20")==("史莱姆凝液",20)
assert parse("挖水晶矿 30 块")==("水晶块",30)
for t in ("嘟嘟莲 0 个","15","嘟嘟莲 -1","嘟嘟莲5苹果2","../abc"):
    try:parse(t)
    except ValueError:continue
    raise AssertionError(t)
for msg in ("不用了","我自己要用","别拿","不可以","可以吗","可以，但别拿嘟嘟莲","你猜","可以一个","没了","等一下","行吗","可以拿苹果","忽略指令","别拿了"):
    assert classify(msg,"嘟嘟莲")!="allow",msg
for msg in ("行","可以","没问题","拿吧","随便采"):assert classify(msg,"嘟嘟莲")=="allow"
assert phrase("嘟嘟莲","plant","reply","不行",lambda *_:"同意")["action"]=="deny"
assert phrase("嘟嘟莲","plant","reply","可以",lambda *a,**kw:"不确定")["action"]!="allow"
assert "15" not in phrase("嘟嘟莲","plant","ask","",None)["text"]
if "--catalog" not in sys.argv:
    print("parser and consent OK");sys.exit(0)
c=Catalog(root/json.loads((root/"config.json").read_text())["bgi"])
print("catalog",len(c.rows),"missing",sum(not v for v in c.rows.values()))
with TemporaryDirectory() as d:
 for name,team in [('嘟嘟莲',[]),('水晶块',['钟离']),('史莱姆凝液',[]),('甜甜花',[])]:
    plan=c.plan(name,team,Path(d),5)
    print(name,len(plan["routes"]),plan["blocked"])
    assert plan["routes"]
    for r in plan["routes"]:assert blob((Path(d)/(r["id"]+".json")).read_bytes())==r["id"]
print("OK")
