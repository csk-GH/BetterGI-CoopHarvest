// All game calls are mocked. Coordinates refer to the client, not the desktop.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('script/main.js','utf8');
function testEnv(){
 let now=0,clicks=[],page=0,loaded=0;
 const box=(x,y,s)=>({x,y,s});
 const env={module:{exports:{}},Date:{now:()=>now},click:(x,y)=>clicks.push(y),keyPress:k=>{assert.equal(k,"VK_ESCAPE");page++}};
 vm.createContext(env);vm.runInContext(src,env);
 const row=(i,name,wait=false)=>{const y=232+125*i;return [box(355,y-32,name),box(1595,y-45,"1/4"),box(1570,y,wait?"等待确认":"申请加入")]};
 const header=[box(150,38,"多人游戏"),box(1650,110,"搜索")];
 const entering=[box(725,123,"某人拒绝了多人游戏申请"),box(731,190,"正在进入多人游戏状态")];
 Object.assign(env,{focus:async()=>{},pause:async n=>{now+=n},status:()=>{},openList:async()=>{},mode:()=>"unknown",hud:async k=>{assert.equal(k,"guest");loaded++;return true}});
 return {env,row,header,entering,clicks,box,count:()=>[page,loaded]};
}
(async()=>{
 const {env:e,row,header,entering,clicks,count}=testEnv();
 e.scan=()=>[...header,...[6,5,4,3,2,1,0].flatMap(i=>row(i,i===0?'同名玩家':'玩家'+count()[0]+i,i<clicks.length%6)),...(clicks.length===8?entering:[])];
 await e.join();
 assert.deepEqual(clicks,[244,369,494,619,744,869,369,494]);assert.deepEqual(count(),[1,1]);
 const two=testEnv();
 two.env.scan=()=>[...two.header,...[0,1,2,3,4,5].flatMap(i=>two.row(i,"单页"+two.count()[0]+"行"+i)),...(two.count()[0]===2?two.entering:[])];
 await two.env.join();
 assert.deepEqual(two.clicks,[244,369,494,619,744,869,244,369,494,619,744,869]);
 assert.deepEqual(two.count(),[2,1]);
 const v=testEnv();let scans=0;
 v.env.scan=()=>[...v.header,...v.row(0,'测试'),...((++scans===2)?v.entering:[])];
 await v.env.join();assert.equal(v.clicks.length,0);assert.deepEqual(v.count(),[0,1]);
 const r=testEnv();
 r.env.scan=()=>[...r.header,...r.row(0,'测试'),r.box(100,20,'操作频繁')];
 await assert.rejects(r.env.join(),/系统限制/);assert.equal(r.clicks.length,0);
 const j=testEnv();
 assert.equal(j.env.candidates([...j.header,...j.row(0,'一号',true),...j.row(1,'二号'),j.box(1150,230,'冷却')]).length,1);
 console.log("offline list tests passed");
})()