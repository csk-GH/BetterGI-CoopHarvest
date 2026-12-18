"""Short lived, loopback-only llama.cpp runner. No text logging."""
import subprocess as sp, socket, secrets, time, json, http.client, ctypes, re, pathlib, contextlib, tempfile
BASE=pathlib.Path(__file__).resolve().parent
class Mem(ctypes.Structure):
    _fields_=[("length",ctypes.c_uint32),("load",ctypes.c_uint32)]+[(k,ctypes.c_uint64) for k in ("total","avail","page","free","v","fv","ext")]
def resources():
    m=Mem();m.length=ctypes.sizeof(m)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)):raise OSError()
    gpu=int(sp.check_output(["nvidia-smi","-i","0","--query-gpu=memory.free","--format=csv,noheader,nounits"],timeout=3,creationflags=sp.CREATE_NO_WINDOW).strip())
    return [m.avail//1048576,gpu]
def request(port,key,path,data=None,timeout=1):
    c=http.client.HTTPConnection("127.0.0.1",port,timeout=timeout)
    try:
        c.request("POST" if data else "GET",path,json.dumps(data).encode() if data else None,{"Content-Type":"application/json","Authorization":"Bearer "+key})
        r=c.getresponse()
        if r.status!=200:raise RuntimeError(r.status)
        return json.loads(r.read())
    finally:c.close()

@contextlib.contextmanager
def server(stats):
    before=stats["free_before_MiB"]=resources()
    if before[0]<800 or before[1]<2600:raise RuntimeError("insufficient headroom")
    with socket.socket() as s:
        s.bind(("127.0.0.1",0));port=s.getsockname()[1]
    key=secrets.token_hex(24)
    command=[str(BASE/"runtime"/"llama-server.exe"),"-m",str(BASE/"qwen2.5-1.5b-instruct-q4_k_m.gguf"),"--host","127.0.0.1","--port",str(port),"-ngl","99","-c","1024","-np","1","-b","128","-ub","64","--no-host","--no-repack","--load-mode","none","-t","3","--no-ui","-lv","4","--api-key",key]
    start=time.monotonic()
    with tempfile.TemporaryFile() as log:
        p=sp.Popen(command,cwd=BASE/"runtime",stdout=log,stderr=sp.STDOUT,creationflags=sp.CREATE_NO_WINDOW)
        try:
            while time.monotonic()-start<25 and p.poll() is None:
                try:
                    if request(port,key,"/health")["status"]=="ok":break
                except (OSError,RuntimeError,http.client.HTTPException):time.sleep(.15)
                mem=Mem();mem.length=ctypes.sizeof(mem)
                ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(mem))
                if mem.avail//1048576<440:raise RuntimeError("pressure")
            else:raise RuntimeError("startup failed or timed out")
            stats["startup_s"]=round(time.monotonic()-start,2)
            stats["free_loaded_MiB"]=resources()
            log.seek(0)
            lines=log.read().decode("utf8","replace").splitlines()
            offload=re.search(r"offloaded (\d+)/(\d+) layers","\n".join(lines))
            if not offload or offload[1]!=offload[2] or int(offload[1])<1 or not any("CUDA0" in x and "buffer" in x for x in lines):raise RuntimeError("full CUDA offload not confirmed")
            if stats["free_loaded_MiB"][0]<500:raise RuntimeError("low memory after load")
            def infer(prompt,grammar=None):
                if p.poll() is not None:raise RuntimeError("offline")
                reply=request(port,key,"/v1/chat/completions",dict(model="local",messages=[dict(role="user",content=prompt)],temperature=0.25,max_tokens=48,**({'grammar':grammar} if grammar else {})),timeout=3)
                return reply["choices"][0]["message"]["content"]
            yield infer
        finally:
            if p.poll() is None:
                p.terminate()
                try:p.wait(4)
                except sp.TimeoutExpired:p.kill();p.wait(3)
            log.seek(0)
            stats["backend"]=[x[:180] for x in log.read().decode("utf8","replace").splitlines() if any(t in x for t in ("offloaded ","buffer size","error:","failed to load")) and key not in x][:14]
            stats["closed"]=p.poll() is not None
