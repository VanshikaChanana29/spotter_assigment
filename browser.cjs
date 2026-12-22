const {chromium}=require('playwright')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try {
 const page=await browser.newPage()
 page.setDefaultTimeout(10000)
 page.on('pageerror',console.error)
 await page.goto('http://127.0.0.1:8000/',{waitUntil:'domcontentloaded'})
 await page.locator('.card').nth(2).click()
 await page.locator('[type=range]').press('End')
 await page.getByText('+48h',{exact:false}).waitFor()
 await page.locator('td button').nth(1).click()
 await page.locator('.leaflet-popup').waitFor()
 for(const width of [1440,390]){
   await page.setViewportSize({width,height:900})
   await page.waitForTimeout(450)
   console.log(width,await page.evaluate(()=>[document.documentElement.scrollWidth,document.querySelectorAll('.leaflet-tile-loaded').length]))
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Layout overflow')
 }
 }finally{await browser.close()}
})()
