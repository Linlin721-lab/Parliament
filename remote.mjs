import https from "node:https";
import { networkInterfaces } from "node:os";
import { X509Certificate, randomBytes, randomInt } from "node:crypto";
import selfsigned from "selfsigned";

const privateIP = (ip) =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const secret = () => randomBytes(32).toString("base64url");
export async function startRemote(core, roomId) {
  if (
    !roomId ||
    !(await core.call("state", { roomId, limit: 1 })).rooms.some(
      (r) => r.id === roomId,
    )
  )
    throw Error("请选择群聊");
  const lan = Object.entries(networkInterfaces())
    .flatMap(([name, items]) =>
      items
        .filter(
          (i) => i.family === "IPv4" && !i.internal && privateIP(i.address),
        )
        .map((i) => ({
          ...i,
          virtual: /virtual|vpn|vethernet|docker|vmware|tun/i.test(name),
        })),
    )
    .sort((a, b) => Number(a.virtual) - Number(b.virtual))[0];
  if (!lan) throw Error("未找到局域网 IPv4 地址");
  const ip = lan.address,
    expires = Date.now() + 30 * 60_000;
  const { cert, private: key } = await selfsigned.generate(
    [{ name: "commonName", value: ip }],
    {
      keySize: 2048,
      algorithm: "sha256",
      notAfterDate: new Date(expires),
      extensions: [
        { name: "basicConstraints", cA: false },
        { name: "subjectAltName", altNames: [{ type: 7, ip }] },
      ],
    },
  );
  const code = String(randomInt(1e10)).padStart(10, "0");
  let token,
    peer,
    closed = false,
    tries = 5,
    url,
    timer;
  const pairBy = Date.now() + 3 * 60_000;
  const server = https.createServer(
    {
      cert,
      key,
      minVersion: "TLSv1.2",
      requestTimeout: 10000,
      headersTimeout: 10000,
      maxHeaderSize: 8192,
    },
    async (req, res) => {
      const reply = (status, data = {}) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(data));
      };
      const addr = req.socket.remoteAddress;
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      try {
        if (
          closed ||
          Date.now() >= expires ||
          !privateIP(addr) ||
          "https://" + req.headers.host !== url
        )
          return reply(403);
        if (req.method === "GET" && req.url === "/") {
          const nonce = secret();
          res.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy":
              "default-src 'none'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; style-src 'nonce-" +
              nonce +
              "'; script-src 'nonce-" +
              nonce +
              "'",
          });
          return res.end(page.replaceAll("NONCE", nonce));
        }
        if (
          req.method !== "POST" ||
          req.url !== "/control" ||
          req.headers.origin !== url ||
          req.headers["content-type"] !== "application/json"
        )
          return reply(403);
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          if ((size += chunk.length) > 16384) return reply(413);
          chunks.push(chunk);
        }
        const p = JSON.parse(Buffer.concat(chunks).toString());
        if (closed || Date.now() >= expires) return reply(403);
        if (p.action === "pair") {
          if (token || Date.now() >= pairBy || tries-- <= 0 || p.code !== code)
            return reply(403);
          token = secret();
          peer = addr;
          return reply(200, { token, expires });
        }
        if (
          !token ||
          peer !== addr ||
          req.headers.authorization !== "Bearer " + token
        )
          return reply(403);
        if (p.action === "state") {
          const s = await core.call("state", { roomId, limit: 50 }),
            r = s.rooms.find((r) => r.id === roomId);
          const scoped = (items) => items.filter((v) => v.roomId === roomId);
          return reply(200, {
            name: r.name,
            paused: !!r.paused,
            people: s.members
              .filter(
                (m) =>
                  !m.deleted && (m.id === "me" || r.members.includes(m.id)),
              )
              .map(({ id, name, handle }) => ({ id, name, handle })),
            messages: scoped(s.messages).map(
              ({ author, text, time, revoked }) => ({
                author,
                text: revoked ? "消息已撤回" : text,
                time,
              }),
            ),
            tasks: scoped(s.tasks).map(({ owner, title, state, progress }) => ({
              owner,
              title,
              state,
              progress,
            })),
            running: scoped(s.active).map(({ id, status }) => ({ id, status })),
          });
        }
        if (p.action === "pending") {
          const items = await core.call("files.history", { roomId });
          return reply(
            200,
            items
              .filter((i) => i.state === "pending")
              .map(({ id, path, author, note }) => ({
                id,
                path,
                author,
                note,
              })),
          );
        }
        if (
          ["diff", "approve", "reject"].includes(p.action) &&
          typeof p.id === "string"
        ) {
          const item = await core.call("files.diff", { roomId, id: p.id });
          if (item.state !== "pending" || closed || Date.now() >= expires)
            return reply(409);
          if (p.action === "diff")
            return reply(200, {
              path: item.path,
              changes: item.changes,
              removed: item.removed,
              added: item.added,
              folder: item.root.split(/[\\/]/).filter(Boolean).at(-1),
            });
          await core.call("files." + p.action, { roomId, id: p.id });
        } else if (
          p.action === "send" &&
          typeof p.text === "string" &&
          p.text.trim() &&
          p.text.length <= 4000
        )
          await core.call("send", { roomId, text: p.text });
        else if (p.action === "stop") await core.call("stop", { roomId });
        else if (p.action === "pause" && typeof p.paused === "boolean")
          await core.call("pause", { roomId, paused: p.paused });
        else return reply(403);
        reply(200);
      } catch {
        reply(400);
      }
    },
  );
  server.maxConnections = 16;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, ip, resolve);
  });
  url = "https://" + ip + ":" + server.address().port;
  function close() {
    if (closed) return;
    closed = true;
    token = null;
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
  timer = setTimeout(close, expires - Date.now());
  return {
    url,
    code,
    fingerprint: new X509Certificate(cert).fingerprint256,
    close,
  };
}

