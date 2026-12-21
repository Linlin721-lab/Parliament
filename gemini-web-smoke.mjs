import assert from "node:assert/strict";
import {chromium,_electron} from "playwright-core";
import {exchange} from "./gemini-web.mjs";
import path from "node:path";
const browser=await chromium.launch({channel:"msedge"});
try{
 const page=await browser.newPage();
 await page.route("**/*",route=>route.fulfill({contentType:"text/html; charset=utf-8",body:`<a hidden aria-label="Google Account">Hidden</a><button aria-label="Google Account">Fixture</button>
 <div role="textbox" class="ql-editor" style="white-space:pre-wrap" contenteditable="true"></div>
 <images-files-uploader><input type="file" multiple hidden onchange="for(const f of this.files) document.body.appendChild(document.createElement('file-preview')).textContent=f.name"></images-files-uploader>
 <button aria-label="发送" onclick="respond()">发送</button>
 <script>
 function respond(){
   const num=document.querySelectorAll("model-response").length;
   history.replaceState(null,"","/app/fixture123");
   const turn=document.body.appendChild(document.createElement("section"));
   turn.id="turn-"+num;
   const response=turn.appendChild(document.createElement("model-response"));
   if(num){setTimeout(()=>response.innerHTML="<message-content>第二轮</message-content>",700);return}
   response.innerHTML="<message-content><div class='markdown'>模拟</div></message-content>";
   const part=response.querySelector(".markdown");
   setTimeout(()=>part.textContent="模拟初稿",650);
   setTimeout(()=>part.textContent="模拟收发成功",1300);
 }
 </script>` }));
 await page.goto("https://gemini.google.com/app");
 const prompt="第一行\n\n第二行\n  const x=1;";
 const drafts=[];
 const {text,sessionId}=await exchange(page,{prompt,images:[{name:"test.png",mime:"image/png",base64:"iVBORw0KGgo="}],webFiles:[{name:"demo.pdf",mime:"application/pdf",base64:"JVBERg=="}],onDraft:t=>drafts.push(t),signal:AbortSignal.timeout(15000)});
 assert.deepEqual(await page.locator("file-preview").allInnerTexts(),["test.png","demo.pdf"]);
 assert.deepEqual(drafts,["模拟","模拟初稿","模拟收发成功"]);
 assert.equal(text,"模拟收发成功");
 assert.equal((await page.locator(".ql-editor").innerText()).replace(/\u00a0/g," ").replace(/\n{3,}/g,"\n\n"),prompt);
 assert.equal(sessionId,"fixture123");
 await page.locator(".ql-editor").fill("");
 const second=[];
 const follow=await exchange(page,{prompt:"继续",resumeSessionId:sessionId,onDraft:t=>second.push(t),signal:AbortSignal.timeout(15000)});
 assert.deepEqual(second,["第二轮"]);
 assert.equal(follow.sessionId,sessionId);
 assert.equal(follow.resumed,true);
 console.log("Mock Gemini Web streaming, rewrites and continuation passed");
}finally{await browser.close()}
const exe=process.argv[2];
const app=await _electron.launch({executablePath:exe&&path.resolve(exe),args:[...(exe?[]:["."]),"--parliament-test","--test-id="+Date.now()]});
try {
 const page=await app.firstWindow();
 const errors=[];page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(10000);
 const click=t=>page.getByText(t,{exact:true}).first().evaluate(b=>b.click());
 await page.locator('[title="账号管理"]').evaluate(b=>b.click());
 await click("添加账号");
 await page.locator("form select").first().selectOption("geminiWeb");
 await page.getByLabel("账号名称").fill("Gemini Web");
 assert.equal(await page.locator("input[type=password]").count(),0);
 await click("保存账号");
 await page.getByText("登录",{exact:true}).first().waitFor();
 const result=await page.evaluate(async()=>{
   const a=(await desk.call("state")).accounts[0];
   try{await desk.call("check",{id:a.id});return (await desk.call("state")).accounts[0].check.detail}catch(e){return e.message}
 });
 console.log(result.slice(0,200));
 assert.match(result,/未能确认 Gemini 登录/);
 assert.deepEqual(errors,[]);
 console.log("Isolated account UI + signed-out gate passed");
}finally{await app.evaluate(({app})=>app.exit()).catch(()=>{})}
