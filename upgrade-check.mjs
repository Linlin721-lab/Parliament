import {_electron} from 'playwright-core'
import assert from 'node:assert/strict'
import path from 'node:path'
if(!process.argv[2]||!/^\d+$/.test(process.argv[3]))throw Error('传入安装后的 exe 路径和旧版测试编号')
const app=await _electron.launch({executablePath:path.resolve(process.argv[2]),args:['--parliament-test','--test-id='+process.argv[3]],timeout:20000})
try {
 const page=await app.firstWindow()
 await page.locator('.composer').waitFor({timeout:12000})
 const s=await page.evaluate(()=>window.desk.call('state'))
 const member=s.members.find(v=>v.handle==='arch')
 assert.equal(member.name,'工程师')
 assert.deepEqual(s.messages[0].mentions,[member.id])
 assert.equal(s.accounts[0].hasKey,true)
 assert.equal(s.accounts[0].secret,undefined)
 assert.equal(await page.locator('.bubble .mention').innerText(),'@工程师')
 const v=await app.evaluate(({app})=>app.getVersion())
 console.log('upgrade profile verified',v)
}finally{await app.close()}
