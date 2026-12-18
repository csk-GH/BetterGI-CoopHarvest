"""Test packaging in a disposable user profile without invoking any game or network."""
import tempfile,sys,shutil
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
import setup_windows as u
with tempfile.TemporaryDirectory() as temp:
    work=Path(temp)
    u.HOME=work/"home"
    u.EXE=u.HOME/"CoopHarvest.exe"
    u.LOGIN=work/"login/start.vbs"
    u.MENU=work/"menu"
    u.SOURCE=work/"source"
    shutil.copytree(root/"script",u.SOURCE/"script")
    shutil.copytree(root/"dist/icons",u.SOURCE/"icons")
    u.online=lambda:False
    u.start=lambda:None
    u.check=lambda _:5491
    u.messagebox.showinfo=lambda *args:None
    bgi=work/"测试目录"
    dst=u.target(bgi)
    dst.mkdir(parents=True)
    try:u.install(bgi,True)
    except ValueError:pass
    else:raise AssertionError("must not overwrite unmanaged install")
    dst.rmdir()
    u.install(bgi,True)
    assert (dst/"main.js").exists() and u.LOGIN.exists()
    u.install(bgi,False)
    assert not u.LOGIN.exists()
    u.remove()
    assert not dst.exists() and list(u.HOME.glob('backup-*'))
print("Sandbox OK: install, update, autostart toggle, remove, backup")
