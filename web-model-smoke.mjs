import {createCore} from "./core.mjs";
import {_electron} from "playwright-core";
import assert from "node:assert/strict";
import path from "node:path";
const id=Date.now(),dir=path.resolve(".cache","desktop-test",String(id));
const c=createCore({dir,provider:{check:async()=>({ok:true}),listModels:async()=>[{id:"he",name:"氦"},{id:"ne",name:"Neon"}]}});
const state=()=>c.call("state");
const roomId=(await state()).rooms[0].id;
await c.call("account",{name:"Web",provider:"geminiWeb"});
const account=(await state()).accounts[0].id;
await c.call("check",{id:account});
await new Promise(r=>setImmediate(r));
const m=await c.call("member",{name:"测试甲",handle:"fixture",model:"he",account});
await c.call("room",{id:roomId,members:[m.id]});c.close();
const app=await _electron.launch({executablePath:path.resolve(process.argv[2]),args:["--parliament-test","--test-id="+id]});
try{
 const p=await app.firstWindow();p.setDefaultTimeout(6000);
 await p.locator(".composer textarea").first().fill("@fixture ");
 const select=p.locator('[aria-label="fixture 模型"]');
 await select.selectOption("ne");
 assert.equal(await select.inputValue(),"ne");
 await p.locator(".person").filter({hasText:"fixture"}).first().evaluate(e=>e.click());
 await p.getByText("编辑资料",{exact:true}).first().evaluate(e=>e.click());
 const field=p.getByLabel("模型（留空继承）");
 assert.equal(await field.inputValue(),"he");
 console.log("member & mention",await field.locator("option").allInnerTexts(),await select.inputValue());
}finally{await app.evaluate(({app})=>app.exit()).catch(()=>{})}
