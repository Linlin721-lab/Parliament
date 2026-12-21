import path from "node:path";
import fs from "node:fs";
import {spawn} from "node:child_process";
import {setTimeout as sleep} from "node:timers/promises";

const url = "https://gemini.google.com/app";
const queues = new Map();
const editorSelector = 'rich-textarea [contenteditable=true][role=textbox]:visible, .ql-editor[contenteditable=true][role=textbox]:visible';
const userSelector = '[aria-label*="Google Account"],[aria-label*="Google 帐号"],[aria-label*="Google 账号"],[aria-label*="Google 帳戶"],[aria-label*="Google アカウント"],a[href*="accounts.google.com/SignOutOptions"]';
const sendSelector = 'button[aria-label="发送"]:visible, button[aria-label="发送消息"]:visible, button[aria-label="Send"]:visible,button[aria-label="Send message"]:visible,button.send-button:visible';
const answerSelector = 'model-response message-content:visible, model-response .markdown:visible';
const stopSelector = 'button[aria-label*="停止"]:visible,button[aria-label*="Stop"]:visible,button.stop-button:visible';

function profileDir(home) {
  const dir=path.join(home,"gemini-web");
  fs.mkdirSync(dir,{recursive:true});
  if(fs.realpathSync.native(dir).toLowerCase()!==path.resolve(dir).toLowerCase()) throw Error("网页账号目录不允许重定向");
  return dir;
}
async function login(dir){
  const exe=[process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA]
    .filter(Boolean).map(root=>path.join(root,"Microsoft","Edge","Application","msedge.exe")).find(f=>fs.existsSync(f));
  if(!exe) throw Error("请先安装 Microsoft Edge");
  await new Promise((resolve,reject)=>{
    const child=spawn(exe,["--user-data-dir="+dir,"--no-first-run","--no-default-browser-check","--disable-background-mode","--new-window",url],{stdio:"ignore",detached:true});
    child.once("error",()=>reject(Error("无法打开 Edge 登录窗口")));
    child.once("spawn",()=>{child.unref();resolve()});
  });
  return {ok:false,detail:"请在独立 Edge 中登录 Gemini，关闭该窗口，再点「检测」。"};
}


const menuButton = '[data-test-id="bard-mode-menu-button"]:visible';
const modeRows = '[data-test-id^="bard-mode-option-"][data-mode-id]:visible';

export async function webModes(page, requested, signal) {
  const button = page.locator(menuButton).first();
  signal.throwIfAborted();
  await button.click({timeout:8000});
  const rows = page.locator(modeRows);
  await rows.first().waitFor({timeout:6000});
  const options = await rows.evaluateAll(nodes=>nodes.flatMap(n=>{
    const id=n.getAttribute("data-mode-id");
    const name=n.innerText.split(/\r?\n/).map(t=>t.trim()).filter(Boolean).at(-1);
    if(!/^[a-zA-Z0-9_.-]{1,160}$/.test(id) || /upsell|upgrade/i.test(id+" "+n.getAttribute("data-test-id")) ||
      n.matches('[disabled],[aria-disabled="true"]') || !name) return [];
    return [{id,name}];
  }));
  if(!options.length) throw Error("Gemini 网页未找到可用模型，请检查登录或刷新列表");
  if(!requested) {
    await page.keyboard.press("Escape");
    return options;
  }
  const target=options.find(x=>x.id===requested);
  if(!target) throw Error("Gemini 网页未提供指定模型，请刷新列表并重新选择，已取消发送");
  const item=page.locator('[data-test-id="bard-mode-option-'+target.id+'"][data-mode-id="'+target.id+'"]:visible');
  signal.throwIfAborted();
  if(await item.getAttribute("aria-checked",{timeout:3000})==="true") await page.keyboard.press("Escape");
  else await item.click({timeout:5000});
  await rows.first().waitFor({state:"hidden",timeout:5000});
  await page.waitForFunction(({selector,name})=>Array.from(document.querySelectorAll(selector)).some(n=>n.offsetWidth && n.innerText.trim()===name),
    {selector:'[data-test-id="bard-mode-menu-button"]',name:target.name},{timeout:6000})
    .catch(()=>{throw Error("Gemini 网页未确认切换至 "+target.name+"，已取消发送")});
  return target;
}

