import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

const port = 4174
const origin = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  env: { ...process.env },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let browser
const errors = []
try {
  let ready = false
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Vite exited before ready (code ${server.exitCode}).`)
    try { const response = await fetch(origin); if (response.ok) { ready = true; break } } catch {}
    await delay(500)
  }
  assert.ok(ready, 'PixelWave Vite server did not start.')
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: /Make something/ }).waitFor()

  const newCanvas = page.locator('.new-canvas-menu')
  await newCanvas.locator('summary').click()
  await newCanvas.locator('input').nth(0).fill('640')
  await newCanvas.locator('input').nth(1).fill('480')
  await newCanvas.getByRole('button', { name: 'Create canvas' }).click()
  await page.getByText(/Created a blank 640 × 480 canvas/).waitFor()
  const canvas = page.locator('canvas.document-canvas')
  assert.equal(await canvas.evaluate((node) => [node.width, node.height].join('x')), '640x480')

  const bounds = await canvas.boundingBox()
  assert.ok(bounds, 'Canvas must be visible after creation.')
  await page.locator('.color-swatch input').evaluate((element) => { const input = element; input.value = '#ff0000'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })) })
  await page.locator('.toolbar-select').selectOption('Pencil')
  await page.mouse.move(bounds.x + 290, bounds.y + 240)
  await page.mouse.down()
  await page.mouse.move(bounds.x + 350, bounds.y + 240, { steps: 5 })
  await page.mouse.up()
  await page.waitForFunction(() => {
    const stage = document.querySelector('canvas.document-canvas')
    if (!stage) return false
    const pixel = stage.getContext('2d')?.getImageData(320, 240, 1, 1).data
    return Boolean(pixel && pixel[3] > 0)
  })
  await page.getByRole('button', { name: 'Eyedropper' }).click()
  await page.mouse.click(bounds.x + 320, bounds.y + 240)
  assert.equal(await page.locator('.color-swatch input').inputValue(), '#ff0000', 'Eyedropper must sample the visible canvas colour.')
  await page.getByRole('button', { name: 'Brush' }).click()

  await page.getByTitle('Add layer').click()
  assert.equal(await page.locator('.layer-row').count(), 2)
  await page.locator('.layer-name-input').first().fill('Smoke artwork')
  assert.equal(await page.locator('.layer-name-input').first().inputValue(), 'Smoke artwork')
  await page.locator('.adjustment-section .property-select').selectOption({ label: 'Golden Hour' })

  await page.locator('.export-format-select').selectOption('image/jpeg')
  const [jpeg] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.top-actions .primary-button').click(),
  ])
  assert.ok(jpeg.suggestedFilename().endsWith('.jpg'), 'JPEG export must use a .jpg filename.')

  const [project] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save project' }).click(),
  ])
  const projectPath = await project.path()
  assert.ok(projectPath, 'Layered project download must be available.')
  const projectBuffer = await readFile(projectPath)
  const parsed = JSON.parse(projectBuffer.toString('utf8'))
  assert.equal(parsed.format, 'pixelwave-project')
  assert.equal(parsed.layers.length, 2)
  assert.equal(parsed.layers[0].name, 'Background')
  assert.equal(parsed.layers[1].name, 'Smoke artwork')

  await page.locator('input[accept=".pxw,application/json"]').setInputFiles({
    name: 'smoke-test.pxw',
    mimeType: 'application/vnd.pixelwave.project+json',
    buffer: projectBuffer,
  })
  await page.getByText(/Loaded 2 editable layers/).waitFor()
  assert.equal(await page.locator('.layer-row').count(), 2)

  await page.locator('.export-format-select').selectOption('image/webp')
  const [webp] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.top-actions .primary-button').click(),
  ])
  assert.ok(webp.suggestedFilename().endsWith('.webp'), 'WebP export must use a .webp filename.')
  assert.deepEqual(errors, [], 'PixelWave browser console and runtime errors must remain clear.')
  console.log('PixelWave editor smoke passed: blank canvas, drawing, layers, creative look, JPEG/WebP export, and layered project save/open.')
} finally {
  if (browser) await browser.close()
  server.kill('SIGTERM')
}
