const vm=require("vm"),fs=require("fs"),assert=require("assert/strict");
async function test(op,ticket,query){
 const id="a".repeat(32),ctx={module:{exports:{}},log:{info(){}},file:{WriteTextSync(){}}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync("script/main.js","utf8"),ctx);
 ctx.read=async()=>({id,op:"preview",at:Date.now(),query:"晶核 116"});
 ctx.build=async()=>{vm.runInContext('job={item:"晶核",n:116};preview={q:"晶核 116",count:59,ticket:"this",until:Date.now()+3000}',ctx);return {text:"preview"}};
 ctx.pause=async()=>{ctx.read=async()=>({id,op,ticket,query})};
 await ctx.nativePreview();return vm.runInContext('armed',ctx);
}
(async()=>{
 assert.equal(await test("start","this","晶核 116"),true);
 assert.equal(await test("cancel","this","晶核 116"),false);
 await assert.rejects(test("start","old","晶核 116"));
 await assert.rejects(test("start","this","晶核 117"));
 console.log("start, cancel, stale ticket, changed target OK")
})();