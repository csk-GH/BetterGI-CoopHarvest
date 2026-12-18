using System;
using System.IO;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

using System.Windows.Threading;
using BetterGenshinImpact.Core.Config;
using BetterGenshinImpact.Core.Script;
using BetterGenshinImpact.Core.Script.Group;
using BetterGenshinImpact.Core.Script.Project;
using BetterGenshinImpact.GameTask;
using BetterGenshinImpact.Service.Interface;

namespace BetterGenshinImpact.ViewModel.Pages;

/// <summary>协调联机预览与单次任务授权。游戏输入始终在 JS 任务中。</summary>
public partial class CoopHarvestViewModel : ViewModel
{
    // 输入和展示状态
    [ObservableProperty] private string _query = "";
    [ObservableProperty] private string _summary = "预览后在原神中按 Y 开始，N 取消。";
    [ObservableProperty] private string _stage = "待机";
    [ObservableProperty] private double _progress;
    [ObservableProperty] private bool _canPreview = true;
    [ObservableProperty] private bool _canStop;
    [ObservableProperty] private bool _canStart;
    // 当前运行的服务、取消令牌和预览凭据
    private readonly IScriptService _scripts;
    private readonly string _dir = Path.Combine(Global.ScriptPath(), "CoopHarvest");
    private readonly DispatcherTimer _timer = new() { Interval = TimeSpan.FromMilliseconds(400) };
    private CancellationTokenSource? _run;
    private string _id = "", _ticket = "", _sid = "";
    private long _expires;
    private bool _submitted;
    private static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    /// <summary>注册状态轮询，预览结束后停止。</summary>
    public CoopHarvestViewModel(IScriptService scripts)
    {

        _scripts = scripts;
        _keys.Tick += (_, _) => PollDecision();
        _timer.Tick += (_, _) => RefreshPreview();
    }

    // 原子写入，防止 JS 读取半条指令。
    private void Post(string op)
    {
        string path = Path.Combine(_dir, "native.json");
        File.WriteAllText(path + ".tmp", JsonSerializer.Serialize(new { op, id = _id,
            query = Query.Trim(), ticket = _ticket, at = Now }));
        File.Move(path + ".tmp", path, true);
    }

    // 只显示当前请求的预览和进度。
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int key);
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();
    private bool _released;
    private string _requested="";
    private readonly DispatcherTimer _keys = new() {Interval=TimeSpan.FromMilliseconds(25)};
    private void PollDecision()
    {
        if (!CanStart || _submitted || Now>=_expires || Query.Trim()!=_requested) { _released=false; return; }
        bool y=GetAsyncKeyState(89)<0, n=GetAsyncKeyState(78)<0;
        if(!y&&!n){_released=true;return;}
        if(!_released)return;
        _released=false;
        if(y==n || GetAsyncKeyState(17)<0 || GetAsyncKeyState(18)<0 || GetAsyncKeyState(16)<0)return;
        var h=GetForegroundWindow();
        if(h==IntPtr.Zero)return;
        foreach(var game in System.Diagnostics.Process.GetProcessesByName("YuanShen")){
            using(game){
                try{
                    if(game.ProcessName is not ("YuanShen" or "GenshinImpact") || game.MainWindowHandle!=h)continue;
                    if(GetForegroundWindow()!=h)return;
                    if(n){Post("cancel");CanStart=false;_submitted=true;Stage="已取消";}else Start();
                    return;
                }catch(System.InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}catch(IOException){}
            }
        }
    }

    private void RefreshPreview()
    {
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(_dir, "native-result.json")));
            var data = doc.RootElement;
            if (!data.TryGetProperty("id", out var id) || id.GetString() != _id) return;
            _sid = data.GetProperty("sid").GetString()!;
            Summary = data.GetProperty("text").GetString() ?? "";
            _ticket = data.GetProperty("ticket").GetString() ?? "";
            _expires = data.GetProperty("until").GetInt64();
            CanStart = !_submitted && _ticket.Length > 0 && Now < _expires;
            using var state = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(_dir, "status.json")));
            var s = state.RootElement;
            if (!s.TryGetProperty("sid", out var sid) || sid.GetString() != _sid) return;
            Stage = s.GetProperty("stage").GetString() ?? "";
            if (s.TryGetProperty("count", out var n) && s.TryGetProperty("goal", out var goal))
            {
                Stage += $"    {n.GetInt32()} / {goal.GetInt32()}";
                Progress = Math.Min(100, 100.0 * n.GetInt32() / Math.Max(1, goal.GetInt32()));
            }
        }
        catch (IOException) { } catch (JsonException) { } catch (System.Collections.Generic.KeyNotFoundException) { }
    }

    /// <summary>由调度器持有游戏操作权，确认前仅做预检。</summary>
    [RelayCommand]
    private async Task PreviewAsync()
    {
        if (_run != null || string.IsNullOrWhiteSpace(Query)) return;
        if (!File.Exists(Path.Combine(_dir,"main.js"))) { Stage = "请安装 CoopHarvest 脚本。"; return; }
        _run = new CancellationTokenSource();
        _submitted = false;
        _id = Guid.NewGuid().ToString("N");
        _ticket = _sid = "";
        CanPreview = CanStart = false;
        CanStop = true;
        Summary = "正在检查背包、队伍和可用路线…";
        Progress = 0;
        Stage = "正在预览";
        try
        {
            var item = new ScriptProject("CoopHarvest");
            _requested=Query.Trim(); _released=false; _keys.Start(); Post("preview");
            _timer.Start();
            var token = _run.Token;
            await new TaskRunner().RunThreadAsync(async (runtime, ct) =>
            {
                using var linked = CancellationTokenSource.CreateLinkedTokenSource(token, ct);
                await _scripts.RunMulti(runtime, [new ScriptGroupProject(item)], null, linked.Token);
            }, requestToken: token, taskName: "智能联机采集");
            RefreshPreview();
            if (_run.IsCancellationRequested) Stage = "已请求停止，请确认游戏状态";
            else if (_sid.Length == 0) Stage = "未收到预览，请检查截图器、本地助手及脚本日志。";
        }
        catch (OperationCanceledException) { Stage = "已取消"; }
        catch (Exception ex) { Stage = "无法执行：" + ex.Message; }
        finally
        {
            _timer.Stop(); _keys.Stop();
            CanStart = CanStop = false;
            CanPreview = true;
            _run.Dispose();
            _run = null;
            try { Post("closed"); } catch (IOException) { }
        }
    }
    /// <summary>提交短期有效的预览凭据。</summary>
    [RelayCommand]
    private void Start()
    {
        if (_submitted || Query.Trim()!=_requested || _run == null || _ticket.Length == 0 || Now >= _expires) return;
        try { Post("start"); _submitted = true; CanStart = false; _expires = 0; }
        catch (IOException) { Stage = "未能提交，请取消后重试。"; }
    }
    /// <summary>中断运行中的脚本及其地图追踪任务。</summary>
    [RelayCommand]
    private void Stop()
    {
        if (_run == null) return;
        CanStart = false;
        try { Post("cancel"); } catch (IOException) { }
        _run.Cancel();
        Stage = "正在停止…";
    }
}
