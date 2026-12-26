import type { ApiError } from '@/api/http'

/** 错误分类结果：给用户看的话术 + 是否值得再点一次重试 */
export interface LlmErrorInfo {
  message: string
  retryable: boolean
  /** 命中的机器码（命中 errorCode 时才有） */
  code?: string
}

/**
 * 机器码 → 用户话术 + 可重试判定。
 * 这是「后端口径」与「界面表现」之间唯一的映射表，改文案只改这里。
 */
const BY_CODE: Record<string, LlmErrorInfo> = {
  LLM_NOT_CONFIGURED: {
    message: '服务端未配置大模型（请在后端 .env 设置 LLM_API_KEY）',
    retryable: false
  },
  LLM_UNAUTHORIZED: {
    message: 'API Key 无效或权限不足，请检查服务端 .env 配置',
    retryable: false
  },
  LLM_RATE_LIMIT: {
    message: '请求过于频繁（限流），稍后再试',
    retryable: true
  },
  LLM_TIMEOUT: {
    message: '请求超时，模型响应较慢',
    retryable: true
  },
  LLM_UPSTREAM: {
    message: '模型服务异常，请稍后重试',
    retryable: true
  },
  RATE_LIMITED: {
    message: '请求过于频繁（限流），稍后再试',
    retryable: true
  }
}

/**
 * 兜底分类：只服务于「拿不到 errorCode」的路径 ——
 * 流式接口走的是原生 fetch（可能抛网络层异常）、以及旧版后端还没返回 errorCode。
 * 正常路径一律先看 errorCode，这块正则只是最后一道保险，不承担主分类职责。
 */
function byStatus(status?: number): LlmErrorInfo | null {
  if (status === 401 || status === 403) return BY_CODE.LLM_UNAUTHORIZED
  if (status === 429) return BY_CODE.LLM_RATE_LIMIT
  if (status === 504) return BY_CODE.LLM_TIMEOUT
  if (status && status >= 500) return BY_CODE.LLM_UPSTREAM
  return null
}

function byText(raw: string): LlmErrorInfo | null {
  const text = raw.toLowerCase()
  if (/401|403|unauthorized|invalid.*key|api.?key/.test(text)) return BY_CODE.LLM_UNAUTHORIZED
  if (/429|rate.?limit|too many/.test(text)) return BY_CODE.LLM_RATE_LIMIT
  if (/timeout|etimedout|aborted/.test(text)) return BY_CODE.LLM_TIMEOUT
  if (/network|failed to fetch|load failed|econnrefused/.test(text)) {
    return { message: '网络异常，无法连接模型服务', retryable: true }
  }
  if (/50\d|server error|bad gateway/.test(text)) return BY_CODE.LLM_UPSTREAM
  if (/配置不合法|json|parse/.test(text)) {
    return { message: '模型返回的图表配置不合法，已切换为默认图表', retryable: true }
  }
  return null
}

/**
 * 把出图链路上的异常翻译成「用户看得懂 + 知道该不该重试」的提示。
 *
 * 解析顺序（先强后弱）：
 *   1. 后端 errorCode —— 唯一可信的分类依据；
 *   2. HTTP 状态码 —— errorCode 缺失时的次优依据；
 *   3. 文案正则 —— 只在网络层异常 / 老后端上兜底。
 */
export function describeLlmError(e: unknown): LlmErrorInfo {
  const err = e as Partial<ApiError> | null | undefined
  const code = err && typeof err === 'object' ? err.errorCode : undefined
  if (code && BY_CODE[code]) return { ...BY_CODE[code], code }

  const status = err && typeof err === 'object' ? err.status : undefined
  const fromStatus = byStatus(status)
  if (fromStatus) return fromStatus

  const raw = e instanceof Error ? e.message : String(e ?? '未知错误')
  const fromText = byText(raw)
  if (fromText) return fromText

  return { message: raw || '出图失败', retryable: true }
}
