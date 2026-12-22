// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PanelState from '@/components/PanelState.vue'

describe('PanelState.vue（三态占位组件）', () => {
  it('loading 时显示「数据加载中」', () => {
    const w = mount(PanelState, { props: { loading: true } })
    expect(w.text()).toContain('数据加载中')
  })

  it('error 时显示错误信息，点击重新加载抛出 retry', async () => {
    const w = mount(PanelState, { props: { error: '接口 500' } })
    expect(w.text()).toContain('加载失败：接口 500')
    await w.find('button.retry').trigger('click')
    expect(w.emitted('retry')).toHaveLength(1)
  })

  it('empty 时显示空态文案，点击刷新抛出 retry', async () => {
    const w = mount(PanelState, { props: { empty: true, emptyText: '暂无大屏数据' } })
    expect(w.text()).toContain('暂无大屏数据')
    await w.find('button.retry').trigger('click')
    expect(w.emitted('retry')).toHaveLength(1)
  })

  it('正常态渲染默认插槽内容', () => {
    const w = mount(PanelState, { slots: { default: '<p class="real">有数据</p>' } })
    expect(w.find('.real').exists()).toBe(true)
  })
})
