import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {parseDeepSeek,estimateCallCost,supportsVision,lookupModelPricing} from "./pricing.mjs";
import {inspectWorkspaceChanges,buildVerifyPrompt} from "./verify.mjs";
import {parseVerifyCommand} from "./orders.mjs";
test("视觉覆盖与未知模型不套用其他模型价格",()=>{
 assert.equal(supportsVision({provider:"google",vision:"no"}),false);
 assert.equal(supportsVision({provider:"custom",vision:"yes"}),true);
 assert.equal(supportsVision({provider:"deepseek",model:"deepseek-flash"}),true);
 assert.equal(lookupModelPricing("unknown","google"),null);
 assert.equal(estimateCallCost({input:1000000,cached:500000,output:1000000},{input:2,cache:1,output:8}),9.5);
});
test("定价表变更时拒绝错列",()=>{
 const html="<table>deepseek-a deepseek-b BASE URL 缓存命中 高峰时段 1元 2元 缓存未命中 高峰时段 3元 4元 百万tokens输出 高峰时段 5元 6元</table>";
 assert.equal(parseDeepSeek(html)["deepseek-b"].output,6);
 assert.deepEqual(parseDeepSeek(html.replace("5元","")),{});
});
test("验收脚本和视觉待复核",()=>{
 assert.equal(parseVerifyCommand("/verify 说明").note,"说明");
 assert.match(buildVerifyPrompt({hasImages:true,allowAutoTest:true}),/自动化验收脚本/);
 assert.match(buildVerifyPrompt({hasImages:true,allowAutoTest:false}),/视觉待人工/);
});
test("限定绑定子目录，按方案名筛选，排除凭据与锁文件",{skip:process.platform!=="win32"},()=>{
 const dir=fs.mkdtempSync(path.resolve("verify-fixture-")),root=path.join(dir,"project"),data=path.join(dir,"data");
 const git=(...args)=>execFileSync("git",args,{cwd:dir,windowsHide:true});
 try{
 fs.mkdirSync(path.join(root,"docs/plans"),{recursive:true});
 for(const f of ["plan-1.md","README.md"])fs.writeFileSync(path.join(root,"docs/plans",f),"PLAN");
 assert.equal(inspectWorkspaceChanges([root],data).plans.length,1);
 git("init","-q");
 for(const f of ["outside","project/.env","project/clock.js","project/package-lock.json"])fs.writeFileSync(path.join(dir,f),"one");
 git("add","-f",".");git("-c","user.name=Fixture","-c","user.email=test@example.invalid","commit","-qm","init");
 for(const f of ["outside","project/.env","project/clock.js","project/package-lock.json","project/new.txt"])fs.writeFileSync(path.join(dir,f),"two");
 const x=inspectWorkspaceChanges([root],data);
 assert.match(x.status,/new.txt/);assert.doesNotMatch(x.status,/outside/);
 assert.match(x.diff,/clock.js/);assert.doesNotMatch(x.diff,/outside|\.env|package-lock/);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
