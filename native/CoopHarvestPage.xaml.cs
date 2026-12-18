using BetterGenshinImpact.ViewModel.Pages;
using System.Windows.Controls;

namespace BetterGenshinImpact.View.Pages;

/// <summary>联机采集导航页。</summary>
public partial class CoopHarvestPage : UserControl
{
    /// <summary>使用导航服务注入的视图模型。</summary>
    public CoopHarvestPage(CoopHarvestViewModel vm)
    {
        DataContext = vm;
        InitializeComponent();
    }
}
