// 生成 README 用的截图：bash 里跑 `npm run screenshots` 即可
// 依赖：先 `npm run build`（脚本会自己起 vite preview），再用系统 Chromium 截图
// 沙箱 / CI 里可指定：PW_CHROMIUM_PATH=/usr/bin/chromium
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from '@playwright/test'

const PORT = 4173
const BASE = `http://127.0.0.1:${PORT}`
const OUT = 'docs/screenshots'

async function waitForServer(url, timeout = 60_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // 还没起来，继续等
    }
    await sleep(300)
  }
  throw new Error(`preview 服务器在 ${timeout}ms 内没有就绪：${url}`)
}

mkdirSync(OUT, { recursive: true })

const server = spawn(
  'npm',
  ['run', 'preview', '--workspace', 'web', '--', '--port', String(PORT), '--strictPort'],
  { stdio: 'ignore' }
)

let browser
try {
  await waitForServer(BASE)
  browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  })
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })

  // 1) 数据大屏首屏
  await page.goto(`${BASE}/#/`)
  await page.locator('canvas').first().waitFor({ state: 'visible' })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${OUT}/dashboard.png` })

  // 2) 图表图库
  await page.goto(`${BASE}/#/gallery`)
  await page.locator('canvas').first().waitFor({ state: 'visible' })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/gallery.png` })

  // 3) 地图联动
  await page.goto(`${BASE}/#/map`)
  await page.locator('canvas').first().waitFor({ state: 'visible' })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/map.png` })

  // 4) AI 出图：点一个示例，等预览区渲染出图再截图
  await page.goto(`${BASE}/#/ai`)
  await page.getByRole('button', { name: '用饼图展示产业结构占比' }).click()
  await page.getByRole('button', { name: /查看配置 JSON/ }).waitFor({ state: 'visible' })
  await page.locator('canvas').first().waitFor({ state: 'visible' })
  await page.getByRole('button', { name: /查看配置 JSON/ }).click()
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/ai-chart.png` })

  console.log(`截图已生成：${OUT}/dashboard.png, gallery.png, map.png, ai-chart.png`)
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
