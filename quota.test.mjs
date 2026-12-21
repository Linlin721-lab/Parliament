import test from "node:test";
import assert from "node:assert/strict";
import {agyPools,avatarQuota} from "./quota.mjs";
import {createCore} from "./core.mjs";
import {mkdtempSync,mkdirSync} from "node:fs";
import path from "node:path";
const time=Date.now();
const limits=[{windowDurationMins:300,usedPercent:80},{windowDurationMins:10080,usedPercent:81}];
test("仅订阅账号，严格小于20%才报警，过期不显示",()=>{
  const a={provider:"codex",quota:{time,limits}};
  assert.deepEqual(avatarQuota(a).windows.map(w=>w.low),[false,true]);
  for(const provider of ["google","custom","deepseek"])assert.equal(avatarQuota({...a,provider},"gemini"),null);
  assert.equal(avatarQuota(a,"",time+16*60000),null);
});
test("Antigravity 依模型切换额度池，零值保留",()=>{
  const pools=agyPools(["Gemini Models","Claude and GPT models"].map((name,i)=>({name,buckets:[{window:"5h",remaining_fraction:i},{window:"weekly",remaining_fraction:0.2}]})));
  const a={provider:"antigravity",quota:{time,pools}};
  assert.deepEqual(avatarQuota(a,"gemini-4").windows.map(w=>w.value),[0,20]);
  assert.equal(avatarQuota(a,"claude-sonnet").windows[0].value,100);
});
test("按账号刷新，不调用 API 账号，不覆盖登录检测",async()=>{
  mkdirSync(".cache",{recursive:true});
  let hits=0;
  const core=createCore({dir:mkdtempSync(path.resolve(".cache","quota-")),provider:{check:async()=>{hits++;return {ok:true,limits}}}});
  try{
    for(const provider of ["google","codex","deepseek"])await core.call("account",{provider,name:provider});
    await Promise.all([core.refreshQuotas(),core.refreshQuotas()]);
    assert.equal(hits,1);
    const a=(await core.call("state")).accounts.find(a=>a.provider==="codex");
    assert.equal(avatarQuota(a).windows[0].value,20);
    assert.ok(!a.check);
  }finally{core.close()}
});
