const vm=require('node:vm'),fs=require('fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('script/main.js','utf8');
function setup(){
 const trace=[],c={module:{exports:{}}};
 vm.createContext(c);vm.runInContext(src,c);
 Object.assign(c,{guard:async()=>{},focus:async()=>{},pause:async()=>{},status:()=>{},scan:()=>[],mode:()=>"unknown",hud:async()=>true,exitButton:()=>null,
 panel:()=>({blank:true,turns:[]}),stablePanel:async()=>c.panel(),closeChat:async()=>trace.push("close"),leave:async(open=false)=>trace.push(open?"button":"leave")});
 return {c,trace};
}
(async()=>{
 const err=Error("发送结果不明，禁止重发");
 for(const reason of [err.message,"发现已有对话，请人工确认","输入框焦点不确定","上下文已变化或重复话术"]){
  const {c,trace}=setup();await c.recoverRoom(Error(reason));assert.deepEqual(trace,["close","leave"]);
 }
 {
  const {c,trace}=setup();c.panel=()=>({blank:false});await assert.rejects(c.recoverRoom(err));assert.deepEqual(trace,[]);
  c.exitButton=()=>true;await c.recoverRoom(Error("离开队伍按钮未验证"));assert.deepEqual(trace,["button"]);
 }
 {
  const {c,trace}=setup();c.guard=async()=>{throw Error("收到停止指令")};
  await assert.rejects(c.recoverRoom(err),/停止指令/);assert.deepEqual(trace,[]);
 }
 {
  const {c,trace}=setup();let joins=0,rooms=0;
  vm.runInContext('job={item:"琉璃袋",n:200}',c);
  c.mode=()=>"guest";c.join=async()=>{if(++joins===1){c.mode=()=>"solo";c.hud=async k=>k===c.mode();throw Error("未识别联机列表")}c.mode=()=>"guest"};
  c.permission=async()=>{if(++rooms===1)throw err;return {}};

  let bag=[197,201];c.count=async()=>bag.shift();
  c.checkPermission=async()=>true;c.planRoutes=async()=>({routes:[{id:"a".repeat(40),name:"测试"}]});
  c.dispatcher={AddTrigger(){},ClearAllTriggers(){}};c.RealtimeTimer=class{};
  c.pathingScript={runFile:async()=>{trace.push("route");return true}};
  await c.harvest();assert.deepEqual(trace,["close","leave","route","leave"]);assert.equal(joins,3);
 }
 console.log("recovery OK");
})();