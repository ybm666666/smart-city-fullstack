// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { clearToasts, dismissToast, showToast, toasts } from '@/utils/toast'

describe('全局 Toast', () => {
  beforeEach(() => {
    clearToasts()
  })

  it('showToast 会往队列里塞一条提示', () => {
    showToast('接口挂了', 'error')
    expect(toasts).toHaveLength(1)
    expect(toasts[0].type).toBe('error')
    expect(toasts[0].message).toBe('接口挂了')
  })

  it('默认类型是 error，空消息回落到兜底文案', () => {
    showToast('')
    expect(toasts[0].type).toBe('error')
    expect(toasts[0].message).toBe('操作失败')
  })

  it('相同内容未消失时不重复弹出', () => {
    const a = showToast('重复提示')
    const b = showToast('重复提示')
    expect(a).toBe(b)
    expect(toasts).toHaveLength(1)
  })

  it('最多同时保留 3 条，超出挤掉最早的', () => {
    showToast('1')
    showToast('2')
    showToast('3')
    showToast('4')
    expect(toasts).toHaveLength(3)
    expect(toasts.map((t) => t.message)).toEqual(['2', '3', '4'])
  })

  it('dismissToast 可以按 id 关闭', () => {
    const id = showToast('要关掉的')
    dismissToast(id)
    expect(toasts).toHaveLength(0)
  })
})
