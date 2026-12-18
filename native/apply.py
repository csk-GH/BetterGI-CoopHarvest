"""Apply to an isolated, clean checkout of the 0.68.0 tag."""
import shutil,sys
from pathlib import Path
here=Path(__file__).resolve().parent
project=Path(sys.argv[1])/"BetterGenshinImpact"
def patch(rel,anchor,edit):
 p=project/rel
 text=p.read_bytes().decode("utf8")
 if "CoopHarvest" in text:return
 assert text.count(anchor)==1
 p.write_bytes(text.replace(anchor,edit+anchor).encode("utf8"))
patch("View/MainWindow.xaml",'<ui:NavigationViewItem Content="{i18n:T 任务计划}"','''<ui:NavigationViewItem Content="{i18n:T 智能联机采集}"
                                       NavigationCacheMode="Enabled"
                                       TargetPageType="{x:Type pages:CoopHarvestPage}">
                    <ui:NavigationViewItem.Icon>
                        <ui:SymbolIcon Symbol="PeopleTeam24" />
                    </ui:NavigationViewItem.Icon>
                </ui:NavigationViewItem>
                ''')
patch("App.xaml.cs","services.AddView<JsListPage, JsListViewModel>();","services.AddView<CoopHarvestPage, CoopHarvestViewModel>();\n                ")
for name in ("CoopHarvestPage.xaml","CoopHarvestPage.xaml.cs","CoopHarvestViewModel.cs"):
 (project/("ViewModel" if "ViewModel" in name else "View")/"Pages").mkdir(parents=True,exist_ok=True)
 shutil.copyfile(here/name,project/("ViewModel" if "ViewModel" in name else "View")/"Pages"/name)
