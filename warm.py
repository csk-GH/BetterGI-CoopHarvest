import time,ctypes,contextlib
from local_model import Mem,server
def available():
    m=Mem();m.length=ctypes.sizeof(m)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)):return 0
    return m.avail//1048576

class Warm:
    def __init__(self,stats):
        self.stack=contextlib.ExitStack();self.stats=stats;self.f=None;self.at=0
    def close(self):
        self.stack.close()
        self.f=None
    def tick(self):
        if self.f and (time.monotonic()-self.at>120 or available()<550):self.close()
    def get(self):
        self.tick()
        self.stats["warm"]=bool(self.f)
        if self.f is None:
            self.stats.pop("closed",None)
            self.f=self.stack.enter_context(server(self.stats))
        self.at=time.monotonic()
        return self.f
    @contextlib.contextmanager
    def use(self):
        try:yield self.get()
        except Exception:
            self.close()
            raise
        finally:self.at=time.monotonic()