const page = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>议会 · 手机端</title>
<style nonce="NONCE">
*{box-sizing:border-box}body{margin:auto;max-width:680px;font:16px/1.6 system-ui;color:#1c2536;background:#f6f8fb;padding:12px}h1{font-size:20px;margin:4px 0}
button,input,textarea{font:inherit;border:1px solid #d9dfe9;background:white;border-radius:9px;padding:8px;margin:2px;color:inherit}textarea{width:98%}
button{cursor:pointer}.primary{background:#275bea;color:white;border-color:#275bea}.danger,#error{color:#bf2933}
section,article,details{background:white;border-radius:12px;padding:12px;margin:10px 0;overflow-wrap:anywhere}
header{position:sticky;top:0;background:#f6f8fb;padding-bottom:6px;border-bottom:1px solid #dce3ef}
small{display:block;color:#53647e}pre{font:14px/1.5 monospace;margin:0;white-space:pre-wrap}p{white-space:pre-wrap;margin:4px 0}
.added{background:#dff9e6}.removed{background:#ffe0e3}nav{display:flex;overflow:auto}nav button{white-space:nowrap}
#chat{max-height:45dvh;overflow:auto}#chat article.mine{background:#e1ebff;margin-left:10%}
</style>
<section id="pair"><h1>议会 · 局域网配对</h1><p>请在浏览器的证书详情中核对电脑显示的 SHA-256 指纹。配对后可操作当前群及审批文件。</p>
<label><input id="check" type="checkbox">已核对完整证书指纹</label><br>
<input id="code" inputmode="numeric" type="password" autocomplete="off" maxlength="10" placeholder="10 位配对码"><button class="primary" id="join">连接</button></section>
<div id="error" role="alert"></div>
<main hidden id="main"><header><h1 id="title"></h1><small id="expires"></small>
<button id="pause"></button><button id="stop" class="danger">停止本群</button><button id="refresh">刷新</button><small id="busy"></small></header>
<div id="chat"></div><nav id="people"></nav>
<textarea rows="2" maxlength="4000" id="text" placeholder="发送消息会中止当前轮次"></textarea><button class="primary" id="send">发送</button>
<details open><summary>任务进度</summary><div id="tasks"></div></details>
<details><summary>文件审批</summary><button id="pending">查看待审提案</button><div id="files"></div></details></main>
<script nonce="NONCE">
const $=id=>document.getElementById(id)
let token='',paused=false,names={},until=0
function el(parent,tag,text,cls=''){const n=document.createElement(tag);n.textContent=text;n.className=cls;parent.append(n);return n}
function handle(btn,fn){btn.onclick=async()=>{btn.disabled=true;$('error').textContent='';try{await fn()}catch(e){$('error').textContent=e.message}finally{btn.disabled=false}}}
async function api(action,data={}){
 let r
 try{r=await fetch('/control',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({action,...data})})}catch{throw Error('连接已断开，请检查电脑端服务')}
 if(!r.ok)throw Error(r.status===403?'配对失败或授权已失效，请在电脑端重新开启':'操作未完成，请刷新并检查电脑端状态')
 return r.json()
}
async function refresh(){
 const s=await api('state')
 names=Object.fromEntries(s.people.map(m=>[m.id,m.name]))
 $('title').textContent=s.name
 paused=s.paused;$('pause').textContent=paused?'恢复调度':'暂停后续调度'
 $('busy').textContent=s.running.map(x=>names[x.id]+' · '+x.status).join(' / ')||'当前没有运行中的成员'
 const chat=$('chat'),bottom=chat.scrollHeight-chat.scrollTop-chat.clientHeight<40
 chat.replaceChildren();$('people').replaceChildren();$('tasks').replaceChildren()
 for(const m of s.messages){const a=el(chat,'article','',m.author==='me'?'mine':'');el(a,'small',(names[m.author]||'已离群')+' · '+new Date(m.time).toLocaleTimeString());el(a,'p',m.text.replace(/@\\[([a-z0-9-]+)\\]/gi,(raw,id)=>names[id]?'@'+names[id]:raw))}
 if(bottom)chat.scrollTop=chat.scrollHeight
 for(const m of s.people.filter(m=>m.id!=='me'))handle(el($('people'),'button','@'+m.name+' · '+m.handle),()=>{$('text').value+=' @['+m.id+'] ';$('text').focus()})
 if(!s.tasks.length)el($('tasks'),'small','暂无任务')
 for(const t of s.tasks){el($('tasks'),'p',t.title);el($('tasks'),'small',[names[t.owner]||'未指派',t.state,t.progress==null?'':t.progress+'%'].join(' '))}
}
async function pending(){
 const items=await api('pending'),files=$('files');files.replaceChildren()
 if(!items.length)el(files,'small','暂无待审提案')
 for(const i of items){
 const box=el(files,'article','')
 el(box,'small',(names[i.author]||'管理员')+' · '+i.note)
 handle(el(box,'button','查看 '+i.path),async()=>{
 const d=await api('diff',{id:i.id}),path=d.folder+' / '+d.path
 box.replaceChildren();el(box,'strong',(d.removed?'删除 ':d.added?'新建 ':'修改 ')+path)
 for(const c of d.changes)el(box,'pre',(c.added?'+ ':c.removed?'- ':'  ')+c.value,c.added?'added':c.removed?'removed':'')
 for(const [op,label] of [['approve','批准并写入'],['reject','拒绝']])handle(el(box,'button',label,op==='approve'?'danger':''),async()=>{if(confirm(label+' '+path+'？')){await api(op,{id:i.id});await pending()}})
 })
 }
}
handle($('join'),async()=>{
 if(!$('check').checked)throw Error('请先核对证书指纹')
 const p=await api('pair',{code:$('code').value});$('code').value='';token=p.token;until=p.expires
 $('pair').hidden=true;$('main').hidden=false;$('expires').textContent='本群授权截至 '+new Date(until).toLocaleTimeString()
 setTimeout(()=>location.reload(),Math.max(0,until-Date.now()))
 await refresh()
})
handle($('send'),async()=>{const text=$('text').value;if(!text.trim())return;await api('send',{text});if($('text').value===text)$('text').value='';await refresh();$('chat').scrollTop=$('chat').scrollHeight})
handle($('pause'),async()=>{await api('pause',{paused:!paused});await refresh()})
handle($('stop'),async()=>{await api('stop');await refresh()})
handle($('refresh'),refresh);handle($('pending'),pending)
setInterval(async()=>{if(token&&!document.hidden)try{await refresh()}catch(e){$('error').textContent=e.message}},5000)
</script></html>`;
