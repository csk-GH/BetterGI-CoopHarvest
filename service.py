"""Single user companion. No game input, polling Telegram or raw chat logs."""
import json,os,secrets,time,threading,subprocess as sp,sys,re,queue
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from catalog import Catalog,parse
from speech import phrase
import local_model
from warm import Warm
BASE=Path(sys.executable if getattr(sys,"frozen",False) else __file__).resolve().parent
def read(p):
    return json.loads(p.read_text(encoding="utf-8-sig"))
def write(p,obj):
    tmp=p.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj,ensure_ascii=False),encoding="utf8")
    os.replace(tmp,p)
cfg=read(BASE/"config.json")
bgi=(BASE/cfg["bgi"]).resolve()
folder=bgi/"User/JsScript/CoopHarvest"
local_model.BASE=(BASE/cfg["modelDir"]).resolve()
warm=Warm({})
lock=threading.RLock()
secret=secrets.token_hex(32)
cat=None
current=None
outbox=queue.Queue()
def notice(text):
    if cfg.get("notify"):outbox.put(text)
def sender():
    while True:
        msg=outbox.get()
        try:
            tg=read(bgi/"User/config.json")["notificationConfig"]
            tok=tg["telegramBotToken"];owner=str(tg["telegramChatId"])
            if not re.fullmatch(r'\d+:[\w-]+',tok) or not re.fullmatch(r'\d+',owner):continue
            body=json.dumps(dict(chat_id=owner,text=msg),ensure_ascii=False).encode()
            # keep URL and token out of process arguments
            conf='url = "https://api.telegram.org/bot'+tok+'/sendMessage"\n'
            import tempfile
            with tempfile.TemporaryDirectory() as td:
                p=Path(td)/"note.json";p.write_bytes(body)
                r=sp.run([str(Path(os.environ["SystemRoot"])/"System32/curl.exe"),"-q","--config","-","--proxy",cfg.get("telegramProxy","http://127.0.0.1:10090"),"--ssl-no-revoke","--max-time","10","-sS","-H","Content-Type: application/json","--data-binary","@"+str(p)],input=conf.encode(),capture_output=True,timeout=12,creationflags=sp.CREATE_NO_WINDOW)
                ok=json.loads(r.stdout)["ok"]
                write(folder/"delivery.json",dict(at=time.time(),ok=bool(ok)))
        except Exception:write(folder/"delivery.json",dict(at=time.time(),ok=False))
def model():
    if not (local_model.BASE/"runtime/llama-server.exe").is_file():return None
    try:return warm.get()
    except Exception:warm.close();return None
def foreground():
    import ctypes as c
    from ctypes import wintypes as w
    u=c.windll.user32;k=c.windll.kernel32
    u.GetForegroundWindow.restype=w.HWND
    k.OpenProcess.restype=w.HANDLE
    h=u.GetForegroundWindow()
    pid=w.DWORD()
    if not h or not u.GetWindowThreadProcessId(w.HWND(h),c.byref(pid)):return False
    handle=k.OpenProcess(0x1000,False,pid.value)
    if not handle:return False
    try:
        buf=c.create_unicode_buffer(2048);size=w.DWORD(len(buf))
        if not k.QueryFullProcessImageNameW(w.HANDLE(handle),0,buf,c.byref(size)):return False
        exe=Path(buf.value)
        game=read(bgi/"User/config.json")["genshinStartConfig"]["installPath"]
        return exe.name.lower() in ("yuanshen.exe","genshinimpact.exe") and exe==Path(game)
    finally:k.CloseHandle(w.HANDLE(handle))
def dispatch(o):
    global cat,current
    op=o["op"]
    if op=="focus":return {"game":foreground()}
    if op=="ping":return {"ok":True,"version":1}
    if op in ("parse","search"):
        cat=Catalog(bgi)
        if op=="search":return {"matches":cat.search(o["q"])[:100]}
        item,n=parse(o["q"])
        if not any(cat.routes(item)):
            hits=cat.search(item)
            raise ValueError("未核实可联机产物，匹配条目 "+str(len(hits))+"。"+("例如 "+Path(hits[0]).stem if hits else "请检查材料名称"))
        kind={"矿物":"mine","敌人与魔物":"fight"}.get(next(cat.routes(item)).split("/")[0],"plant")
        current=dict(item=item,n=n,kind=kind,sid=o["sid"])
        return current
    if op=="release":
        if current and current["sid"]==o["sid"]:warm.close();current=None
        return {}
    if not current or current["sid"]!=o["sid"]:raise ValueError("任务已失效，请重新预览")
    item=current["item"]
    if op=="plan":
        result=cat.plan(item,o["team"],folder/"cache",max(0,current["n"]-o["count"]))
        result["model"]="千问 1.5B 已就绪" if result["routes"] and model() else "固定礼貌话术"
        return result
    if op=="confirm":
        import ctypes
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
        text=str(o["text"])[:650]+"\n\n确认后将自动联机并征求许可。自动化存在账号风险。"
        ok=ctypes.windll.user32.MessageBoxTimeoutW(None,text,"智能联机采集 · 确认开始",0x40124,0,30000)==6
        return {"ok":ok}
    if op=="talk":
        msg=str(o.get("msg",""))[:140]
        return phrase(item,current["kind"],o["act"],msg,model())
    raise ValueError("操作不支持")
