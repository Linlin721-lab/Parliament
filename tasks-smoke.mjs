import {_electron} from "playwright-core";
import assert from "node:assert/strict";
import path from "node:path";
const id=Date.now();
const launch=()=>_electron.launch({executablePath:process.argv[2],args:[...(process.argv[2]?[]:["."]),"--parliament-test","--test-id="+id]});
let app=await launch();
try{
let p=await app.firstWindow();p.setDefaultTimeout(6000);
const box=p.locator(".composer textarea");
await box.fill("3 秒后提醒我 核对进度");
await p.getByText("安排",{exact:true}).click();
await p.getByText(/已安排提醒/).first().waitFor();
await p.getByText("查看任务",{exact:true}).first().click();
await p.getByText("取消定时",{exact:true}).waitFor();
await app.evaluate(({app})=>app.exit());
await new Promise(r=>setTimeout(r,3300));
app=await launch();
p=await app.firstWindow();p.setDefaultTimeout(6000);
await p.locator(".bubble").filter({hasText:"定时提醒"}).first().waitFor();
const {messages,tasks,calls}=await p.evaluate(()=>desk.call("state"));
assert.equal(messages.filter(m=>m.report==="定时提醒").length,1);
assert.equal(tasks[0].state,"已送达");assert.equal(calls.length,0);
await p.getByText("查看任务",{exact:true}).first().click();
await p.getByText("新建任务",{exact:true}).click();
await p.locator("select").filter({hasText:"定时执行"}).selectOption("reminder");
await p.locator("input[type=datetime-local]").waitFor();
console.log("desktop scheduled reminder / restart / board OK");
}finally{await app.evaluate(({app})=>app.exit()).catch(()=>{})}
