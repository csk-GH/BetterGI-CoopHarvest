"""Windows per-user setup. Does not replace BetterGI or modify its account settings."""
import json, os, shutil, subprocess, sys, time, socket, tempfile
from pathlib import Path
from tkinter import Tk, StringVar, BooleanVar, filedialog, messagebox, ttk
from catalog import Catalog

SOURCE=Path(getattr(sys,"_MEIPASS",Path(__file__).parent))
HOME=Path(os.environ["LOCALAPPDATA"])/"BetterGI-CoopHarvest"
EXE=HOME/"CoopHarvest.exe"
START=Path(os.environ["APPDATA"])/"Microsoft/Windows/Start Menu/Programs"
LOGIN=START/"Startup/CoopHarvest-Local.vbs"
MENU=START/"智能联机采集"
TITLE="智能联机采集  0.2.1"
MARK=".coop-release-02"
def read(p):
    return json.loads(p.read_text(encoding="utf-8-sig"))
def target(root):
    return root/"User/JsScript/CoopHarvest"
def online():
    with socket.socket() as sock:
        sock.settimeout(.3)
        return sock.connect_ex(("127.0.0.1",18675))==0
def check(root):
    if not (root/"BetterGI.exe").is_file():raise ValueError("请选择包含 BetterGI.exe 的安装目录。")
    if not (root/"Repos/bettergi-scripts-list/repo.json").is_file():
        raise ValueError("请先在 BetterGI 打开脚本仓库并完成同步，再重试。")
    try:cat=Catalog(root)
    except Exception as ex:raise ValueError("脚本仓库还未就绪，请在 BetterGI 重新同步仓库。") from ex
    if not cat.rows:raise ValueError("没有可用路线，请重新同步脚本仓库。")
    return len(cat.rows)
def payload(dst):
    dst.mkdir(parents=True,exist_ok=True)
    for f in ("manifest.json","main.js","panel.html","settings.json"):
        shutil.copyfile(SOURCE/"script"/f,dst/f)
    for f in ("guest","guestCore","solo","soloBright","hint","leave"):
        shutil.copyfile(SOURCE/"icons"/(f+".png"),dst/(f+".png"))
    for f in ("request","response","status","stop","heartbeat","client","native","native-result"):
        (dst/(f+".json")).write_text("{}",encoding="utf8")
    (dst/MARK).touch()
    (dst/".coop-owned.txt").touch()
def shortcut(path,arg):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text('Set sh = CreateObject("WScript.Shell")\nsh.Run """'+str(EXE)+'"" '+arg+'",0,False\n',encoding="utf-16")
def start():
    if online():raise ValueError("本机端口 18675 已使用，请先检查已有的联机助手。")
    subprocess.Popen([EXE,"--serve"],cwd=HOME,env=dict(os.environ,PYINSTALLER_RESET_ENVIRONMENT="1"),creationflags=subprocess.CREATE_NO_WINDOW)
    for _ in range(100):
        time.sleep(.2)
        if online() and read(target(Path(read(HOME/"config.json")["bgi"]))/"heartbeat.json").get("at",0)>time.time()*1000-5000:return
    raise RuntimeError("服务未能启动，请重新打开安装包检查安全软件和端口 18675。")
def stop():
    if not (HOME/MARK).exists():raise ValueError("找不到此安装包的记录。")
    dst=target(Path(read(HOME/"config.json")["bgi"]))
    if not (dst/MARK).exists():raise ValueError("目录已改变，已保留文件。")
    st=read(dst/"status.json")
    if st.get("done") is False and online():raise ValueError("请先在 BetterGI 停止采集任务。")
    flag=HOME/"state/exit.flag"
    flag.touch()
    for _ in range(60):
        if not online():break
        time.sleep(.2)
    if online():raise ValueError("请先退出已有的服务。")
    flag.unlink(missing_ok=True)
    return dst
def remove():
    dst=stop()
    saved=HOME/("backup-"+str(time.time_ns()))
    shutil.move(str(dst),str(saved))
    LOGIN.unlink(missing_ok=True)
    for p in MENU.glob("*.vbs"):
        if str(EXE) in p.read_text(encoding="utf-16"):p.unlink()
    messagebox.showinfo(TITLE,"脚本已移出，已关闭自启。配置与备份保留在\n"+str(HOME)+"\n确认不需要时可以删除此目录。")
