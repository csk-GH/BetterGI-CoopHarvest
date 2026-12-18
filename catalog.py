"""Index the pinned BetterGI repository. Only validated path data can reach JS."""
import re,json,hashlib,subprocess as sp,unicodedata as ud
from pathlib import Path
from collections import Counter
ALIASES={"嘟嘟连":"嘟嘟莲","水晶矿":"水晶块","白铁矿":"白铁块","铁矿":"铁块","甜甜花朵":"甜甜花","晶核":"晶蝶"}
DROP={v:k for k,vs in {
"史莱姆":"史莱姆凝液 史莱姆清 史莱姆原浆","盗宝团":"寻宝鸦印 藏银鸦印 攫金鸦印",
"骗骗花":"骗骗花蜜 微光花蜜 原素花蜜","丘丘人射手":"牢固的箭簇 锐利的箭簇 历战的箭簇",
"丘丘萨满":"导能绘卷 封魔绘卷 禁咒绘卷","深渊法师":"地脉的旧枝 地脉的枯叶 地脉的新芽",
"野伏众":"破旧的刀镡 影打刀镡 名刀镡","飘浮灵":"浮游干核 浮游幽核 浮游晶化核",
"原海异种":"异海凝珠 异海之块 异色结晶石","发条机关":"啮合齿轮 机关正齿轮 奇械机芯齿轮",
"镀金旅团":"褪色红绸 镶边红绸 织金红绸","遗迹守卫":"混沌装置 混沌回路 混沌炉心",
"丘丘王":"沉重号角 黑铜号角 黑晶号角","兽境之狼":"隐兽指爪 隐兽利爪 隐兽鬼爪",
"愚人众先遣队":"新兵的徽记 士官的徽记 尉官的徽记","隙境原体":"隙间之核 外世突触 异界生命核"
}.items() for v in vs.split()}
MINERS=set('钟离 雷泽 诺艾尔 迪卢克 北斗 重云 荒泷一斗 优菈 卡维 辛焱 早柚 多莉 娜维娅 菲米尼 嘉明 迪希雅 玛薇卡 基尼奇'.split())
def parse(q):
    s=re.sub(r'\s+','',ud.normalize('NFKC',q))
    first=re.fullmatch(r'(?:请|帮我|我要)?(?:采集|刷取|采摘|收集|挖矿|刷|打|挖|拿|采|抓)?([1-9]\d{0,4})(?:个|只|朵|株|份|块|枚|颗)?([\u3400-\u9fff·「」]{1,24})',s)
    if first:s=first[2]+first[1]
    m=re.fullmatch(r'(?:请|帮我|我要)?(?:采集|刷取|采摘|收集|挖矿|刷|打|挖|拿|采)?([\u3400-\u9fff·「」]{1,24})(?:到|至)?([1-9]\d{0,4})(?:个|朵|株|份|块|枚|颗|只)?',s)
    if not m:raise ValueError("请输入一种材料和目标总数，例如 采集嘟嘟莲 15 个")
    name=m[1].rstrip("到至").strip("「」")
    return ("晶核" if name=="晶蝶" else ALIASES.get(name,name) if name!="晶核" else name),int(m[2])
def blob(raw):return hashlib.sha1(b"blob %d\0"%len(raw)+raw).hexdigest()
def validate(raw,rel,team):
    if len(raw)>1500000:raise ValueError("路线文件过大")
    obj=json.loads(raw.decode("utf-8-sig"))
    pts=obj["positions"];info=obj["info"]
    if not pts or len(pts)>220 or pts[0].get("type")!="teleport":raise ValueError("缺少独立传送起点或路线过长")
    text=rel+" "+str(info.get("description",""))
    if re.search(r"树脂|秘境|副本|禁止联机|不可联机|不支持联机|仅限单人|仅单人|单人限定|领取奖励|消耗原石|需要任务|世界任务|一次性|解谜|钓鱼",text):raise ValueError("单人、任务或消耗限制")
    acts={p.get("action") or "" for p in pts}
    if acts-{"","mining","nahida_collect","linnea_mining","fight","pick_around","pick_up_collect","force_tp","stop_flying","up_down_grab_leaf"}:raise ValueError("含特殊动作或内嵌脚本")
    if any(p.get("type") not in ("teleport","path","target","orientation") or not all(isinstance(p.get(k),(int,float)) and abs(p[k])<100000 for k in ("x","y")) for p in pts):raise ValueError("路径坐标或点类型异常")
    if any(p.get("action_params") and p.get("action") not in ("force_tp","fight","mining","pick_around","nahida_collect","linnea_mining") for p in pts):raise ValueError("附加操作未验证")
    if any(re.search(r'[{}();]|script|http|\.exe',str(p.get("action_params","")),re.I) for p in pts):raise ValueError("非常规动作参数")
    needs=[]
    if "nahida_collect" in acts or re.search(r'(?<!无)(?<!没)草神(?!.*无草神)|纳西妲长[ＥEe]',rel):needs.append("纳西妲")
    if "linnea_mining" in acts or re.search("莉奈[亚娅]",rel):needs.append("莉奈娅")
    if "钟离" in rel and "无钟离" not in rel:needs.append("钟离")
    if "mining" in acts and not MINERS.intersection(team):raise ValueError("需要大剑角色或钟离")
    for who in needs:
        if who not in team:raise ValueError("缺少角色 "+who)
    if rel.startswith("敌人与魔物/") and "fight" not in acts:raise ValueError("未找到战斗点")
    if rel.startswith("矿物/") and not acts.intersection({"mining","linnea_mining"}):raise ValueError("未找到采矿点")
    return len(pts)
