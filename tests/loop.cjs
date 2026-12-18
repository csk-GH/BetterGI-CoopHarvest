const fs=require("fs"),vm=require("vm"),assert=require("assert/strict");
const text=fs.readFileSync("script/main.js","utf8");
async function run(allow,bag,interrupt=false){
 const history=[];let admitted=false,here=false,at=1;
 const c={module:{exports:{}},sleep:async n=>at+=n,Date:{now:()=>at},log:{info(){}},file:{readText:async()=>JSON.stringify({at}),WriteTextSync(){}},
 dispatcher:{AddTrigger(){assert(admitted)},ClearAllTriggers(){}},RealtimeTimer:class{},
 pathingScript:{async runFile(path){
  assert(admitted&&here);history.push('farm');
  if(interrupt){here=false;interrupt=false}return true;
 }}};
 vm.createContext(c);vm.runInContext(text,c);c.focus=async()=>{};
 vm.runInContext('job={item:"嘟嘟莲",n:15}',c);
 c.mode=()=>here?"guest":"solo";c.hud=async k=>k===(here?'guest':'solo');
 c.count=async()=>{assert(bag.length,'unexpected inventory read');return bag.shift()};
 c.join=async()=>{here=true;admitted=false;history.push("join");assert(allow.length>0)};
 c.permission=async()=>{admitted=allow.shift();return admitted?{}:null};
 c.checkPermission=async()=>admitted;
 c.planRoutes=async()=>({routes:[{id:"a".repeat(40),group:"test"}]});
 c.leave=async()=>{here=false;history.push('leave')};
 c.scan=()=>[];
 await c.module.exports.harvest();
 assert.equal(bag.length,0);return history.join(' ');
}
(async()=>{
 assert.equal(await run([],[15]),'');
 assert.equal(await run([false,true],[4,16]),'join leave join farm leave');
 assert.equal(await run([true,true],[4,8,15]),'join farm leave join farm leave');
 assert.equal(await run([true,true],[5,8,15],true),'join farm join farm leave');
 assert.equal(await run([true],[6,null,16]),'join farm leave');
 await assert.rejects(run([],[null]),/背包/);
 await assert.rejects(run([true],[5,null,null]),/背包/);
 assert.equal(await run([true],[6,16]),"join farm leave");
 console.log("8 multi-world inventory scenarios OK");
})();
