import { defineConfig } from '@playwright/test'

/**
 * E2E：跑在「构建产物 + vite preview」上，而不是 dev server。
 *
 * 目的不是再测一遍单元测试覆盖的纯函数，而是验证三条**只有真实浏览器才走得通**的主链路：
 *   1. 大屏首屏：路由 → store → 接口/Mock → 六张图 + 指标卡全部落地，没有错误态；
 *   2. 地图联动：区县热力图 → 点击 → 右侧详情跟着变；
 *   3. AI 出图：自然语言 → 配置校验 → 预览渲染 → 微调 → JSON 可见。
 *
 * 第 3 条是这套项目最想被看到的链路（模型输出不可靠 → 前端兜底），
 * 以前只有 TODO 写在 README 里，现在有可执行的验收。
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1600, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // 沙箱 / CI 里可以复用已装好的 Chromium：PW_CHROMIUM_PATH=/usr/bin/chromium
    launchOptions: {
      ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
      args: ['--no-sandbox', '--disable-dev-shm-usage']
    }
  },
  webServer: {
    // 用生产构建跑：分包、base、.env.production（线上强制 Mock）都按线上口径来。
    // --host 127.0.0.1 不能省：vite preview 默认 host=localhost，而 CI runner 的 /etc/hosts
    // 同时有 127.0.0.1 与 ::1 的 localhost，Node 会优先解析到 ::1，server 就只监听 [::1]；
    // 此处 url 探测的却是 127.0.0.1，于是永远连不上，一直等到 180s 超时（run #11 的真实失败）。
    command:
      'npm run build --workspace web && npm run preview --workspace web -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    // 默认不转发子进程 stdout，超时日志里只剩一行「Timed out waiting」看不到卡在哪；
    // 显式 pipe，让 build / preview 的输出留在 CI 日志里。
    stdout: 'pipe',
    stderr: 'pipe'
  }
})
