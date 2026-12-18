const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const main=fs.readFileSync('script/main.js','utf8');
function fixture(){
 let at=10,pressed=0,clicks=0,mode='enter',draft='',bubbles=[],enterTime=0,app=0;
 const b=(x,y,s)=>({x,y,s});
 function raw(){
  const input=draft||"点击输入";
  if(pressed&&mode==='lag'&&at-enterTime>2400){draft='';bubbles=[b(620,215,'你好呀？')]}
  return [b(100,120,'当前队伍'),b(1040,990,'发送'),b(397,996,input),...bubbles];
 }
 const ctx={module:{exports:{}},Date:{now:()=>at},Math,console,log:{info(){}},sleep:async ms=>{at+=ms},
 file:{WriteTextSync(){},readText:async()=>JSON.stringify({at})},inputText:async s=>{draft=mode==='wrong'?'其他文字':s},
 keyPress:k=>{assert.equal(k,'VK_RETURN');pressed++;enterTime=at;
 if(mode==='enter'){draft='';bubbles=[b(620,215,'你好呀？')]}
 if(mode==='unknown')draft='';
 if(mode==='changed')bubbles=[b(440,214,"等等")]},
 click:x=>{if(x>900){clicks++;bubbles=[b(620,215,draft)];draft=''}}};
 vm.createContext(ctx);vm.runInContext(main,ctx);ctx.focus=async()=>{};ctx.scan=raw;
 return {api:ctx.module.exports,ctx,raw,set:x=>mode=x,stats:()=>[pressed,clicks]};
}
(async()=>{
 for(let i=0;i<10;i++){
  const f=fixture();f.set(i%2?'enter':'fallback');
  await f.api.deliver(f.api.panel(f.raw()),'你好呀？');
  assert.deepEqual(f.stats(),[1,i%2?0:1]);
 }
 for(const m of ['unknown','wrong','changed']){
  const f=fixture();f.set(m);await assert.rejects(f.api.deliver(f.api.panel(f.raw()),'你好呀？'));
  assert.deepEqual(f.stats(),[m==='wrong'?0:1,0]);
 }
 const f=fixture(),a=f.api,b=(x,y,s)=>({x,y,s});
 const draft=a.panel([...f.raw().slice(0,2),b(388,1007,"璃袋吗？"),b(392,979,"你好，可以采点琉")]);
 assert.equal(draft.draft,"你好可以采点琉璃袋吗");
 let row=[b(80,30,'多人游戏'),b(1650,102,'搜索'),b(1560,302,'申请加入'),b(337,272,'测试玩家'),b(1550,268,'1/4')];
 assert.equal(a.candidates(row).length,1);
 for(const label of ['等待确认','冷却','正在进入多人游戏模式','操作频繁','拒绝'])assert.equal(a.candidates([...row,b(620,295,label)]).length,0);
 assert.equal(a.candidates(row.slice(0,4).concat(b(1550,268,'4/4'))).length,0);
 a.seen.add('测试玩家');assert.equal(a.candidates(row).length,0);
 assert.equal(a.transition([b(0,0,'多人游戏队伍解散')]),'队伍解散');
 assert.equal(a.transition([b(0,0,'多人游戏队伍变更')]),'队伍变更');
 const scene=a.panel(f.raw().concat([b(982,184,'2P'),b(611,230,'请问能采吗'),b(416,305,'房主名'),b(438,360,'可以')]));
 assert.deepEqual(JSON.parse(JSON.stringify(scene.turns)),[['self','请问能采吗'],['host','可以']]);
 assert.equal(a.panel(f.raw().concat([b(438,360,'可以')])),null);
 const variants=[ [b(456,536,"甲")], [b(452,534,"甲"),b(430,540,"P")] ];
 for(const group of variants){
  const turns=a.panel(f.raw().concat([b(980,417,"2P"),b(484,472,"可以采琉璃袋吗"),...group,b(436,586,"OK")])).turns;
  assert.deepEqual(JSON.parse(JSON.stringify(turns)),[["self","可以采琉璃袋吗"],["host","OK"]]);
 }
 const oldPanel=a.panel(f.raw().concat([b(980,183,"2P"),b(738,236,"你好，能采点晶核吗？"),b(438,351,"可以"),b(980,415,"2P"),b(696,471,"好的，谢谢")]));
 assert.equal(oldPanel.turns.at(-1)[1],"好的，谢谢");
 assert.ok(!oldPanel.turns.some(t=>t[0]==="host"));
 const old={turns:[['host','可以'],['self','能采吗']]};
 assert.equal(a.freshHost(old,old),'');
 assert.equal(a.freshHost(old,{turns:[['host','可以']]}),null);
 assert.equal(a.freshHost(old,{turns:old.turns.concat([['host','不行']])}),'不行');
 assert.throws(()=>a.verifyStart({ticket:''}));
 for(const n of [0,23,null,undefined,'?']){
  f.ctx.dispatcher={runTask:async()=>({嘟嘟莲:n})};f.ctx.SoloTask=class{};
  assert.equal(await a.count("嘟嘟莲"),typeof n==='number'?n:null);
 }
 console.log("10 sends and edge cases OK");
})();
