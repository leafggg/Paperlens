import { chromium } from 'playwright-core'
import path from 'node:path'

const edge =
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const appUrl = process.env.PAPERLENS_URL || 'http://127.0.0.1:32147/'
const pdfPath = path.resolve('test-fixtures/sample-paper.pdf')

const browser = await chromium.launch({
  headless: true,
  executablePath: edge,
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
  await page.goto(appUrl, { waitUntil: 'networkidle' })

  const chooserPromise = page.waitForEvent('filechooser')
  await page.locator('.upload-zone').click()
  const chooser = await chooserPromise
  await chooser.setFiles(pdfPath)
  await page.locator('.pdf-page canvas').first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(1000)

  const pageBox = await page.locator('.pdf-page').first().boundingBox()
  if (!pageBox) throw new Error('The PDF page is not visible')
  await page.mouse.move(pageBox.x + 75, pageBox.y + 250)
  await page.mouse.down()
  await page.mouse.move(pageBox.x + pageBox.width - 75, pageBox.y + 342, {
    steps: 12,
  })
  await page.mouse.up()

  await page.waitForFunction(
    () => {
      const answer = document.querySelector('.assistant-message .markdown-body')
      return Boolean(answer && answer.textContent.trim().length > 20)
    },
    undefined,
    { timeout: 120000 },
  )
  await page.waitForFunction(
    () =>
      !document.querySelector('.thinking-label') &&
      !document.querySelector('.stream-caret'),
    undefined,
    { timeout: 120000 },
  )

  await page
    .locator('.composer textarea')
    .fill('继续追问：这段摘要里的 nuisance variation 指什么？')
  await page.locator('.send-button').click()
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.assistant-message').length >= 2 &&
      !document.querySelector('.thinking-label') &&
      !document.querySelector('.stream-caret'),
    undefined,
    { timeout: 120000 },
  )

  const answers = await page
    .locator('.assistant-message .markdown-body')
    .allInnerTexts()
  const errors = await page.locator('.message-error').count()
  const imageLength = await page
    .locator('.selection-preview img')
    .getAttribute('src')
    .then((value) => value?.length || 0)

  await page.screenshot({
    path: 'paperlens-live-api.png',
    fullPage: false,
  })
  console.log(
    JSON.stringify({
      answers: answers.length,
      firstAnswerLength: answers[0]?.length || 0,
      followUpAnswerLength: answers[1]?.length || 0,
      imageBytes: imageLength,
      errors,
      followUp: answers[1]?.slice(0, 180) || '',
    }),
  )
} finally {
  await browser.close()
}
