"""Install only this script and the optional per-user service launcher."""
import json,os,shutil,sys,subprocess as sp
from pathlib import Path
base=Path(__file__).resolve().parent
cfg=json.loads((base/"config.json").read_text(encoding="utf-8-sig"))
bgi=(base/cfg["bgi"]).resolve()
dest=bgi/"User/JsScript/CoopHarvest"
model=(base/cfg["modelDir"]).resolve()
assert (bgi/"BetterGI.exe").is_file()
if dest.exists() and not (dest/".coop-owned.txt").exists():raise SystemExit("Unmanaged destination")
images=["solo.png","guest.png","soloBright.png","guestCore.png","hint.png","leave.png"]
for name in images:
    if not (base/"templates"/name).is_file():raise SystemExit("Missing templates/"+name+" (see README)")
dest.mkdir(exist_ok=True)
(dest/".coop-owned.txt").write_text("CoopHarvest")
for f in ["main.js","manifest.json","settings.json","panel.html"]+images:
    src=base/("templates" if f in images else "script")/f
    shutil.copy2(src,dest/f)
for f in ("request","response","status","stop","heartbeat","client","native","native-result"):
    p=dest/(f+".json")
    if not p.exists():p.write_text("{}",encoding="utf8")
(base/"state").mkdir(exist_ok=True)
launcher=base/"state/CoopHarvest.vbs"
exe=Path(sys.executable).with_name("pythonw.exe")
assert exe.is_file()
launcher.write_text('Set sh=CreateObject("WScript.Shell")\r\nsh.Run """'+str(exe)+'"" -X utf8 ""'+str(base/"service.py")+'""",0,False\r\n',encoding='utf-16')
if "--login" in sys.argv:
    startup=Path(os.environ["APPDATA"])/"Microsoft/Windows/Start Menu/Programs/Startup"
    shutil.copyfile(launcher,startup/launcher.name)
if "--start" in sys.argv:
    flag=base/"state/exit.flag"
    if flag.exists():flag.unlink()
    sp.Popen([str(Path(os.environ["SystemRoot"])/"System32/wscript.exe"),str(launcher)],creationflags=sp.CREATE_NO_WINDOW)
print(dest)
