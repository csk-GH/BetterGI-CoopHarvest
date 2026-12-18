// BetterGI 0.68.0. All game input belongs to this JS task.
const URL_LOCAL="http://127.0.0.1:18675/coop";
const sid=Date.now()+"-"+Math.random().toString(36).slice(2);
let sequence=0,secret="",transport="HTTP",tm,job,preview,mask,armed=false,autoPick=false;
const seen=new Set();
const state={sid,done:false,stage:"启动"};
const write=(path,value)=>file.WriteTextSync(path,JSON.stringify(value));
async function read(path){
 for(let i=0;i<5;i++){
  try{return JSON.parse(String(await file.readText(path)).replace(/^\uFEFF/,""))}
  catch(e){if(i===4)throw e;await sleep(60)}
 }
}
function status(stage){
 Object.assign(state,{stage,at:Date.now(),transport});
 write("status.json",state);
 log.info("[联机采集] "+stage+" "+(state.item||"")+" "+(state.count??"?")+"/"+(state.goal??"?"));
}
function fail(m){throw new Error(m)}
async function guard(){
 if((await read("stop.json")).sid===sid)fail("收到停止指令");
 if(Date.now()-(await read("heartbeat.json")).at>12000)fail("本地服务离线");
}
async function pause(ms){
 const end=Date.now()+ms;
 do{await sleep(Math.min(800,Math.max(1,end-Date.now())));await guard()}while(Date.now()<end);
}
async function rpc(op,args={}){
 const o={op,id:sid+"-"+(++sequence),sid,key:secret,...args};
 let a;
 // BetterGI debug logs HTTP bodies. Keep the private payload in the script mailbox.
 write("request.json",o);
 try{
  if(transport==="HTTP"&&op!=="focus"){
   try{
    const r=await http.request("POST",URL_LOCAL,JSON.stringify({reference:o.id}),JSON.stringify({"Content-Type":"application/json"}));
    if(Number(r.status_code)!==200)throw Error();
    const body=JSON.parse(String(r.body));
    if(body.ack!==o.id)throw Error();
   }catch(_){transport="文件"}
  }
  const end=Date.now()+(op==="focus"?3000:op==="talk"?12000:45000);
  while(Date.now()<end){
   await sleep(op==="focus"?45:140);
   if((await read("stop.json")).sid===sid)fail("收到停止指令");
   const v=await read("response.json");
   if(v.id===o.id){a=v;break}
  }
 }finally{write("request.json",{});write("response.json",{})}
 if(!a||a.id!==o.id)fail("本地服务未响应");
 if(a.error)fail(a.error);
 return a.data;
}
async function focus(wait=0){
 const end=Date.now()+wait;
 let notified=false;
 for(;;){
  await guard();
  if((await rpc("focus")).game)return;
  if(Date.now()>=end)fail("原神不在前台，已停止输入");
  if(!notified){status("请切回原神主界面，等待前台");notified=true}
  await pause(420);
 }
}
function scan(){
 const raw=new BvPage().ocr(),b=[];
 for(let i=0;i<raw.Count;i++)b.push({x:Number(raw[i].X),y:Number(raw[i].Y),s:String(raw[i].Text).replace(/\s/g,"")});
 return b;
}
const single=a=>a.length===1?a[0]:null;
const has=(b,re)=>b.some(v=>re.test(v.s));
const norm=t=>String(t).replace(/[，。！？!?,、～…|.；;：:~ 丨]/g,"");
const same=(a,b)=>!!a&&!!b&&JSON.stringify(a.turns)===JSON.stringify(b.turns);
function mode(){
 const a=captureGameRegion();
 try{
  if(a.width!==1920||a.height!==1080)fail("仅支持已校准的 1920×1080 游戏画面");
  const tile=a.DeriveCrop(315,0,105,92);
  try{
   const s=tile.Find(tm[0]).IsExist()||tile.Find(tm[2]).IsExist(),g=tile.Find(tm[1]).IsExist()||tile.Find(tm[3]).IsExist();
   return s===g?"unknown":s?"solo":"guest";
  }finally{if(typeof tile.dispose==="function")tile.dispose()}
 }finally{if(typeof a.dispose==="function")a.dispose()}
}
async function hud(expected,limit=6000){
 const end=Date.now()+limit;
 for(let n=0;Date.now()<end;){
  await pause(260);
  n=mode()===expected?n+1:0;
  if(n===3)return true;
 }
 return false;
}
function transition(b){
 const text=b.map(v=>v.s).join("");
 if(/正在进入多人游戏|正在进入多人联机/.test(text))return "正在入房";
 if(/队伍变更/.test(text))return "队伍变更";
 if(/队伍解散/.test(text))return "队伍解散";
 if(/房主.*离线|房主.*下线/.test(text))return "房主离线";
 if(/正在返回自己的游戏进度|多人游戏进程中断/.test(text))return "联机中断";
 return "";
}
function list(b){
 return !transition(b)&&b.some(v=>v.y<100&&v.s.includes("多人游戏"))&&b.some(v=>v.s==="搜索"&&v.x>1400)&&!has(b,/离开队伍|返回自己|回到单人/);
}
function blocked(b){
 return has(b,/过于频繁|操作频繁|申请频繁|限制申请|稍后再试|暂时无法申请|达到申请上限/);
}
function candidates(b){
 if(!list(b)||blocked(b))return [];
 const out=[];
 for(const a of b.filter(v=>v.s==="申请加入"&&v.x>1450&&v.x<1700&&v.y>180&&v.y<926)){
  const row=b.filter(v=>Math.abs(v.y-a.y)<60);
  if(row.some(v=>/4[\/／]4|满员|已满|冷却|等待确认|申请中|离线|拒绝|谢绝|勿扰|别进|别来|勿进|禁止加入|不接联机|不让进|不许进|不接受|不要申请/.test(v.s)))continue;
  const name=row.find(v=>v.x>=300&&v.x<565&&v.y<a.y-4&&!/^Lv/i.test(v.s));
  const id=name?.s||"@"+row.filter(v=>v.x>=300&&v.x<1350).map(v=>v.s).join("|");
  if(id!=="@"&&seen.has(id))continue;
  out.push({...a,name:id});
 }
 return out.sort((a,b)=>a.y-b.y);
}
function paimon(b){
 if(list(b)||transition(b))return null;
 const left=b.filter(v=>v.x<970);
 if(!has(left,/^(好友|队伍配置|角色|背包|冒险之证|祈愿|任务|设置|成就|商城|活动|地图|图鉴)$/))return null;
 return single(left.filter(v=>/^(多人游戏|多人联机)$/.test(v.s)));
}
async function openList(refresh=false,retry=true){
 await focus(30000);
 const until=Date.now()+14000;
 let opened=false,solo=0,prev=null;
 while(Date.now()<until){
  await pause(180);
  const b=scan();
  if(transition(b)==="正在入房"||mode()==="guest"){
   if(refresh){await confirmGuest();return "joined"}
   fail("状态已变化，不再发送申请");
  }
  if(list(b)){
   if(refresh)fail("联机列表未关闭，不重复申请");
   return "list";
  }
  const q=paimon(b);
  if(q){
   if(prev&&Math.hypot(prev.x-q.x,prev.y-q.y)<6){
    await focus(45000);
    const last=scan();if(transition(last)==="正在入房"||mode()==="guest"){await confirmGuest();return "joined"}
    const z=paimon(last);
    if(!z||Math.hypot(z.x-q.x,z.y-q.y)>=6)continue;
    click(z.x+20,z.y+8);await pause(550);
    for(let j=0;j<8;j++){
     await focus(45000);
     const f=scan();if(blocked(f))fail("系统限制申请");if(list(f))return "list";
     if(transition(f)==="正在入房"||mode()==="guest"){await confirmGuest();return "joined"}
     await pause(380);
    }
    if(retry&&!blocked(scan())&&await hud("solo",2500))return await openList(refresh,false);
    fail("未识别联机列表，请检查任务限制");
   }
   prev=q;continue;
  }
  prev=null;
  solo=mode()==="solo"?solo+1:0;
  if(!opened&&solo>=3){
   await focus(45000);
   if(transition(scan())==="正在入房"||mode()==="guest"){await confirmGuest();return "joined"}
   if(mode()!=="solo")continue;
   keyPress("VK_ESCAPE");opened=true;await pause(540);
  }
 }
 fail(opened?"派蒙菜单未识别到多人游戏":"刷新后未识别到主界面或派蒙菜单");
}
async function confirmGuest(){
 status("等待加载");
 if(!await hud("guest",65000))fail("转场后未确认 2P");
}
// Re-read before each action. Pending and refusal messages belong to individual rows.
async function join(){
 let rounds=0;
 for(;;){
  state.pageSent=0;status(rounds?"刷新列表 "+rounds+" · 已申请 "+seen.size:"寻找房主");
  if(await openList(rounds>0)==="joined")return;
  let sent=0,empty=0,unstable=0,missing=0;
  const clicked=[];
  const available=frame=>candidates(frame).filter(v=>!clicked.some(y=>Math.abs(v.y-y)<55));
  for(;;){
   await pause(150);
   const b=scan();
   if(transition(b)==="正在入房"||mode()==="guest")return await confirmGuest();
   if(blocked(b))fail("系统限制申请");
   if(transition(b))fail("联机状态变化");
   if(!list(b)){
    if(++missing<3)continue;
    return await confirmGuest();
   }
   missing=0;
   const pick=available(b)[0];
   if(!pick){
    if(++empty<2){await pause(260);continue}
    await focus(45000);
    const end=scan();
    if(transition(end)==="正在入房"||mode()==="guest")return await confirmGuest();
    if(blocked(end))fail("系统限制申请");
    if(transition(end))fail("联机状态变化");
    if(!list(end)||available(end).length){empty=0;continue}
    state.lastPageSent=sent;state.pagesCompleted=rounds+1;
    keyPress("VK_ESCAPE");await pause(480);
    if(++rounds%10===0){
     status("暂停一分钟");
     const until=Date.now()+60000;
     while(Date.now()<until){
      await pause(1000);
      if(mode()==="guest"||transition(scan())==="正在入房")return await confirmGuest();
     }
    }
    break;
   }
   empty=0;
   await focus(45000);
   const fresh=scan();
   if(transition(fresh)==="正在入房"||mode()==="guest")return await confirmGuest();
   if(blocked(fresh))fail("系统限制申请");
   if(transition(fresh))fail("联机状态变化");
   const check=single(available(fresh).filter(v=>(v.name===pick.name||v.name.startsWith("@")||pick.name.startsWith("@"))&&Math.hypot(v.x-pick.x,v.y-pick.y)<7));
   if(!check){if(++unstable>=10)fail("列表持续变化，停止点击");continue}
   unstable=0;
   clicked.push(check.y);seen.add(check.name==="@"?"@"+rounds+"-"+sent:check.name);sent++;
   click(check.x+45,check.y+12);
   state.pageSent=sent;state.applied=seen.size;
   status("第 "+(rounds+1)+" 页 · 已申请 "+seen.size+" 位");
  }
 }
}

