#!/usr/bin/env node
/**
 * Day14：构建产物体积分析（零依赖，只用 node 内置模块）
 *
 * 用法：
 *   npm run build && node scripts/analyze-dist.mjs
 *   node scripts/analyze-dist.mjs dist
 *
 * 输出三部分：
 *   1. 全量资源清单（原始体积 + gzip 体积），按体积降序
 *   2. 首屏关键资源（index.html 里以 <script>/modulepreload 引到的 js）汇总
 *   3. 体积预算检查：首屏合计 / 单个分块各自设上限，超了打印明细并以非零退出码结束（可接 CI）
 */
import { readFile, readdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { join, relative } from 'node:path'

const DIST = process.argv[2] || 'dist'

/**
 * 两大预算（都按 gzip 算，和 vite 的 chunkSizeWarningLimit 口径不同）
 *
 * 1) 首屏关键 JS：index.html 里预加载到的那些 js 合计。它直接决定白屏时长，是真正要守的线。
 * 2) 单块分块：任意一个 chunk 的天花板。echarts 那块不进首屏，但升一次依赖就可能悄悄涨，
 *    所以也给个上限兜着。
 *
 * 历史：
 *   - Day14 初版只有「单块 160 KB」一个数，且只打印 ⚠、不退出码 —— 等于没有预算。
 *   - ECharts 6.1 后单块 gzip 165.49 KB（比 5.5 时的 154.61 KB 涨了约 11 KB：图表内核 +
 *     8 类图表 + 组件，仍是按需注册、仍不进首屏）。实测后把单块上限调到 170 KB，
 *     同时补上首屏预算 75 KB（当前 69.30 KB）—— 两个数字都来自 `npm run analyze` 的实测，
 *     不是拍脑袋；超了就 exit 1，CI 里能真拦住。
 */
const FIRST_SCREEN_BUDGET_KB = 75
const CHUNK_BUDGET_KB = 170

async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

const kb = (n) => (n / 1024).toFixed(2)
const pad = (v, n) => String(v).padStart(n)
const padEnd = (v, n) => String(v).padEnd(n)

let files
try {
  files = await walk(DIST)
} catch {
  console.error(`[analyze] 找不到目录 ${DIST}，请先执行 npm run build`)
  process.exit(1)
}

const rows = []
for (const file of files) {
  const buf = await readFile(file)
  rows.push({
    name: relative(DIST, file).split('\\').join('/'),
    raw: buf.length,
    gzip: gzipSync(buf).length
  })
}
rows.sort((a, b) => b.raw - a.raw)

// 首屏关键资源：index.html 中 <script src> 与 <link rel="modulepreload">
let html = ''
try {
  html = await readFile(join(DIST, 'index.html'), 'utf8')
} catch {
  /* index.html 不存在时跳过首屏统计 */
}
const criticalRefs = [...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)]
  .map((m) => m[1].split('/').pop())
  .filter(Boolean)
const isCritical = (name) => criticalRefs.includes(name.split('/').pop())

const totalRaw = rows.reduce((a, r) => a + r.raw, 0)
const totalGzip = rows.reduce((a, r) => a + r.gzip, 0)
const firstRaw = rows.filter((r) => isCritical(r.name)).reduce((a, r) => a + r.raw, 0)
const firstGzip = rows.filter((r) => isCritical(r.name)).reduce((a, r) => a + r.gzip, 0)

console.log(`\n[analyze] 产物目录: ${DIST}\n`)
console.log(`${padEnd('资源', 44)}${pad('原始', 12)}${pad('gzip', 12)}  首屏`)
console.log('-'.repeat(82))
for (const r of rows) {
  const flag = isCritical(r.name) ? '★' : ''
  console.log(
    `${padEnd(r.name, 44)}${pad(kb(r.raw) + 'K', 12)}${pad(kb(r.gzip) + 'K', 12)}   ${flag}`
  )
}
console.log('-'.repeat(82))
console.log(`${padEnd('合计 ' + rows.length + ' 个资源', 44)}${pad(kb(totalRaw) + 'K', 12)}${pad(kb(totalGzip) + 'K', 12)}`)

console.log(`\n首屏关键 JS（★ 标记）：${criticalRefs.length} 个文件`)
console.log(`  原始 ${kb(firstRaw)} KB / gzip ${kb(firstGzip)} KB`)
if (criticalRefs.length) console.log(`  明细: ${criticalRefs.join(', ')}`)

const heavy = rows.filter((r) => r.gzip / 1024 > CHUNK_BUDGET_KB)
const firstScreenOver = firstGzip / 1024 > FIRST_SCREEN_BUDGET_KB

console.log(`\n预算检查（gzip）：`)
console.log(
  `  首屏关键 JS  ${kb(firstGzip)} KB / 上限 ${FIRST_SCREEN_BUDGET_KB} KB  ${firstScreenOver ? '✗ 超预算' : '✓'}`
)
if (heavy.length) {
  console.log(`  ⚠ 以下分块超过 ${CHUNK_BUDGET_KB} KB：`)
  for (const r of heavy) console.log(`    - ${r.name}  gzip ${kb(r.gzip)} KB`)
} else {
  console.log(`  单个分块    最大 ${kb(Math.max(...rows.map((r) => r.gzip)))} KB / 上限 ${CHUNK_BUDGET_KB} KB  ✓`)
}

if (firstScreenOver || heavy.length) {
  console.error('\n✗ 体积预算未通过（首屏或单个分块超标）。要么优化，要么在 RETROSPECTIVE 里说明为什么要上调阈值。\n')
  process.exitCode = 1
} else {
  console.log('\n✓ 体积预算通过\n')
}
