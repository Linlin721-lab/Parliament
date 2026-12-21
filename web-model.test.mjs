import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdirSync,mkdtempSync} from "node:fs";
import path from "node:path";
import {createCore} from "./core.mjs";
import {setImmediate as tick} from "node:timers/promises";
test("Gemini Web 成员独立默认模型、点名单次覆盖、重启和离线缓存",async t=>{
  mkdirSync(".cache",{recursive:true});
  const dir=mkdtempSync(path.resolve(".cache","web-model-"));
  const calls=[],resumes=[],uploads=[];
  const models=[{id:"he",name:"氦"},{id:"ne",name:"Neon"}];
  const provider={
    check:async()=>({ok:true}),
    listModels:async()=>models,
    run:async({account,resumeSessionId,images,webFiles})=>{uploads.push([...images,...webFiles].map(f=>f.name));resumes.push(resumeSessionId);calls.push(account.model);return {text:"测试回复"+calls.length,sessionId:resumeSessionId||"web-test-"+calls.length,usage:{}}}
  };
  let c=createCore({dir,provider});
  t.after(()=>c.close());
  const state=()=>c.call("state");
  await c.call("account",{name:"Web",provider:"geminiWeb"});
  const account=(await state()).accounts[0].id;
  await c.call("check",{id:account});
  await tick();
  assert.deepEqual((await state()).accounts[0].models,models);
  const ids=[];
  for(const m of models)ids.push((await c.call("member",{name:m.name,handle:m.id,model:m.id,account})).id);
  const roomId=(await state()).rooms[0].id;
  await c.call("room",{id:roomId,members:ids});
  for(const [handle,override] of [["he","ne"],["he"],["ne"]]){
    await c.call("send",{roomId,text:"@"+handle+" hi",overrides:override?{[ids[0]]:{model:override}}:{}});
    for(let i=0;i<25;i++){await tick();if(!(await state()).active.length)break}
  }
  assert.deepEqual(calls,["ne","he","ne"]);
  c.close();c=createCore({dir,provider});
  await c.call("send",{roomId,text:"@he 继续"});
  await tick();
  assert.deepEqual(resumes,["","web-test-1","","web-test-1"]);
  await c.call("resetSessions",{roomId,memberId:ids[0]});
  await c.call("send",{roomId,text:"@he 重新开始"});
  await tick();
  assert.equal(resumes[4],"");
  await c.call("send",{roomId,text:"@he 看附件",attachments:[
    {name:"test.png",body:"data:image/png;base64,iVBORw0KGgo="},
    {name:"demo.pdf",webUpload:true,body:"data:application/pdf;base64,JVBERg=="},
    {name:"private.pdf",body:"data:application/pdf;base64,JVBERg=="}
  ]});
  await tick();
  assert.deepEqual(uploads.at(-1),["test.png","demo.pdf"]);
  provider.listModels=async()=>{throw Error("offline")};
  await c.refreshModels();
  assert.deepEqual((await state()).accounts[0].models,models);
});
