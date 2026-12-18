const fs=require("fs"),vm=require("vm"),a=require("node:assert/strict");
const c={module:{exports:{}},RealtimeTimer:class{},dispatcher:{AddTrigger(){},ClearAllTriggers(){}}};
vm.createContext(c);vm.runInContext(fs.readFileSync("script/main.js","utf8"),c);
const shell=[{s:"当前队伍",x:120,y:100},{s:"发送",x:1020,y:972},{s:"点击输入",x:411,y:970}];
let trace=[],frames=[shell,shell];
Object.assign(c,{status(){},guard:async()=>{},focus:async()=>{},pause:async()=>{},scan:()=>frames.shift()||[],mode:()=>"guest",hud:async()=>true,exitButton:()=>null,panel:()=>null,keyPress:k=>trace.push(k),leave:async()=>trace.push("leave")});
(async()=>{
 const err=Error("队伍频道或输入框不明确");
 await c.recoverRoom(err);a.deepEqual(trace,["VK_ESCAPE","leave"]);
 for(const x of ["草稿","是否确认"]){
  trace=[];frames=Array(5).fill([...shell,{s:x,x:481,y:980}]);await a.rejects(c.recoverRoom(err));a.deepEqual(trace,[]);
 }
 let scans=0;c.mode=()=>"unknown";c.scan=()=>++scans===1?[]:[{s:"地图标记",x:50,y:150}];c.keyPress=k=>{trace.push(k);c.mode=()=>"solo";c.scan=()=>[]};
 await c.returnToHud();a.deepEqual(trace,["VK_ESCAPE"]);
 for(const changed of [true,false]){
  trace=[];vm.runInContext('job={item:"晶核",n:30};preview={count:1,guest:true,until:Infinity}',c);
  Object.assign(c,{permission:async()=>({}),planRoutes:async()=>({routes:Array(3).fill({id:"a".repeat(40),est:1})}),
  checkPermission:async(_,finish)=>{trace.push(finish?"bye":"review");return !changed},
  runWatched:async(_,watch)=>{trace.push("run");watch.changed=changed;return changed},
  count:async()=>{trace.push("count");return 30}});
  await c.harvest();a.deepEqual(trace,["run",changed?"review":"bye","leave","count"]);
 }
 console.log("blank chat escape, draft protection, delayed menu, revocation and failed route OK");
})();
