// Run with the manual browser-check workflow. No personal data or external services.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
const server = await preview({preview:{host:'127.0.0.1',port:4173,strictPort:true}})
let browser
try {
  browser = await chromium.launch({channel:'chrome'})
  await mkdir('checks',{recursive:true})
  for(const width of [360,1280]) {
    const page=await browser.newPage({viewport:{width,height:840},locale:'ko-KR'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(15000)
    await page.goto('http://127.0.0.1:4173/')
    const click=async name=>page.getByRole('button',{name,exact:true}).click()
    const shot=async name=>page.screenshot({path:'checks/'+name+'-'+width+'.png',fullPage:true})
    await shot('start')
    await page.getByLabel('생년월일').fill('1975-11-01')
    await page.getByLabel('임용일').fill('2005-03-01')
    await page.getByLabel('퇴직 예정일').fill('2038-08-31')
    await click('다음')
    await page.getByLabel(/공단 예상연금/).fill('200')
    await click('다음')
    await page.getByLabel('연금저축 잔액').fill('1500')
    await page.getByLabel('IRP 잔액').fill('500')
    await page.getByLabel(/두 계좌/).fill('50')
    await click('다음')
    await page.getByLabel(/월 목표 생활비/).fill('300')
    await click('내 계획 보기')
    await page.locator('.dashboard').waitFor()
    const home=await page.locator('.dashboard').innerText()
    assert.match(home,/2038년, 만 62세/)
    assert.match(home,/2,000만/)
    assert.doesNotMatch(home,/NaN|Infinity/)
    await shot('home')
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'홈 가로 넘침')
    await page.reload()
    await page.locator('.dashboard').waitFor()
    for(const [i,name] of ['내 자산','은퇴 설계','진단','홈'].entries()) {
      await click(name)
      await page.locator('[aria-current="page"]').filter({hasText:name}).waitFor()
      assert.doesNotMatch(await page.locator('body').innerText(),/NaN|Infinity/)
      await shot('tab'+i)
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{
  await browser?.close()
  server.httpServer.close()
}
