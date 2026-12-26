import { expect, test } from '@playwright/test'

/**
 * 三条主链路的端到端验收（真实浏览器 + 构建产物）。
 * 断言只用面向用户的可见文本 / 结构，不绑实现细节（class 名改了不该红）。
 */

/** 收集页面级未捕获异常：任何一条都算链路坏了 */
function collectPageErrors(page: import('@playwright/test').Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}

test.describe('① 数据大屏首屏', () => {
  test('六张图与底部指标都渲染出来，且没有错误态', async ({ page }) => {
    const errors = collectPageErrors(page)
    await page.goto('/')

    await expect(page.getByRole('heading', { name: 'AI 数据可视化大屏' })).toBeVisible()

    // 六个图表面板标题都在 → 路由 / store / 数据是通的
    for (const title of [
      'GDP增长趋势（万亿元）',
      '产业结构分布',
      '重庆市各区县数据总览',
      '常住人口统计（万人）',
      '交通运行指数',
      '实时数据流（dataset 增量更新）'
    ]) {
      await expect(page.getByText(title)).toBeVisible()
    }

    // 图表真的画出来了（ECharts 用 canvas）
    await expect(page.locator('canvas').first()).toBeVisible()
    expect(await page.locator('canvas').count()).toBeGreaterThanOrEqual(6)

    // 没有落到三态占位里
    await expect(page.getByText('加载失败')).toHaveCount(0)
    await expect(page.getByText('暂无大屏数据')).toHaveCount(0)

    // 底部指标卡有真实数字（数字滚动动画结束后不再是 0）
    await expect(page.locator('footer')).toContainText(/\d/, { timeout: 10_000 })

    expect(errors).toEqual([])
  })

  test('导航可切换到图表图库', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: '图表图库' }).click()
    await expect(page).toHaveURL(/#\/gallery/)
    await expect(page.locator('canvas').first()).toBeVisible()
  })
})

test.describe('② 地图联动', () => {
  test('进入地图页 → 切换指标 → 点击区县 → 右侧详情跟着变', async ({ page }) => {
    const errors = collectPageErrors(page)
    await page.goto('/#/map')

    await expect(page.getByText('重庆市地图（点击区县联动右侧）')).toBeVisible()
    await expect(page.getByText(/· 区县详情/)).toBeVisible()

    // 指标切换按钮：GDP / 常住人口 / 综合指数
    await page.getByRole('button', { name: '常住人口' }).click()
    await expect(page.getByRole('button', { name: '常住人口' })).toHaveClass(/active/)

    // 点地图上的一个区县（ECharts 画在 canvas 上，用坐标点击热力区域）
    const canvas = page.locator('canvas').first()
    const box = await canvas.boundingBox()
    expect(box).toBeTruthy()
    if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)

    // 右侧详情卡有指标数字（GDP 亿元 / 常住人口 万人 / 综合指数）
    const detail = page.locator('.detail-panel')
    await expect(detail).toContainText('GDP')
    await expect(detail).toContainText('常住人口')
    await expect(detail).toContainText('综合指数')

    expect(errors).toEqual([])
  })
})

test.describe('③ AI 出图（NL → 配置 → 校验 → 渲染）', () => {
  test('点示例 → 出图 → 预览渲染 → 查看配置 JSON', async ({ page }) => {
    const errors = collectPageErrors(page)
    await page.goto('/#/ai')

    // 线上构建没有后端，必须老实告诉用户当前是演示模式（不许假装在调大模型）
    await expect(page.getByText('演示模式')).toBeVisible()

    // 空会话时的示例库
    await page.getByRole('button', { name: '用饼图展示产业结构占比' }).click()

    // 用户消息进对话流
    await expect(page.locator('.msg.user')).toContainText('用饼图展示产业结构占比')

    // 出图完成：预览区出现微调栏与「查看配置 JSON」（说明配置已通过校验并落库）
    await expect(page.getByRole('button', { name: /查看配置 JSON/ })).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.preview-col canvas').first()).toBeVisible()

    // 配置 JSON 可展开，且是合法结构（含 type 字段）
    await page.getByRole('button', { name: /查看配置 JSON/ }).click()
    await expect(page.locator('pre.json')).toContainText('"type"')

    expect(errors).toEqual([])
  })

  test('本地微调：改标题后预览区与 JSON 同步变化，不需要再请求模型', async ({ page }) => {
    await page.goto('/#/ai')
    await page.getByRole('button', { name: '用折线图看近半年 GDP 趋势' }).click()
    await expect(page.getByRole('button', { name: /查看配置 JSON/ })).toBeVisible({ timeout: 15_000 })

    await page.getByPlaceholder('修改图表标题').fill('E2E 改的新标题')
    await page.getByRole('button', { name: '改标题' }).click()

    await page.getByRole('button', { name: /查看配置 JSON/ }).click()
    await expect(page.locator('pre.json')).toContainText('E2E 改的新标题')
  })

  test('会话可新建 / 切换，会话间互不串味', async ({ page }) => {
    await page.goto('/#/ai')

    await page.getByRole('button', { name: '用折线图看近半年 GDP 趋势' }).click()
    await expect(page.getByRole('button', { name: /查看配置 JSON/ })).toBeVisible({ timeout: 15_000 })

    // 新建一个会话：应该是干净的（没有消息、没有图）
    await page.getByRole('button', { name: /新建对话/ }).click()
    await expect(page.locator('.msg.user')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /查看配置 JSON/ })).toHaveCount(0)

    // 切回上一个会话：图和消息都还在
    // 按标题点，不假设顺序：原会话的流式说明可能还在吐字，updatedAt 在刷，它可能仍排在前面
    await page.locator('.session-item', { hasText: '用折线图看近半年 GDP 趋势' }).click()
    await expect(page.locator('.msg.user')).toContainText('用折线图看近半年 GDP 趋势')
    await expect(page.getByRole('button', { name: /查看配置 JSON/ })).toBeVisible()
  })
})
