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
  let requestCount = 0
  await page.route('**/api/chat', async (route) => {
    requestCount += 1
    const text =
      requestCount === 1
        ? Array.from(
            { length: 70 },
            (_, index) =>
              `第 ${index + 1} 段：这是用于验证长回答时输入框仍然固定在底部的测试内容。`,
          ).join('\n\n')
        : '收到追问，输入框和连续对话都正常。'
    const events = [
      { type: 'started' },
      { type: 'delta', text },
      { type: 'done' },
    ]
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'application/x-ndjson; charset=utf-8' },
      body: events.map((event) => JSON.stringify(event)).join('\n') + '\n',
    })
  })

  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  const chooserPromise = page.waitForEvent('filechooser')
  await page.locator('.upload-zone').click()
  const chooser = await chooserPromise
  await chooser.setFiles(pdfPath)
  await page.locator('.pdf-page canvas').first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(800)

  const pdfPage = await page.locator('.pdf-page').first().boundingBox()
  if (!pdfPage) throw new Error('PDF page not visible')
  await page.mouse.move(pdfPage.x + 90, pdfPage.y + 250)
  await page.mouse.down()
  await page.mouse.move(pdfPage.x + pdfPage.width - 90, pdfPage.y + 350, {
    steps: 10,
  })
  await page.mouse.up()

  await page.waitForFunction(
    () =>
      document.querySelector('.assistant-message .markdown-body') &&
      !document.querySelector('.stream-caret'),
    undefined,
    { timeout: 30000 },
  )

  const composer = page.locator('.composer-area')
  const box = await composer.boundingBox()
  const viewport = page.viewportSize()
  if (!box || !viewport) throw new Error('Composer has no layout box')
  const visible =
    box.y >= 0 &&
    box.y + box.height <= viewport.height + 1 &&
    (await composer.isVisible())
  const inputEnabled = await page.locator('.composer textarea').isEnabled()

  await page.locator('.composer textarea').fill('这是我的继续追问')
  await page.locator('.send-button').click()
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.assistant-message').length >= 2 &&
      !document.querySelector('.stream-caret'),
    undefined,
    { timeout: 30000 },
  )
  await page.screenshot({
    path: 'paperlens-composer-fixed.png',
    fullPage: false,
  })

  console.log(
    JSON.stringify({
      visible,
      inputEnabled,
      composerBottom: Math.round(box.y + box.height),
      viewportHeight: viewport.height,
      requests: requestCount,
      userMessages: await page.locator('.user-message').count(),
      assistantMessages: await page.locator('.assistant-message').count(),
    }),
  )
} finally {
  await browser.close()
}
