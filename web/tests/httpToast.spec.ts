// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import type { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import service, { get } from '@/api/http'
import { clearToasts, toasts } from '@/utils/toast'

/**
 * 拦截器「统一错误提示」测试
 *
 * 不起真实网络：直接替换 axios 实例的 adapter，模拟各种响应 / 异常，
 * 验证「业务 code 非 0」「HTTP 错误码」「silent 开关」三条路径的 toast 行为。
 */

function okAdapter(payload: unknown) {
  return async (config: InternalAxiosRequestConfig) =>
    ({ data: payload, status: 200, statusText: 'OK', headers: {}, config }) as AxiosResponse
}

function statusAdapter(status: number, data: unknown) {
  return async (config: InternalAxiosRequestConfig) => {
    const response = { data, status, statusText: '', headers: {}, config } as AxiosResponse
    const err = Object.assign(new Error(`Request failed with status code ${status}`), {
      isAxiosError: true,
      response,
      config
    }) as AxiosError
    throw err
  }
}

describe('http 拦截器 → toast', () => {
  beforeEach(() => {
    clearToasts()
    localStorage.clear()
  })

  it('成功响应解包 data，不弹 toast', async () => {
    service.defaults.adapter = okAdapter({ code: 0, msg: 'success', data: { hello: 1 } })
    const data = await get<{ hello: number }>('/x')
    expect(data).toEqual({ hello: 1 })
    expect(toasts).toHaveLength(0)
  })

  it('业务 code 非 0 时按 msg 弹 toast 并 reject', async () => {
    service.defaults.adapter = okAdapter({ code: 1, msg: '记录不存在', data: null })
    await expect(get('/x')).rejects.toThrow('记录不存在')
    expect(toasts).toHaveLength(1)
    expect(toasts[0].message).toBe('记录不存在')
  })

  it('401 会清掉本地 token', async () => {
    localStorage.setItem('token', 'abc')
    service.defaults.adapter = okAdapter({ code: 401, msg: 'token 无效', data: null })
    await expect(get('/x')).rejects.toThrow()
    expect(localStorage.getItem('token')).toBeNull()
  })

  it('HTTP 429 使用后端的业务提示', async () => {
    service.defaults.adapter = statusAdapter(429, { code: 429, msg: '请求过于频繁，请稍后再试' })
    await expect(get('/x')).rejects.toThrow('请求过于频繁')
    expect(toasts[0].message).toBe('请求过于频繁，请稍后再试')
  })

  it('HTTP 500 且无后端提示时用兜底文案', async () => {
    service.defaults.adapter = statusAdapter(500, null)
    await expect(get('/x')).rejects.toThrow('服务器开小差了')
    expect(toasts[0].message).toBe('服务器开小差了')
  })

  it('silent: true 时不弹 toast，但仍 reject', async () => {
    service.defaults.adapter = statusAdapter(500, null)
    await expect(get('/x', undefined, { silent: true })).rejects.toThrow('服务器开小差了')
    expect(toasts).toHaveLength(0)
  })
})
