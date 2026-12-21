import {createCore} from "./core.mjs";
import {_electron} from "playwright-core";
import assert from "node:assert/strict";
import path from "node:path";
const id=Date.now(),dir=path.resolve(".cache","desktop-test",String(id));
const c=createCore({dir,provider:{check:async()=>({ok:true,limits:[{windowDurationMins:300,usedPercent:80},{windowDurationMins:10080,usedPercent:81}],pools:[{name:"Gemini Models",windows:[{windowDurationMins:300,remaining:0},{windowDurationMins:10080,remaining:52}]}]})}});
const roomId=(await c.call("state")).rooms[0].id;
const members=[];
for(const provider of ["codex","google","antigravity"]){
 await c.call("account",{name:provider,provider});
 const account=(await c.call("state")).accounts.find(a=>a.provider===provider).id;
 members.push((await c.call("member",{name:provider,handle:provider,account})).id);
}
await c.call("room",{id:roomId,members});
await c.refreshQuotas();c.close();
const app=await _electron.launch({executablePath:path.resolve(process.argv[2]),args:["--parliament-test","--test-id="+id]});
try{
 const p=await app.firstWindow();p.setDefaultTimeout(7000);
 await p.locator(".composer").waitFor();
 const rows=p.locator(".person");
 await rows.filter({hasText:"codex"}).first().waitFor();
 assert.equal(await rows.locator(".quotaAvatar").count(),2);
 assert.equal(await rows.filter({hasText:"google"}).locator(".quotaAvatar").count(),0);
 assert.equal(await rows.locator(".quotaLow").count(),2);
 console.log(await rows.locator(".quotaAvatar").evaluateAll(ns=>ns.map(n=>n.title)));
 if(!(await p.locator(".dark").count())) await p.locator('[title="切换主题"]').evaluate(b=>b.click());
 const box=await p.locator(".details").first().boundingBox();
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].showInactive());
 await p.waitForTimeout(500);
 await p.screenshot({path:".cache/quota-panel.png",clip:box});
}finally{await app.evaluate(({app})=>app.exit()).catch(()=>{})}
