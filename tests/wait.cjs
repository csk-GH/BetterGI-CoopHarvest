const vm=require("vm"),fs=require("fs"),a=require("assert/strict");
let now=0,lines=[];
const c={module:{exports:{}},Date:{now:()=>now},log:{info(){}},file:{WriteTextSync(){}}};
vm.createContext(c);vm.runInContext(fs.readFileSync("script/main.js","utf8"),c);
vm.runInContext('job={item:"晶核",kind:"plant"}',c);
Object.assign(c,{mode:()=>"guest",scan:()=>lines,openChat:async()=>({turns:[]}),closeChat:async()=>{},pause:async n=>now+=n,speak:async()=>({text:"你好，能采点晶核吗？"}),deliver:async()=>({turns:[["self","你好"]]}),stablePanel:async()=>({turns:[["self","你好"]]})});
(async()=>{
 for(const seconds of [30,40,50]){
  const start=now;await c.permission();a.ok(now-start>=seconds*1000&&now-start<seconds*1000+400);
 }
 const w={};c.watchHud(w);c.watchHud(w);a.ok(!w.changed);
 lines=[{x:50,y:920,s:"队伍：先停"}];c.watchHud(w);a.ok(w.changed);
 a.equal(c.yieldHint({est:0}),2);a.equal(c.yieldHint({est:6}),6);
 console.log("30/40/50, passive chat, estimates OK");
})();