def install(root,login):
    root=root.resolve()
    count=check(root)
    dst=target(root)
    if not dst.resolve().is_relative_to(root) or dst.is_symlink() or dst.is_junction():raise ValueError("脚本目录指向外部位置")
    if dst.exists() and not (dst/MARK).is_file():
        raise ValueError("已存在其他版本的 CoopHarvest，已保留原文件。请备份并移出该目录后再安装。")
    if (HOME/MARK).exists():
        if target(Path(read(HOME/"config.json")["bgi"]))!=dst:raise ValueError("请先移除原安装，再更换目录。")
        stop()
    elif online() or HOME.exists():
        raise ValueError("检测到已有助手或目录冲突，未覆盖。")
    HOME.mkdir(parents=True,exist_ok=True)
    (HOME/"state").mkdir(exist_ok=True)
    (HOME/"models").mkdir(exist_ok=True)
    cfg=HOME/"config.json"
    if not cfg.exists():cfg.write_text(json.dumps(dict(bgi=str(root),modelDir="models",telegramDir="",notify=False)),encoding="utf8")
    (HOME/MARK).touch()
    if Path(sys.executable).resolve()!=EXE.resolve():
        shutil.copyfile(sys.executable,HOME/"new.tmp")
        os.replace(HOME/"new.tmp",EXE)
    (HOME/"state/exit.flag").unlink(missing_ok=True)
    backup=HOME/("backup-"+str(time.time_ns()))
    if dst.exists():shutil.move(str(dst),str(backup))
    try:
        payload(dst)
        start()
        shortcut(MENU/"启动本地助手.vbs","--start")
        shortcut(MENU/"管理安装.vbs","--manage")
        if login:shortcut(LOGIN,"--serve")
        else:LOGIN.unlink(missing_ok=True)
    except Exception:
        (HOME/"state/exit.flag").touch()
        if dst.exists():shutil.move(str(dst),str(HOME/("failed-"+str(time.time_ns()))))
        if backup.exists():shutil.move(str(backup),str(dst))
        raise
    messagebox.showinfo(TITLE,f"安装完成，已索引 {count} 条路线。\n\n1. 刷新 BetterGI 的 JS 脚本列表。\n2. 启动截图器，运行「智能联机采集」。\n3. 输入 采集嘟嘟莲 15 个，检查预览再确认。\n\n默认使用固定话术。请先在好友世界测试。")
def gui():
    win=Tk();win.title(TITLE);win.resizable(False,False)
    box=ttk.Frame(win,padding=22);box.pack()
    def label(t):ttk.Label(box,text=t,wraplength=485).pack(anchor="w",pady=5)
    ttk.Label(box,text="智能联机采集",font=("Microsoft YaHei UI",17,"bold")).pack(anchor="w")
    label("适用于 BetterGI 0.68.0 · 中文 1920×1080 · Windows 64 位")
    label("选择 BetterGI 所在文件夹，安装脚本与本地助手。保留原版程序。")
    choices=[Path(sys.executable).parent]+[Path(d+":/")/n for d in "DEFC" for n in ("BetterGI","BatterGI")]
    config=HOME/"config.json"
    guess=read(config)["bgi"] if config.exists() else next((str(p) for p in choices if (p/"BetterGI.exe").exists()),"")
    loc=StringVar(value=guess);auto=BooleanVar(value=LOGIN.exists())
    row=ttk.Frame(box);row.pack(fill="x",pady=6)
    ttk.Entry(row,textvariable=loc,width=53).pack(side="left")
    def browse():
        f=filedialog.askdirectory(title="选择包含 BetterGI.exe 的目录")
        if f:loc.set(f)
    ttk.Button(row,text="浏览…",command=browse).pack(side="right")
    ttk.Checkbutton(box,text="登录 Windows 时启动本地助手（不会启动游戏）",variable=auto).pack(anchor="w")
    label("确认任务后会向其他玩家申请联机并发送消息。自动化有账号处罚风险，识别可能出错，请留意游戏。")
    status=StringVar(value="请先在 BetterGI 同步脚本仓库。")
    ttk.Label(box,textvariable=status).pack(anchor="w",pady=8)
    def action(fn):
        status.set("正在处理，请稍候…");win.update_idletasks()
        try:fn();win.destroy()
        except Exception as e:
            status.set("操作未完成")
            messagebox.showerror(TITLE,("目录没有写入权限，请选择普通用户可写的安装目录。" if isinstance(e,PermissionError) else str(e)))
    buttons=ttk.Frame(box);buttons.pack(fill="x")
    if (HOME/MARK).exists():
        ttk.Button(buttons,text="移除助手",command=lambda:messagebox.askyesno(TITLE,"停止服务并移出脚本？保留备份和模型。") and action(remove)).pack(side="left")
    ttk.Button(buttons,text="安装并启动",command=lambda:action(lambda:install(Path(loc.get()),auto.get()))).pack(side="right")
    win.mainloop()
if __name__=="__main__":
    arg=sys.argv[1] if len(sys.argv)>1 else ""
    if arg=="--serve":
        if not online():
            import service
            service.main()
    elif arg=="--start":
        try:
            if not online():start()
            messagebox.showinfo(TITLE,"本地助手已启动。")
        except Exception as e:messagebox.showerror(TITLE,str(e))
    elif arg=="--check" and len(sys.argv)==3:
        try:
            with tempfile.TemporaryDirectory() as tmp:
                payload(Path(tmp))
                count=check(Path(sys.argv[2]))
                assert read(Path(tmp)/"manifest.json")["name"]=="智能联机采集"
                import speech
                assert speech.classify("不行","晶核")=="deny"
            (Path(sys.executable).parent/"setup-check.txt").write_text("PASS "+str(count))
        except Exception as e:(Path(sys.executable).parent/"setup-check.txt").write_text(repr(e))
    else:gui()