function emptyHint(){
 const a=captureGameRegion();
 try{
  const roi=a.DeriveCrop(375,968,165,75);
  try{const hit=roi.Find(tm[4]);return hit.IsExist()?{x:375+Number(hit.X),y:968+Number(hit.Y)}:null}
  finally{if(typeof roi.dispose==="function")roi.dispose()}
 }finally{if(typeof a.dispose==="function")a.dispose()}
}
function panel(b){
 const tab=single(b.filter(v=>v.x<260&&v.s==="当前队伍"));
 const send=single(b.filter(v=>v.x>990&&v.x<1160&&v.y>930&&v.s==="发送"));
 if(!tab||!send||transition(b)||has(b,/BetterGenshinImpact|TaskTriggerDispatcher|禁言|无法发送|发送失败|退出队伍|发言频繁|限制发言|[34]P|离开了大世界/))return null;
 const input=b.filter(v=>v.y>950&&v.y<1035&&v.x>365&&v.x<906).sort((l,r)=>l.x-r.x);
 const blank=single(input.filter(v=>v.s==="点击输入"))||(tm?emptyHint():null);
 input.sort((a,b)=>Math.abs(a.y-b.y)>12?a.y-b.y:a.x-b.x);
 const draft=norm(input.map(v=>v.s).join(""));
 write("draft-check.json",{boxes:input.map(v=>[v.x,v.y,v.s.length]),len:draft.length,blank:!!blank});
 const rows=b.filter(v=>v.y>88&&v.y<923&&v.x>350&&v.x<1140).sort((l,r)=>l.y-r.y);
 write("chat-diagnostic.json",rows.map(v=>[v.x,v.y,v.s.length,v.s.match(/进入|世界|加入|队伍|申请|[12]P|你好|[0-9]{1,2}[:：][0-9]{2}/g)]));
 const turns=[];
 let role="";
 for(const v of rows){
  if(v.y<125)continue;
  if(role==="self"&&v.s.length===1&&v.x>500&&v.x<850&&rows.some(u=>u.x>900&&u.y<v.y&&v.y-u.y<30))continue;
  if(v.y<145&&!isRequest(v.s))continue;
  if(v.x>545&&v.x<860&&v.y<192&&!role&&!isRequest(v.s))continue;
  if(/进入了大世界/.test(v.s)){if(v.y>215)return null;continue}
  if(/^-?\d{1,2}[:：]\d{2}-?$/.test(v.s))continue;
  if(/1P/.test(v.s)&&v.x<500){role="host";continue}
  if(/2P/.test(v.s)&&v.x>890){role="self";continue}
  if(v.x>=404&&v.x<431){role="host";continue}
  if(v.x>=431&&v.x<478&&rows.some(w=>w.x>=431&&w.x<=453&&((w.y-v.y>=36&&w.y-v.y<=60)||(w.y-v.y>145&&w.y-v.y<185)))){
   role="host";continue;
  }
  if(v.x>=431&&v.x<=453&&role==="host")turns.push(["host",v.s]);
  else if(v.x>455&&v.x<980&&role!=="host"&&(role==="self"||v.x<900||isRequest(v.s)))turns.push(["self",v.s]);
  else if(v.x>=980)role="self";
  else if(v.x>=431&&v.x<=453){
   // An unlabelled historical bubble before our own later message cannot grant consent.
   if(rows.some(u=>u.y>v.y&&u.x>890&&/2P/.test(u.s)))continue;
   return null;
  }
 }
 return {tab,send,blank:blank||null,draft,turns:turns.slice(-12)};
}
async function stablePanel(limit=6000){
 const end=Date.now()+limit;let prev;
 while(Date.now()<end){
  await pause(175);
  const p=panel(scan());
  if(p&&p.blank&&same(prev,p)&&prev.blank)return p;
  prev=p;
 }
 fail("队伍频道或输入框不明确");
}
async function openChat(){
 if(!await hud("guest"))fail("当前不是已确认访客");
 await focus();keyPress("VK_RETURN");await pause(950);
 const p=await stablePanel();
 await focus();click(p.tab.x+18,p.tab.y+10);await pause(460);
 return await stablePanel();
}
async function closeChat(){
 const p=panel(scan());
 if(!p||!p.blank)fail("无法安全关闭聊天");
 await focus();keyPress("VK_ESCAPE");await pause(650);
 if(!await hud("guest"))fail("关闭聊天后未检测到访客标志");
}
function echoed(old,p,t){
 if(!p||!p.blank||same(old,p))return false;
 for(let i=0;i<p.turns.length;i++){
  const [who,msg]=p.turns[i];
  if(who!=="self"||norm(msg)!==norm(t))continue;
  if(!old.turns.length&&i===0)return true;
  if(i&&JSON.stringify(old.turns.slice(-i))===JSON.stringify(p.turns.slice(0,i)))return true;
 }
 return false;
}
async function deliver(before,t){
 if(!t||t.length>28||/[\r\n0-9]/.test(t))fail("话术校验失败");
 let p=await stablePanel();
 if(!same(before,p)){await pause(240);p=await stablePanel()}
 if(!same(before,p)||p.turns.some(([s,m])=>s==="self"&&norm(m)===norm(t)))fail("上下文已变化或重复话术");
 await focus();click(p.blank.x+18,p.blank.y+10);await pause(350);
 let verified=false;
 for(let k=0;k<3;k++){
  const next=panel(scan());
  if(same(p,next)&&(next.blank||!next.draft)){verified=true;break}
  await pause(200);
 }
 if(!verified)fail("输入框焦点不确定");
 await focus();await inputText(t);
 let ready=0;
 for(let i=0;i<9;i++){
  await pause(200);const q=panel(scan());
  if(same(p,q)&&!q.blank&&q.draft===norm(t))ready++;else ready=0;
  if(ready===2)break;
 }
 if(ready!==2)fail("未验证草稿，未按发送");
 await focus();keyPress("VK_RETURN");
 let fallback=false,unchanged=0,uncertain=false;
 for(let i=0;i<25;i++){
  await pause(300);
  const q=panel(scan());
  if(echoed(p,q,t)){status("已确认发送 · "+(fallback?"点击":"回车"));return q;}
  if(!same(p,q)||q.blank||q.draft!==norm(t)){uncertain=true;unchanged=0;continue}
  if(++unchanged>=6&&!fallback&&!uncertain){
   fallback=true;await focus();click(q.send.x+12,q.send.y+10);
  }
 }
 fail("发送结果不明，禁止重发");
}
async function speak(act,msg=""){
 let ans;
 try{ans=await rpc("talk",{act,msg})}
 catch(e){
  await guard();
  if(act==="reply")return {action:"deny",text:"谢谢，打扰啦！"};
  if(act==="ask")return {action:"ask",text:"你好呀，能"+({mine:"挖",fight:"打怪拿",plant:"采"})[job.kind]+"点"+job.item+"吗？"};
  if(act==="bye")return {action:"bye",text:"谢谢啦，祝你玩得开心！"};
  throw e;
 }
 if(!["allow","deny","wait","ask","unclear","bye"].includes(ans.action))fail("对话结果异常");
 state.voice=ans.source;state.intent=ans.action;status((ans.source==="qwen"?"千问":"备用话术")+" · "+({ask:"询问",allow:"同意",wait:"等待",deny:"拒绝",unclear:"澄清",bye:"致谢"})[ans.action]);
 return ans;
}
function freshHost(baseline,now){
 const self=baseline.turns.filter(v=>v[0]==="self").slice(-1)[0];
 if(!self)return null;
 const i=now.turns.findIndex(v=>v[0]==="self"&&norm(v[1])===norm(self[1]));
 if(i<0)return null;
 const tail=now.turns.slice(i+1);
 if(tail.some(v=>v[0]!=="host"))return null;
 return tail.map(v=>v[1]).join("，");
}
function ownRequest(p){
 if(!p||!p.blank)return false;
 const self=p.turns.filter(t=>t[0]==="self");
 return self.length===1&&isRequest(self[0][1]);
}
function isRequest(text){
 if(!job)return false;
 const verb=({mine:"挖",fight:"打怪拿",plant:"采"})[job.kind];
 const m=norm(text).match(/^(你好呀?|嗨)(可以|能)(.+)$/);
 return !!(m&&verb&&m[3]===verb+"点"+job.item+"吗");
}
let waitSeconds=30;
function beginWait(){
 state.waitSeconds=waitSeconds;
 status("等待房主回复 "+waitSeconds+" 秒");
 return Date.now()+waitSeconds*1000;
}
async function permission(){
 status("征求许可");
 const start=await openChat();
 let anchor;
 if(preview?.resume&&same(start,preview.resume)&&ownRequest(start)){
  preview.resume=null;anchor=start;
 }else{
  if(start.turns.some(([s])=>s==="self"))fail("发现已有对话，请人工确认");
  const ask=await speak("ask");
  if(!ask.text.includes(job.item)||!ownRequest({blank:true,turns:[["self",ask.text]]}))fail("缺少采集方式或材料");
  anchor=await deliver(start,ask.text);
 }
 let deadline=beginWait(),clarified=false,handled="",answered=false;
 while(Date.now()<deadline){
  let p;
  try{p=await stablePanel()}catch(e){
   if(e.message!=="队伍频道或输入框不明确"||transition(scan())||mode()==="solo")throw e;
   continue;
  }
  const msg=freshHost(anchor,p);
  if(msg===null){await pause(400);continue}
  if(!msg||msg===handled){await pause(380);continue}
  answered=true;
  const delta=handled&&msg.startsWith(handled+"，")?msg.slice(handled.length+1):msg;
  await pause(600);
  if(!same(p,await stablePanel()))continue;
  const a=await speak("reply",delta);
  if(!same(p,await stablePanel()))continue;

  if(a.action==="wait"){handled=msg;continue}
  if(a.action==="unclear"){
   if(clarified)break;
   anchor=await deliver(p,a.text);handled="";clarified=true;answered=false;deadline=beginWait();continue;
  }
  if(a.action==="deny"){await deliver(p,a.text);break}
  if(a.action==="allow"){
   const thanks=await deliver(p,a.text);
   const v=await stablePanel();
   if(freshHost(thanks,v)!=="")break;
   await closeChat();return thanks;
  }
  break;
 }
 if(!answered&&Date.now()>=deadline){
  waitSeconds+=10;status("未收到回复，下位房主等待 "+waitSeconds+" 秒");
 }
 await closeChat();return null;
}
async function checkPermission(anchor,finish){
 const p=await openChat();
 const msg=freshHost(anchor,p);
 if(msg===null||msg){await closeChat();return false}
 if(finish){const a=await speak("bye");await deliver(p,a.text)}
 await closeChat();return true;
}
function exitButton(b){
 const top=b.filter(v=>v.y<175).map(v=>v.s).join("");
 if(!/多人游戏|当前游戏进度内人数|[234][／/]4/.test(top)||has(b,/解散|取消|确认|申请加入|返回单人/))return null;
 const text=single(b.filter(v=>v.s==="离开队伍"&&v.x>1450&&v.x<1760&&v.y>940&&v.y<1045));
 if(text)return text;
 const a=captureGameRegion(),roi=a.DeriveCrop(1460,940,360,126);
 try{
 const m=roi.Find(RecognitionObject.TemplateMatch(file.ReadImageMatSync("leave.png")));
 return m.IsExist()?{x:1460+Number(m.X),y:940+Number(m.Y)}:null;
 }finally{roi.dispose?.();a.dispose?.()}
}
async function leave(open=false){
 if(!open){
  if(mode()==="solo"&&await hud("solo",6000))return;
  if(!await hud("guest"))fail("退出前未确认访客状态");
  await focus();keyPress("VK_F2");await pause(1250);
 }
 let prev;
 for(let i=0;i<8;i++){
  await pause(310);await focus(45000);const p=exitButton(scan());
  if(p&&prev&&Math.hypot(prev.x-p.x,prev.y-p.y)<6){
   click(p.x+50,p.y+12);status("等待返回单人");
   if(!await hud("solo",5000)){
    await focus(45000);
    const first=exitButton(scan());
    if(first){
     await pause(550);await focus();
     const again=exitButton(scan());
     if(again&&Math.hypot(first.x-again.x,first.y-again.y)<6)click(again.x+50,again.y+12);
    }
    if(!await hud("solo",60000))fail("未确认已返回单人");
   }
   status("已返回单人");return;
  }
  prev=p;
 }
 fail("离开队伍按钮未验证");
}
async function count(item){
 await guard();
 let r;
 await focus(30000);try{r=await dispatcher.runTask(new SoloTask("CountInventoryItem",{itemNames:[item]}))}
 catch(e){await guard();return null}
 const v=r&&r[item];
 return v===undefined||v===null||!/^\d+$/.test(String(v))?null:Number(v);
}
function team(){return Array.from(getAvatars()).map(v=>String(v))}
async function planRoutes(n){
 const roster=team();
 const res=await rpc("plan",{team:roster,count:n});
 return {...res,team:roster};
}
function describe(r,n){
 const block=Object.keys(r.blocked).slice(0,4).join("、");
 return ["材料　"+job.item,"背包　"+n+"　　目标　"+job.n+"　　缺口　"+Math.max(0,job.n-n),
 "路线　"+r.routes.length+" 条可用　"+(r.routes[0]?.name||""),
 "队伍　"+(r.team.join("、")||"未识别，仅限无角色要求路线"),
 "模型　"+r.model,block?"已排除　"+block:"","仓库　"+r.version].filter(Boolean).join("\n");
}
function menuKind(b){
 if(has(b,/^发送$|^当前队伍$/)||transition(b)||has(b,/退出登录|退出游戏|退出并|是否|确认|验证码|登录|购买|删除|消耗|销毁|正在进入|当前队伍.*发送/))return "";
 if(paimon(b))return "派蒙";
 if(list(b))return "联机";
 if(has(b,/背包|武器|圣遗物|道具|材料|食物/)&&has(b,/容量|贵重道具|角色培养道具|快速装备|摧毁|批量使用|快捷装备|按品质排序|按等级排序|按时间排序|背包空间/))return "背包";
 if(has(b,/探索度|地图标记|地图筛选|传送锚点|地区列表|树脂上限|当前地区/))return "地图";
 if(has(b,/角色详情|命之座|天赋|角色档案/)&&has(b,/属性|武器|圣遗物/))return "角色";
 if(has(b,/任务列表|任务目标|停止追踪|追踪目标|传说任务|队伍配置|快速编队|冒险之证|好友列表|最近联机|游戏设置|图像质量/))return "菜单";
 return "";
}
async function returnToHud(){
 for(let i=0;i<6;i++){
  await focus(30000);
  const b=scan(),kind=menuKind(b);
  if(!kind){
   if(mode()!=="unknown"||transition(b)||has(b,/确认|登录|是否|购买|删除|验证码/))return;
   await pause(350);continue;
  }
  if(kind==="菜单"&&mode()!=="unknown")return;
  await pause(300);await focus();
  if(menuKind(scan())!==kind)continue;
  status("返回主界面 · "+kind);
  keyPress("VK_ESCAPE");await pause(900);
  if(mode()!=="unknown"&&!menuKind(scan()))return;
 }
}
async function build(q){
 preview=null;job=await rpc("parse",{q});
 await focus(30000);
 await returnToHud();
 let resume=null,frames=[];
 for(let j=0;j<8;j++){await pause(300);frames.push(mode());if(j>=2&&frames.slice(-3).every(x=>x===frames[j]&&x!=="unknown"))break}
 write("mode-check.json",frames);
 if(frames.every(x=>x==="unknown")){
  const z=panel(scan());
  if(z&&z.blank&&(ownRequest(z)||z.turns.every(t=>t[0]==="host"))){
   if(z.turns.length||has(scan(),/进入了大世界/))await closeChat();
  }
 }
 const guest=frames.slice(-3).every(x=>x==="guest")||mode()==="guest"&&await hud("guest");
 if(!guest&&!await hud("solo",12000))fail("请先回到单人游戏主界面");
 if(guest){
  const panelNow=await openChat();
  const blocks=scan().filter(v=>v.y>110&&v.y<920&&v.x>350&&v.x<1140);
  write("panel-check.json",blocks.map(v=>[v.x,v.y,v.s.length,v.s.match(/进入|世界|加入|队伍|申请|琉璃袋|[12]P|你好|[0-9]{1,2}[:：][0-9]{2}/g)]));
  if(ownRequest(panelNow))resume=panelNow;
  else if(panelNow.turns.some(([s])=>s==="self"))fail("已有对话，等待核实");
  await closeChat();
 }
 const n=await count(job.item);
 if(n===null)fail("未读到背包数量，不能按零处理");
 if(!await hud(guest?"guest":"solo"))fail("背包退出未确认");
 state.count=n;state.item=job.item;state.goal=job.n;
 if(n>=job.n)return {text:job.item+" 已有 "+n+"，达到背包目标，无需申请"};
 const r=await planRoutes(n),text=describe(r,n);
 if(!r.routes.length)return {text};
 preview={q,guest,resume,count:n,ticket:sid+"-"+Date.now(),until:Date.now()+120000};
 return {text:(resume?"复核本房已有询问，不重复发送。\n":guest?"从当前双人世界开始，先询问房主。\n":"")+text,ticket:preview.ticket};
}
// Recover within this run only. Never replay a message or inherit permission.
// Only for leaving a room. Never infer permission from a partially readable chat.
function blankChatShell(b){
 if(transition(b)||has(b,/确认|是否|登录|购买|删除|验证码|退出队伍/))return false;
 const input=b.filter(v=>v.y>950&&v.y<1035&&v.x>365&&v.x<906);
 return !!single(b.filter(v=>v.x<260&&v.s==="当前队伍"))&&
  !!single(b.filter(v=>v.x>990&&v.x<1160&&v.y>930&&v.s==="发送"))&&
  input.length===1&&input[0].s==="点击输入";
}
async function recoverRoom(e){
 const why=String(e.message||e);
 if(!/^(队伍频道或输入框不明确|无法安全关闭聊天|关闭聊天后未检测到访客标志|上下文已变化或重复话术|输入框焦点不确定|发送结果不明，禁止重发|发现已有对话，请人工确认|无法确认回复来源|离开队伍按钮未验证|未确认已返回单人|当前不是已确认访客|原神不在前台，已停止输入)$/.test(why))throw e;
 await guard();await focus(60000);
 status("中止本房并复核 · "+why);
 for(let i=0;i<5;i++){
  await pause(420);
  const b=scan();
  if(transition(b)&&transition(b)!=="正在入房"&&await hud("solo",60000))return;
  if(mode()==="solo"&&await hud("solo",3000))return;
  if(exitButton(b))return await leave(true);
  const p=panel(b);
  if(p){
   if(!p.blank)throw e;
   if(!same(p,await stablePanel()))continue;
   await closeChat();return await leave();
  }
  if(blankChatShell(b)){
   await pause(320);await focus();
   if(!blankChatShell(scan()))continue;
   keyPress("VK_ESCAPE");await pause(800);
   if(await hud("guest",3000))return await leave();
   continue;
  }
  if(has(b,/^当前队伍$|^点击输入$|^发送$/))continue;
  if(mode()==="guest"&&await hud("guest",3000))return await leave();
 }
 throw e;
}
function watchHud(watch){
 if(mode()!=="guest")return;
 const lines=scan().filter(v=>v.x<650&&v.y>795&&v.y<1020)
  .map(v=>norm(v.s)).filter(t=>t&&!/^(Enter|Lv[0-9]+|聊天|回车)$/i.test(t));
 const now=new Set(lines);
 if(watch.last){
  for(const t of lines){
   if(watch.last.has(t))continue;
   if(/队伍|1P|别采|别拿|停下|不要|等等|先停|不行|离开|别打|不用了|别挖/.test(t)||watch.pending?.has(t))watch.changed=true;
  }
  watch.pending=new Set(lines.filter(t=>!watch.last.has(t)));
 }
 if(!watch.last)watch.last=now;
}
async function runWatched(file,watch){
 let finished=false,error,value;
 const task=Promise.resolve(pathingScript.runFile(file)).then(v=>{value=v;finished=true},e=>{error=e;finished=true});
 while(!finished){
  await Promise.race([task,sleep(2300)]);
  if(finished)break;
  try{watchHud(watch)}catch(_){watch.changed=true}
 }
 if(error)throw error;
 return value;
}
function yieldHint(path){
 const v=Number(path.est);
 if(Number.isSafeInteger(v)&&v>0)return v;
 return job.item==="晶核"?2:1;
}
async function harvest(){
 let already=!!preview?.guest;await focus(45000);if(preview)await returnToHud();if(!await hud(already?"guest":"solo",15000))fail("请先关闭其他界面，回到单人游戏主界面");
 let n=Number.isInteger(preview?.count)&&Date.now()<preview.until?preview.count:await count(job.item);
 if(n===null)fail("启动前背包复核失败");
 state.count=n;status("已确认");
 while(n<job.n){
  if(!already){
   await guard();
   if(preview)preview.resume=null;
   for(let retry=0;;retry++){
    try{await join();break}
    catch(e){
     if(retry>=2||!/^(未识别联机列表|刷新后未识别|派蒙菜单未识别|原神不在前台)/.test(e.message))throw e;
     await focus(60000);await pause(1200);
     if(await hud("guest",3000))break;
     const b=scan();
     if(transition(b)==="正在入房"){await confirmGuest();break}
     if(blocked(b)||(!list(b)&&!paimon(b)&&!await hud("solo",5000)))throw e;
     status("重新识别联机入口");
    }
   }
  }
  let dirty=false;already=false;status("确认访客");
  try{
  let ack;
  try{ack=await permission()}
  catch(e){
   await guard();
   const event=transition(scan());
   if((event&&event!=="正在入房")||mode()==="solo"){
    if(preview)preview.resume=null;
    status(event||"已退出联机");
    if(!await hud("solo",60000))throw e;
    continue;
   }
   throw e;
  }
  if(ack){
   status("获得许可");
   const r=await planRoutes(n);
   if(!r.routes.length){await leave();fail("访客队伍不满足路线要求 "+Object.keys(r.blocked).join("、"))}
   const group=r.routes[0].group;
   const routes=r.routes.filter(x=>x.group===group);
   if(job.n-n<5)routes.sort((a,b)=>Math.abs((a.est||999)-(job.n-n))-Math.abs((b.est||999)-(job.n-n)));
   let lost=false,expected=0,watch={};
   watchHud(watch);
   for(const path of routes){
    if(!await hud("guest")){lost=true;break}
    watchHud(watch);
    if(watch.changed){
     if(!await checkPermission(ack,false)){ack=null;status("收到新消息，停止本房采集");break}
     watch={};watchHud(watch);
    }
    if(!/^[a-f0-9]{40}$/.test(path.id))fail("无效路线标识");
    await guard();
    await focus(45000);if(!await hud("guest",3000)){lost=true;break}await focus();if(!autoPick){dispatcher.AddTrigger(new RealtimeTimer("AutoPick"));autoPick=true}
    status("执行路线 "+(routes.indexOf(path)+1)+"/"+routes.length+" · "+path.name);
    let result;
    try{dirty=true;result=await runWatched("cache/"+path.id+".json",watch)}
    catch(e){
     await guard();
     if(/取消|取消任务|停止|cancel|abort/i.test(String(e)))throw e;
     result=false;status("路线异常，检查访客状态与背包");
    }
    finally{dispatcher.ClearAllTriggers();autoPick=false}
    await pause(1100);
    const event=transition(scan());
    if(event||!await hud("guest")){status(event||"访客状态丢失");lost=true;break}
    watchHud(watch);
    if(watch.changed){
     if(!await checkPermission(ack,false)){ack=null;status("收到新消息，停止本房采集");break}
     watch={};watchHud(watch);
    }
    if(result===false){status("路线未完成，退房复核");break}
    expected+=yieldHint(path);
    if(path===routes[routes.length-1])break;
    if(n+expected<job.n-5){
     status("本批预计约 "+expected+"，接近目标再复核");continue;
    }
    expected=0;
    const after=await count(job.item);
    if(after===null||after<n){status("访客读数异常，退房后复核");break;}
    dirty=false;n=after;state.count=n;status("背包复核");
    if(n>=job.n)break;
   }
   if(lost){
    if(!await hud("solo",60000))fail("联机中断，未确认单人");
   }else{
    if(ack&&await hud("guest"))await checkPermission(ack,true);
    await leave();
   }
  }else{status("未获得许可");await leave()}
  }catch(e){await recoverRoom(e)}
  if(preview)preview.resume=null;
  if(!dirty)continue;
  let final=await count(job.item);
  if((final===null||final<n)&&await hud("solo",6000)){
   status("重新核对单人背包");await pause(1200);final=await count(job.item);
  }
  if(final===null||final<n)fail("退房后背包数量异常，请人工核对");
  state.count=n=final;status("背包复核");
 }
}


