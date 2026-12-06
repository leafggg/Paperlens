import { chromium } from 'playwright-core'
import path from 'node:path'

const appUrl = process.env.PAPERLENS_URL || 'http://127.0.0.1:32147/'
const pdfPath = path.resolve('test-fixtures/sample-paper.pdf')

const browser = await chromium.launch({
  headless: true,
  executablePath:
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  args: [
    '--no-sandbox',
    '--disable-gpu',
    '--disable-gpu-compositing',
    '--disable-software-rasterizer',
    '--disable-accelerated-2d-canvas',
  ],
})

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } })
  await page.goto(appUrl, {
    waitUntil: 'domcontentloaded',
  })

  const chooserPromise = page.waitForEvent('filechooser')
  await page.locator('.upload-zone').click()
  const chooser = await chooserPromise
  await chooser.setFiles(pdfPath)
  await page.locator('.pdf-page canvas').first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(900)

  await page.locator('.wordbook-toggle').click()
  await page.locator('.wordbook-panel').waitFor()
  await page.locator('.wordbook-add-form input').fill('nuisance variation')
  await page.locator('.wordbook-add-form button').click()

  await page
    .locator('.vocabulary-card.status-ready')
    .waitFor({ timeout: 120000 })
  await page.locator('.vocabulary-main').first().click()
  await page.locator('.vocabulary-detail').waitFor()
  await page.waitForTimeout(500)
  await page.screenshot({
    path: 'paperlens-wordbook.png',
    fullPage: false,
  })

  const word = await page.locator('.vocabulary-word').first().innerText()
  const description = await page
    .locator('.vocabulary-markdown')
    .first()
    .innerText()

  await page.locator('.wordbook-back').click()
  await page.locator('.rail-add-button').click()
  await page.locator('.landing-panel').waitFor()
  await page.locator('.wordbook-toggle').click()
  await page.locator('.vocabulary-card').first().waitFor()

  console.log(
    JSON.stringify({
      word,
      descriptionLength: description.length,
      hasCoreMeaning: description.includes('核心释义'),
      hasPaperContext: description.includes('论文语境'),
      sharedWordCount: await page.locator('.vocabulary-card').count(),
    }),
  )
} finally {
  await browser.close()
}