class Catalog:
    def git(self,*args,timeout=12):
        import sys
        if getattr(sys,"frozen",False):
            from dulwich.repo import Repo
            from dulwich.object_store import iter_tree_contents
            with Repo(str(self.repo)) as db:
                if args[0]=="rev-parse":return db.head()
                if args[0]=="cat-file":return db[args[-1].encode()].data
                commit,path=args[-1].split(":",1)
                tree=db[db[commit.encode()].tree]
                _,obj=tree.lookup_path(db.__getitem__,path.encode())
                if args[0]=="show":return db[obj].data
                if args[0]=="ls-tree":
                    return b"".join(b"100644 blob "+e.sha+b"\t"+e.path+b"\0"
                                    for e in iter_tree_contents(db.object_store,obj) if e.mode==0o100644)
                raise ValueError("不支持的仓库操作")
        return sp.check_output(["git","-C",str(self.repo),*args],stderr=sp.DEVNULL,timeout=timeout,creationflags=sp.CREATE_NO_WINDOW)
    def __init__(self,root):
        self.root=Path(root);self.repo=self.root/"Repos/bettergi-scripts-list"
        data=json.loads((self.repo/"repo.json").read_text(encoding="utf-8-sig"))
        self.version=data["time"]
        self.commit=self.git("rev-parse","HEAD").decode().strip()
        if self.git("show",self.commit+":repo.json").replace(b"\r\n",b"\n").strip()!= (self.repo/"repo.json").read_bytes().replace(b"\r\n",b"\n").strip():raise ValueError("仓库正在更新，请稍后重试")
        paths={}
        for row in self.git("ls-tree","-rz",self.commit+":repo/pathing").decode().split("\0"):
            if row.startswith("100644 blob "):
                meta,rel=row.split("\t",1);paths[rel]=meta.split()[-1]
        self.rows={}
        def walk(nodes,prefix=""):
            for n in nodes:
                name=n["name"]
                if name in (".","..") or re.search(r'[\\/:]',name):continue
                rel=prefix+name
                if n["type"]=="directory":walk(n.get("children",[]),rel+"/")
                elif rel.endswith(".json"):self.rows[rel]=paths.get(rel)
        walk(next(n for n in data["indexes"] if n["name"]=="pathing")["children"])
    def search(self,q):
        return [r for r in self.rows if q in r]
    def routes(self,item):
        target=DROP.get(item,"晶蝶" if item=="晶核" else item)
        for r in self.rows:
            seg=r.split("/")
            if seg[0]=="地方特产" and len(seg)>3 and seg[2]==target:yield r
            if seg[0] in ("矿物","食材与炼金") and seg[1].strip("「」")==target and "一条龙" not in target:yield r
            if item in DROP and seg[:2]==["敌人与魔物",target]:yield r
    def load(self,rel,cache):
        sha=self.rows[rel]
        if not sha:raise ValueError("无对应版本文件")
        local=self.root/"User/AutoPathing"/rel
        dest=cache/(sha+".json")
        for f in (local,dest):
            if f.is_file() and f.stat().st_size<1500000:
                raw=f.read_bytes()
                if blob(raw)==sha:return raw,f==local
        raw=self.git("cat-file","blob",sha,timeout=15)
        if blob(raw)!=sha:raise ValueError("版本校验失败")
        return raw,False
    def plan(self,item,team,cache,gap):
        cache.mkdir(exist_ok=True)
        good=[];bad=Counter()
        for rel in self.routes(item):
            try:
                raw,local=self.load(rel,cache)
                size=validate(raw,rel,set(team))
                key=self.rows[rel];dest=cache/(key+".json")
                if not dest.exists() or blob(dest.read_bytes())!=key:dest.write_bytes(raw)
                m=re.search(r'(\d+)(?:个|株|块|朵|只)',rel.split("/")[-1])
                est=int(m[1]) if m else 0
                good.append(dict(id=key,name=Path(rel).stem,local=local,size=size,est=est,group=rel.rsplit("/",1)[0]))
            except ValueError as e:bad[str(e) if type(e)==ValueError else "路线格式异常"]+=1
            except Exception:bad["文件缺失或结构异常"]+=1
        good.sort(key=lambda x:(not x["local"],abs(x["est"]-gap) if x["est"] else 999,x["size"]))
        if not good and not bad:bad["仓库有相关条目，但无法核实产物或联机条件" if self.search(item) else "仓库没有精确匹配，检查材料全名"]+=1
        return dict(routes=good,blocked=dict(bad),version=self.version)
