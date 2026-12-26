// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAiStore } from '@/stores/ai'
import { STORAGE_KEY } from '@/utils/chatSession'

/**
 * 回归：空会话时第一次出图，视图里的 chartConfig 计算属性必须跟着变。
 *
 * 曾经的 bug：ensureActive() 新建会话后返回 createSession() 的原始对象，
 * 往它上面写 chartConfig 不触发响应式 → 预览区永远停在空态（E2E 才抓出来）。
 */
describe('ai store · 出图状态', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('空 store 首次 send 后 chartConfig 可见，且不是降级结果', async () => {
    const store = useAiStore()
    expect(store.chartConfig).toBeNull()

    await store.send('用饼图展示产业结构占比')

    expect(store.chartConfig).not.toBeNull()
    expect(store.chartConfig?.type).toBe('pie')
    expect(store.usedFallback).toBe(false)
    expect(store.error).toBeNull()
    expect(store.messages.length).toBeGreaterThanOrEqual(2)
  })

  it('首轮出图后本地微调能同步到 chartConfig', async () => {
    const store = useAiStore()
    await store.send('用饼图展示产业结构占比')

    store.refine({ kind: 'setTitle', title: '产业结构（2026）' })
    expect(store.chartConfig?.title).toBe('产业结构（2026）')

    const before = store.chartConfig?.data?.length ?? 0
    store.refine({ kind: 'appendPoint' })
    expect(store.chartConfig?.data?.length).toBe(before + 1)
  })

  it('新会话不串味：新建后 chartConfig 为空，切回原会话恢复', async () => {
    const store = useAiStore()
    await store.send('用饼图展示产业结构占比')
    const first = store.activeId
    expect(store.chartConfig).not.toBeNull()

    store.newSession()
    expect(store.activeId).not.toBe(first)
    expect(store.chartConfig).toBeNull()

    store.switchSession(first)
    expect(store.chartConfig?.type).toBe('pie')
  })

  it('会话写入 localStorage（持久化）', async () => {
    const store = useAiStore()
    await store.send('用饼图展示产业结构占比')
    await Promise.resolve()

    const raw = localStorage.getItem(STORAGE_KEY)
    expect(raw).toBeTruthy()
    const saved = JSON.parse(raw as string) as { chartConfig: { type: string } | null }[]
    expect(saved[0].chartConfig?.type).toBe('pie')
  })
})
