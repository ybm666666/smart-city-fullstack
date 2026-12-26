import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api/http'
import { describeLlmError } from '@/utils/llmError'

/**
 * describeLlmError 决定「这句错误提示怎么写 + 要不要给重试按钮」。
 * 分类契约由后端的 errorCode 给出，这里就是在锁这份契约：
 * 只要后端码不变，文案随便改、前端分类都不会飘。
 */
describe('describeLlmError：优先按后端 errorCode 分类', () => {
  it('LLM_NOT_CONFIGURED → 提示去配 Key，且不可重试', () => {
    const info = describeLlmError(new ApiError('服务端未配置大模型', { status: 503, errorCode: 'LLM_NOT_CONFIGURED' }))
    expect(info.code).toBe('LLM_NOT_CONFIGURED')
    expect(info.retryable).toBe(false)
    expect(info.message).toMatch(/LLM_API_KEY/)
  })

  it('LLM_UNAUTHORIZED → 判定为 Key 失效，不可重试', () => {
    const info = describeLlmError(new ApiError('模型服务返回异常', { status: 502, errorCode: 'LLM_UNAUTHORIZED' }))
    expect(info.message).toMatch(/API Key/)
    expect(info.retryable).toBe(false)
  })

  it('LLM_RATE_LIMIT / RATE_LIMITED → 限流话术，可重试', () => {
    const a = describeLlmError(new ApiError('x', { status: 429, errorCode: 'LLM_RATE_LIMIT' }))
    const b = describeLlmError(new ApiError('x', { status: 429, errorCode: 'RATE_LIMITED' }))
    expect(a.message).toMatch(/限流/)
    expect(a.retryable).toBe(true)
    expect(b.message).toBe(a.message)
  })

  it('LLM_TIMEOUT / LLM_UPSTREAM → 可重试', () => {
    expect(describeLlmError(new ApiError('x', { errorCode: 'LLM_TIMEOUT' })).retryable).toBe(true)
    expect(describeLlmError(new ApiError('x', { errorCode: 'LLM_UPSTREAM' })).message).toMatch(/模型服务异常/)
  })

  it('errorCode 优先于文案：文案被改写成无关内容，分类依然正确', () => {
    const info = describeLlmError(new ApiError('完全无关的一句话', { status: 500, errorCode: 'LLM_TIMEOUT' }))
    expect(info.message).toMatch(/超时/)
    expect(info.code).toBe('LLM_TIMEOUT')
  })

  it('errorCode 优先于 HTTP 状态码：502 但码是 UNAUTHORIZED 时不可重试', () => {
    const info = describeLlmError(new ApiError('x', { status: 502, errorCode: 'LLM_UNAUTHORIZED' }))
    expect(info.retryable).toBe(false)
  })

  it('未知 errorCode 不直接采信，继续往下走兜底', () => {
    const info = describeLlmError(new ApiError('请求过于频繁（429）', { status: 429, errorCode: 'SOMETHING_NEW' }))
    expect(info.retryable).toBe(true)
    expect(info.message).toMatch(/限流/)
  })
})

describe('describeLlmError：没有 errorCode 时的兜底', () => {
  it('只有状态码：401/403 不可重试，429/504/5xx 可重试', () => {
    expect(describeLlmError(new ApiError('x', { status: 401 })).retryable).toBe(false)
    expect(describeLlmError(new ApiError('x', { status: 403 })).retryable).toBe(false)
    expect(describeLlmError(new ApiError('x', { status: 429 })).retryable).toBe(true)
    expect(describeLlmError(new ApiError('x', { status: 504 })).message).toMatch(/超时/)
    expect(describeLlmError(new ApiError('x', { status: 500 })).message).toMatch(/模型服务异常/)
  })

  it('普通 Error（流式 fetch 的网络层异常）按文案归类', () => {
    expect(describeLlmError(new Error('Failed to fetch')).message).toMatch(/网络异常/)
    expect(describeLlmError(new Error('The operation was aborted')).message).toMatch(/超时/)
    expect(describeLlmError(new Error('HTTP 503 bad gateway')).message).toMatch(/模型服务异常/)
  })

  it('校验失败沿用「已切换为默认图表」的话术', () => {
    const info = describeLlmError(new Error('模型返回的图表配置不合法'))
    expect(info.message).toMatch(/不合法/)
    expect(info.retryable).toBe(true)
  })

  it('认不出来的错误：原样透出，默认可重试，不吞信息', () => {
    const info = describeLlmError(new Error('某个没见过的报错'))
    expect(info.message).toBe('某个没见过的报错')
    expect(info.retryable).toBe(true)
  })

  it('非 Error 输入也能兜住（不抛异常）', () => {
    expect(describeLlmError('纯字符串报错').message).toBe('纯字符串报错')
    expect(describeLlmError(null).message).toBeTruthy()
    expect(describeLlmError(undefined).retryable).toBe(true)
  })
})