function verifyStart(v){
 if(!preview||v.query!==preview.q||v.ticket!==preview.ticket||Date.now()>preview.until)fail("预览已经过期，请重新检查");
 armed=true;
}
function closeMask(){
 if(mask){try{htmlMask.close(mask)}catch(_){}mask=null}
}
async function nativePreview(){
 let cmd;
 try{cmd=await read("native.json")}catch(_){return false}
 if(!cmd||cmd.op!=="preview"||!(/^[a-f0-9]{32}$/.test(cmd.id))||Math.abs(Date.now()-cmd.at)>30000)return false;
 write("native.json",{id:cmd.id,op:"busy"});
 const output={id:cmd.id,sid,ticket:"",text:"",until:0};
 try{
  status("核对背包与队伍");
  const v=await build(cmd.query);
  output.text=v.text;
  if(preview){output.ticket=preview.ticket;output.until=preview.until}
 }catch(e){output.text=String(e.message||e).slice(0,140)}
 write("native-result.json",output);
 if(!preview)return true;
 status(job.item+" "+state.count+"/"+job.n+" · 缺 "+(job.n-state.count)+" · Y 开始 / N 取消");
 while(Date.now()<preview.until){
  await pause(240);
  const v=await read("native.json");
  if(v.id!==cmd.id||v.op==="closed"||v.op==="cancel")return true;
  if(v.op==="start"){
   verifyStart(v);write("native.json",{id:cmd.id,op:"consumed"});return true;
  }
 }
 return true;
}
async function configure(){
 if(await nativePreview())return;
 const defaults=typeof settings==="undefined"?{}:settings;
 const q=String(defaults.order||"").trim();
 if(defaults.windowMode!=="本地确认窗口"&&typeof htmlMask!=="undefined"){
  let connected=false;
  try{
   mask=htmlMask.show("panel.html");
   const start=Date.now();
   while(Date.now()-start<300000){
    await guard();
    if(!htmlMask.exists(mask)){if(connected)return;break}
    const raw=await htmlMask.receive(mask,450);
    if(!raw){if(!connected&&Date.now()-start>8500)break;continue}
    const m=JSON.parse(String(raw)),d=m.data||{};
    let reply={};
    if(m.url==="ready"){
     connected=true;htmlMask.setClickThrough(mask,false);reply={query:q,text:"输入材料名称和背包目标，点击预览。"};
     status("等待输入");
    }else if(m.url==="cancel")return;
    else if(m.url==="preview"&&connected){
     htmlMask.setClickThrough(mask,true);
     try{reply=await build(String(d.query).trim())}
     catch(e){reply={text:String(e.message||e).slice(0,140)}}
     finally{htmlMask.setClickThrough(mask,false)}
    }else if(m.url==="start"&&connected){verifyStart(d);return}
    htmlMask.respond(mask,m.requestId,JSON.stringify(reply));
   }
   if(connected)return;
  }catch(e){if(connected)throw e}
  finally{closeMask()}
 }
 if(!q)fail("内置窗口不可用，请在脚本设置填写任务并选择本地确认窗口");
 const v=await build(q);
 if(!v.ticket)fail(v.text);
 const res=await rpc("confirm",v);
 if(res.ok)verifyStart({ticket:v.ticket,query:q});
}
async function main(){
 let final="已取消";
 try{
  status("正在连接");
  secret=(await read("client.json")).key;
  await guard();
  if(!(await rpc("ping")).ok)fail("服务自检失败");
  tm=["solo","guest","soloBright","guestCore","hint"].map(x=>RecognitionObject.TemplateMatch(file.ReadImageMatSync(x+".png")));
  await configure();
  if(!armed){if(job&&state.count>=job.n)final="已达标，无需申请";else if(state.stage==="核对背包与队伍")final="预览未通过，请看上方原因";return;}
  await pause(950);await harvest();
  final="背包达标";
 }catch(e){
  final="已停止 "+String(e.message||e).split("\n")[0].slice(0,100);
 }finally{
  closeMask();
  state.done=true;status(final);
  try{if(secret)await rpc("release")}catch(_){}
 }
}
if(typeof module!=="undefined"&&module.exports&&typeof captureGameRegion==="undefined"){
 module.exports={panel,deliver,freshHost,echoed,transition,candidates,seen,count,permission,harvest,join,verifyStart,main};
}else (async function(){await main()})();
