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
  page.on('pageerror', (error) => console.error('PAGE ERROR', error))
  page.on('console', (message) => {
    if (message.type() === 'error') console.error('CONSOLE', message.text())
  })

  await page.route('**/api/chat', async (route) => {
    const events = [
      { type: 'started' },
      {
        type: 'delta',
        text: '这段内容定义了论文中的**自适应信息瓶颈**目标：\n\n',
      },
      {
        type: 'delta',
        text: '$\\mathcal{L}=\\mathbb{E}[-\\log q(y\\mid z)]+\\beta(x)I(x;z)$\n\n',
      },
      {
        type: 'delta',
        text:
          '其中 $\\beta(x)$ 随样本变化，用来在压缩表示与保留预测信息之间做局部权衡。',
      },
      {
        type: 'usage',
        usage: { input_tokens: 320, output_tokens: 88 },
      },
      { type: 'done' },
    ]
    await route.fulfill({
      status: 200,
      headers: {
        'content-type': 'application/x-ndjson; charset=utf-8',
      },
      body: events.map((event) => JSON.stringify(event)).join('\n') + '\n',
    })
  })

  await page.goto(appUrl, { waitUntil: 'networkidle' })
  await page.locator('.upload-zone').waitFor()

  const chooserPromise = page.waitForEvent('filechooser')
  await page.locator('.upload-zone').click()
  const chooser = await chooserPromise
  await chooser.setFiles(pdfPath)

  await page.locator('.pdf-page canvas').first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(1500)
  await page.screenshot({
    path: 'paperlens-pdf-loaded.png',
    fullPage: false,
  })

  const box = await page.locator('.pdf-page').first().boundingBox()
  if (!box) throw new Error('PDF page has no bounding box')
  await page.mouse.move(box.x + 70, box.y + 245)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 70, box.y + 390, { steps: 12 })
  await page.mouse.up()

  await page.locator('.assistant-message').waitFor({ timeout: 15000 })
  await page.waitForTimeout(1300)
  await page.screenshot({
    path: 'paperlens-selection-chat.png',
    fullPage: false,
  })

  const image = await page
    .locator('.selection-preview img')
    .getAttribute('src')
  const answer = await page.locator('.markdown-body').innerText()
  console.log(
    JSON.stringify({
      pages: await page.locator('.pdf-page').count(),
      screenshotBytes: image?.length || 0,
      answerLength: answer.length,
      hasFormula: await page.locator('.katex').count(),
    }),
  )

  await page.locator('.rail-add-button').click()
  await page.locator('.landing-panel').waitFor()
  await page
    .locator('.chat-welcome h2')
    .filter({ hasText: 'AI 工作区' })
    .waitFor()
  await page.screenshot({
    path: 'paperlens-ai-workspace.png',
    fullPage: false,
  })

  await page.locator('.composer textarea').fill('这个工作区是做什么的？')
  await page.locator('.send-button').click()
  await page.locator('.assistant-message').waitFor()
  await page.waitForTimeout(900)

  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('.assistant-message').waitFor()

  await page.locator('.rail-switch-button').click()
  await page
    .locator('.workspace-list-item')
    .filter({ hasText: 'sample-paper' })
    .locator('.workspace-main')
    .click()
  await page.locator('.pdf-page canvas').first().waitFor()
  await page.waitForTimeout(800)
  await page.screenshot({
    path: 'paperlens-workspace-restored.png',
    fullPage: false,
  })

  console.log(
    JSON.stringify({
      workspaceCount: await page.locator('.workspace-avatar').count(),
      restoredMessages: await page.locator('.message').count(),
      pdfVisible: await page.locator('.pdf-page').count(),
    }),
  )
} finally {
  await browser.close()
}
