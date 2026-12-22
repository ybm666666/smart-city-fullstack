// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import AppToast from '@/components/AppToast.vue'
import { clearToasts, showToast } from '@/utils/toast'

describe('AppToast.vue', () => {
  beforeEach(() => {
    clearToasts()
    document.body.innerHTML = ''
  })

  it('无提示时不渲染任何 toast 节点', () => {
    mount(AppToast, { attachTo: document.body })
    expect(document.body.querySelectorAll('.toast')).toHaveLength(0)
  })

  it('有提示时 teleport 到 body 并显示文案', async () => {
    mount(AppToast, { attachTo: document.body })
    showToast('加载失败，请重试', 'error')
    await nextTick()
    const node = document.body.querySelector('.toast')
    expect(node).not.toBeNull()
    expect(node?.classList.contains('error')).toBe(true)
    expect(node?.textContent).toContain('加载失败，请重试')
  })

  it('点击 toast 会立刻关闭', async () => {
    mount(AppToast, { attachTo: document.body })
    showToast('点我关闭')
    await nextTick()
    ;(document.body.querySelector('.toast') as HTMLElement).click()
    await nextTick()
    expect(document.body.querySelectorAll('.toast')).toHaveLength(0)
  })
})