function conversationId(page) {
  const location = new URL(page.url());
  if(location.origin !== "https://gemini.google.com") return "";
  return location.pathname.match(/^\/(?:u\/\d+\/)?app\/([a-zA-Z0-9_-]{6,128})\/?$/)?.[1] || "";
}

async function upload(page, files, signal) {
  const input=page.locator('images-files-uploader input[type=file][multiple],uploader input[type=file][multiple]:not([accept="image/*,video/*"])').first();
  const payload=files.map(f=>({
    name:path.basename(f.name||"attachment").replace(/[\x00-\x1f<>:"|?*]/g,"_"),
    mimeType:f.mime,buffer:Buffer.from(f.base64,"base64")
  }));
  if(payload.length>10 || payload.reduce((sum,f)=>sum+f.buffer.length,0)>10*1024*1024)
    throw Error("Gemini Web 每次最多上传 10 个文件，合计不超过 10 MB");
  signal.throwIfAborted();
  try {
    await input.setInputFiles(payload,{timeout:8000});
    await page.waitForFunction(names=>{
      const shown=s=>[...document.querySelectorAll(s)].filter(n=>n.getClientRects().length);
      if(shown('mat-progress-spinner,[role=progressbar],.uploading').length) return false;
      const chips=shown('file-preview,uploaded-file,attachment-chip,upload-file-preview,[data-test-id*="remove-file"],[data-test-id*="remove-attachment"],[aria-label*="移除文件"],[aria-label*="Remove file"]');
      if(chips.length>=names.length) return true;
      const elements=shown('input-area-v2, input-area, .input-area-container, .upload-preview-container, .file-preview, .attachment-preview');
      return names.every(name=>elements.some(n=>n.innerText.includes(name) ||
        [...n.querySelectorAll('[alt],[title],[aria-label]')].some(a=>[a.alt,a.title,a.ariaLabel].some(v=>v?.includes(name)))));
    },payload.map(f=>f.name),{timeout:60000,polling:250});
  } catch {
    throw Error("Gemini Web 未确认附件上传，请检查格式、大小或网络。未发送本轮指令");
  }
}
export async function exchange(page,{prompt,signal,onStatus,onDraft,account,modelsOnly,resumeSessionId,images=[],webFiles=[]}){
  const editor=page.locator(editorSelector).first();
  await editor.waitFor({timeout:20000}).catch(()=>{throw Error("未找到 Gemini 输入框，请检查网络或在登录窗口处理网页提示")});
  await page.locator(userSelector).filter({visible:true}).first().waitFor({state:"visible",timeout:10000}).catch(()=>{throw Error("未能确认 Gemini 登录，请点「登录」完成验证并关闭窗口后再检测")});
  if(new URL(page.url()).origin!=="https://gemini.google.com") throw Error("网页地址异常");
  if(modelsOnly) return webModes(page,null,signal);
  if(!prompt) return {ok:true,detail:"Gemini 网页已登录 · 支持模型选择 · 额度未知"};
  if (resumeSessionId) {
    await page.locator(answerSelector).last().waitFor({timeout:15000})
      .catch(()=>{throw Error("Gemini 原对话无法加载，请在记忆面板重置该成员会话后再试")});
    if(conversationId(page)!==resumeSessionId) throw Error("Gemini 原对话已变化，已取消发送");
  } else if(await page.locator("model-response").count()) throw Error("网页未进入空白对话，已取消发送");
  if((await editor.innerText()).trim() || await page.locator(stopSelector).count()) throw Error("Gemini 网页有草稿或正在回复，已取消发送");
  signal.throwIfAborted();
  const selected=account?.model ? await webModes(page,account.model,signal) : null;
  signal.throwIfAborted();
  if(images.length || webFiles.length) {
    onStatus?.("正在上传 Gemini 网页附件");
    await upload(page,[...images,...webFiles],signal);
    signal.throwIfAborted();
  }
  await editor.fill(prompt,{timeout:8000});
  const send=page.locator(sendSelector).first();
  await send.waitFor({timeout:8000});
  const compact=s=>s.replace(/\s+/g,"");
  if(compact(await editor.innerText())!==compact(prompt)) throw Error("网页未完整接收提示词，已取消发送");
  signal.throwIfAborted();
  if(new URL(page.url()).origin!=="https://gemini.google.com") throw Error("网页地址异常");
  if(selected && (await page.locator(menuButton).first().innerText({timeout:3000})).trim()!==selected.name) throw Error("Gemini 网页模型已变化，已取消发送");
  signal.throwIfAborted();
  if(resumeSessionId && conversationId(page)!==resumeSessionId) throw Error("Gemini 对话已切换，已取消发送");
  const previous = await page.locator("model-response").evaluateAll(nodes => nodes.map(n=>n.parentElement?.id || ""));
  await send.click({timeout:images.length || webFiles.length ? 60000 : 8000});
  onStatus?.("Gemini 网页正在回复");
  const start=Date.now();
  let last="",changed=start;
  while(Date.now()-start<300000){
    await sleep(150,undefined,{signal});
    // Gemini can replace previously formatted paragraphs during generation.
    // Read one coherent snapshot and ignore transient unmounts.
    const text = await page.locator(answerSelector).evaluateAll((nodes, old) => {
      const response = nodes.at(-1)?.closest("model-response");
      if (!response) return "";
      const turnId = response.parentElement?.id;
      if (turnId && old.includes(turnId)) return "";
      if (!turnId && document.querySelectorAll("model-response").length <= old.length) return "";
      const parts = nodes.filter(n => n.closest("model-response") === response);
      return parts.filter(n => !parts.some(parent => parent !== n && parent.contains(n)))
        .map(n => n.innerText.trim()).filter(Boolean).join("\n\n");
    },previous);
    signal.throwIfAborted();
    if (text && text !== last) {
      last = text;
      changed = Date.now();
      onDraft?.(text);
    }
    if(text && Date.now()-changed>=3500 && !await page.locator(stopSelector).count()){
      return {text,sessionId:conversationId(page),resumed:!!resumeSessionId,usage:{input:null,output:null,cached:null,write:null}};
    }
    if(!text && Date.now()-start>8000 && await page.locator('[role=alert],.error-message').filter({hasText:/limit|quota|出错|重试|上限|限额|稍后再试/i}).count())
      throw Error("Gemini 网页提示额度或请求异常，请打开登录窗口检查");
  }
  throw Error("Gemini 网页回复超时，可能已发送，请先检查网页记录");
}

export async function webRequest(opts,action){
  const {home,signal}=opts;
  const previous=queues.get(home);
  const task=(async()=>{
    if(previous){opts.onStatus?.("等待同一 Gemini 网页账号");await previous.catch(()=>{})}
    signal.throwIfAborted();
    const dir=profileDir(home);
    if(action==="login") return login(dir);
    if(action==="run" && !opts.account.check?.ok) throw Error("请先在账号管理中登录并检测 Gemini Web");
    const {chromium}=await import("playwright-core");
    let context;
    try{
      context=await chromium.launchPersistentContext(dir,{channel:"msedge",headless:true,timeout:20000,args:["--disable-background-mode"]});
    }catch{throw Error("无法启动 Edge，请关闭此账号的独立登录窗口，再点检测")}
    const close=()=>context.close().catch(()=>{});
    signal.addEventListener("abort",close,{once:true});
    try{
      signal.throwIfAborted();
      const page=await context.newPage();
      const prior=action==="run" ? opts.resumeSessionId : "";
      if(prior && !/^[a-zA-Z0-9_-]{6,128}$/.test(prior))throw Error("Gemini 会话编号无效，请重置该成员会话");
      await page.goto(prior ? url+"/"+prior : url,{waitUntil:"domcontentloaded",timeout:30000}).catch(()=>{throw Error("无法打开 Gemini 网页，请检查网络连接")});
      return await exchange(page,{...opts,modelsOnly:action==="models",prompt:action==="run"?opts.prompt:null});
    }catch(e){
      if(signal.aborted)throw Error("Gemini Web 已停止或超时");
      if(/^(网页|未能|未找到|Gemini |无法打开)/.test(e.message))throw e;
      throw Error("Gemini 网页操作失败，请检查网页对话记录后再试");
    }finally{signal.removeEventListener("abort",close);await close()}
  })();
  queues.set(home,task);
  try{return await task}finally{if(queues.get(home)===task)queues.delete(home)}
}
