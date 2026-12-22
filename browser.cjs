const {chromium} = require('playwright')
const assert = require('node:assert/strict')

async function check() {
  const browser = await chromium.launch({channel:'chrome'})
  try {
    for (const width of [1440,390]) {
      const page = await browser.newPage({viewport:{width,height:900}})
      const errors = []
      page.on('pageerror',error=>errors.push(error.message))
      page.setDefaultTimeout(8000)
      await page.goto(process.env.TEST_URL || 'http://127.0.0.1:8000/',{waitUntil:'domcontentloaded'})
      const next = page.getByRole('button',{name:'Next'})
      const previous = page.getByRole('button',{name:'Previous'})
      await next.waitFor()
      assert.ok(await previous.isDisabled())
      assert.equal(await page.locator('tbody tr').count(),5)
      assert.match(await page.locator('.reason').innerText(),/Route C has a shorter drive/)
      await next.click()
      await page.locator('td button').first().click()
      await page.locator('.leaflet-popup').waitFor()
      assert.match(await page.locator('.leaflet-popup').innerText(),/125.0 mi/)
      await next.click()
      assert.ok(await next.isDisabled())
      assert.equal(await page.locator('tbody tr').count(),2)
      await previous.click()
      await page.locator('.card').first().click()
      assert.ok(await previous.isDisabled())
      await page.locator('summary').click()
      await page.locator('[type=range]').press('End')
      await page.getByText('+48h',{exact:false}).waitFor()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      assert.deepEqual(errors,[])
      console.log(width,'passed')
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
check().catch(error=>{console.error(error);process.exitCode=1})