wake=threading.Event()
last={}
def handle(o):
    with lock:
        if not secrets.compare_digest(str(o.get("key","")),secret):return {"error":"认证失败"}
        rid=o.get("id","")
        if rid in last:return last[rid]
        try:v=dict(id=rid,data=dispatch(o))
        except ValueError as e:v=dict(id=rid,error=str(e)[:140])
        except Exception as e:v=dict(id=rid,error="服务异常 "+type(e).__name__)
        last.clear();last[rid]=v
        return v
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_POST(self):
        if self.path!="/coop" or self.headers.get("Origin") or self.headers.get("Host")!="127.0.0.1:18675":return self.send_error(403)
        try:
            self.connection.settimeout(4)
            n=int(self.headers.get("Content-Length",0))
            if not 0<n<=8192:raise ValueError()
            o=json.loads(self.rfile.read(n))
            if "reference" in o:
                rid=o["reference"]
                if not re.fullmatch(r"[a-z0-9-]{5,70}",rid):return self.send_error(400)
                wake.set()
                value={"ack":rid}
            else:value=handle(o)
            b=json.dumps(value,ensure_ascii=False).encode()
            self.send_response(200);self.send_header("Content-Type","application/json; charset=utf-8")
            self.send_header("Content-Length",str(len(b)));self.end_headers();self.wfile.write(b)
        except Exception:self.close_connection=True
def monitor():
    # Read only the owner-authorized command markers added after startup.
    log=Path(cfg["telegramDir"])/"control.log"
    off=log.stat().st_size if log.exists() else 0
    prev=None;lastseen=0;late=None
    while True:
        try:
            commands=[]
            if cfg["telegramDir"] and log.is_file():
                with log.open("rb") as f:
                    if f.seek(0,2)<off:off=0
                    f.seek(off);lines=f.read().splitlines(True)
                    for line in lines:
                        if not line.endswith(b"\n"):break
                        off+=len(line)
                        m=re.search(rb"\] CMD /(stop|status)(?:@\w+)?\s*$",line)
                        if m:commands.append(m[1])
            st=read(folder/"status.json")
            if st and 0<=time.time()-st["at"]/1000<150:
                key=(st["sid"],st["stage"],st.get("count"))
                text="联机采集 · "+str(st["stage"])+" | "+str(st.get("item",""))+" "+str(st.get("count","?"))+"/"+str(st.get("goal","?"))
                if b"stop" in commands and not st["done"]:write(folder/"stop.json",{"sid":st["sid"]})
                if b"status" in commands and not st["done"]:notice(text)
                if prev!=key and (st["done"] or st["stage"] in ("已确认","获得许可","背包复核","暂停一分钟")):
                    if prev is not None or st["at"]/1000>=started:notice(text)
                prev=key
                if not st["done"]:late=st["sid"]
                else:late=None
            elif late:notice("联机采集状态超时，请检查 BetterGI 调度器。");late=None
        except Exception:pass
        time.sleep(.45)
def main():
    global started
    started=time.time()
    http=ThreadingHTTPServer(("127.0.0.1",18675),Handler)
    write(folder/"client.json",{"key":secret})
    for fn in (http.serve_forever,sender,monitor):threading.Thread(target=fn,daemon=True).start()
    old=0;tick=0
    try:
        while True:
            try:
                req=folder/"request.json"
                stamp=req.stat().st_mtime_ns
                if stamp!=old:
                    o=read(req);old=stamp
                    if o and o.get("key")==secret and time.time()-stamp/1e9<45:
                        ans=handle(o)
                        if req.stat().st_mtime_ns==stamp:
                            write(folder/"response.json",ans)
                if time.time()-tick>2:
                    for ipc in ("request.json","response.json"):
                        f=folder/ipc
                        if f.stat().st_size>3 and time.time()-f.stat().st_mtime>55:write(f,{})
                    tick=time.time()
                    if lock.acquire(False):
                        try:warm.tick()
                        finally:lock.release()
                    write(folder/"heartbeat.json",dict(at=int(tick*1000),pid=os.getpid()))
                    if (BASE/"state/exit.flag").exists():break
            except Exception:pass
            wake.wait(.12);wake.clear()
    finally:
        http.shutdown()
        with lock:warm.close()
if __name__=="__main__":main()
