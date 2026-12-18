const vm=require('vm'),fs=require('fs'),assert=require('assert/strict');
const c={sleep:async()=>{},module:{exports:{}},Date:{now:()=>100},log:{info(){}},file:{WriteTextSync(){}}};
vm.createContext(c);vm.runInContext(fs.readFileSync('script/main.js','utf8'),c);
let clicks=0,reads=0,runs=0;
const box=s=>({s,x:80,y:100});
Object.assign(c,{focus:async()=>{},guard:async()=>{},pause:async()=>{},mode:()=>clicks?"solo":"unknown",scan:()=>clicks?[]:[box("地图标记")],keyPress:k=>{assert.equal(k,"VK_ESCAPE");clicks++},hud:async()=>true,join:async()=>{},permission:async()=>({}),checkPermission:async()=>true,leave:async()=>{},
 planRoutes:async()=>({routes:Array.from({length:7},()=>({id:"b".repeat(40),group:"A",est:3}))}),
 dispatcher:{AddTrigger(){},ClearAllTriggers(){}},RealtimeTimer:class{},pathingScript:{async runFile(){runs++;return true}},count:async()=>{reads++;assert.ok(runs>=4);return 21}});
(async()=>{
 assert.equal(c.menuKind([box("是否退出游戏"),box("地图标记")]),"");
 assert.equal(c.menuKind([box("未知")]),"");
 await c.returnToHud();assert.equal(clicks,1);
 vm.runInContext('job={item:"晶核",n:20};preview={count:3,until:999,guest:false}',c);
 await c.harvest();assert.equal(runs,4);assert.equal(reads,1);
 console.log("preview reused, 4 paths, 1 read near goal, menu guards OK");
})()