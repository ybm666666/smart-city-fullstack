import { ref } from 'vue'
import type { ChartConfig, ChatMessage } from '@/types'
import { ApiError, get, post } from './http'
import { mockChartFromPrompt, mockRefine } from '@/mock/llm'

/**
 * 大模型调用层
 *
 * 重要：这里**不再**读 VITE_LLM_API_KEY。
 * `VITE_` 前缀的变量会被 Vite 内联进打包产物，任何人按 F12 就能搜出 Key。
 * Key 现在只存在 server/.env（LLM_API_KEY），浏览器只跟自己后端说话：
 *   GET  /api/chat/status  → 服务端是否已配置大模型
 *   POST /api/chat         → 非流式（支持 Function Calling）
 *   POST /api/chat/stream  → SSE 流式
 */

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api'

/** 服务端是否已配置大模型（由 /api/chat/status 探测，只拿布尔值） */
const serverLlmReady = ref(false)

let statusPromise: Promise<void> | null = null

/** 显式开启 Mock（如线上静态部署的 .env.production）时不需要探测服务端 */
function mockLlmForced(): boolean {
  return import.meta.env.VITE_USE_MOCK_LLM === 'true'
}

/**
 * 探测服务端大模型状态（结果缓存，只请求一次；失败按「未配置」处理，自动回落 Mock）
 *
 * 显式 Mock 时直接返回：这时根本没有后端可问，探测只会让每个进入页面的用户
 * 在控制台看到一条 ECONNREFUSED（E2E 日志里那串噪声就是它），探测结果也用不上。
 */
export function refreshLlmStatus(): Promise<void> {
  if (mockLlmForced()) return Promise.resolve()
  if (!statusPromise) {
    statusPromise = get<{ available: boolean }>('/chat/status', undefined, { silent: true })
      .then((res) => {
        serverLlmReady.value = res.available === true
      })
      .catch(() => {
        serverLlmReady.value = false
      })
  }
  return statusPromise
}

/** 是否走 Mock 出图：显式开启 VITE_USE_MOCK_LLM，或服务端没配 Key */
export function useMockLlm(): boolean {
  return mockLlmForced() || !serverLlmReady.value
}

/** /api/chat 的返回（后端已把上游报文收敛成这两个字段） */
export interface ChatResult {
  content: string
  /** Function Calling 参数（JSON 字符串），模型没调工具时为 null */
  toolArguments: string | null
}

// 非流式：普通对话（Day 8–10 的 AI 出图会用它 + Function Calling）
export function chatCompletion(messages: ChatMessage[]) {
  return post<ChatResult>(
    '/chat',
    { messages },
    // AI 对话的错误由 stores/ai.ts 统一翻译并带「重试」入口，这里不再重复弹 toast
    { silent: true }
  )
}

// ---------- Day8：Function Calling 出图 ----------

// 出图工具的 JSON Schema（OpenAI 兼容）
export const CHART_TOOL = {
  type: 'function',
  function: {
    name: 'render_chart',
    description:
      '根据用户的自然语言需求，生成一份可渲染的图表配置（只含类型与数据），由前端负责渲染。',
    parameters: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['line', 'bar', 'pie', 'scatter', 'gauge', 'radar', 'funnel'],
          description: '图表类型：折线 / 柱状 / 饼 / 散点 / 仪表盘 / 雷达 / 漏斗'
        },
        title: { type: 'string', description: '图表标题' },
        xAxis: {
          type: 'array',
          items: { type: 'string' },
          description: '类目轴（line / bar / scatter 需要）'
        },
        series: {
          type: 'array',
          items: { type: 'number' },
          description: '与 xAxis 对应的数值（line / bar / scatter 需要）'
        },
        data: {
          type: 'array',
          description: '名称 + 数值对（pie / funnel 需要）',
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, value: { type: 'number' } },
            required: ['name', 'value']
          }
        },
        gauge: {
          type: 'object',
          description: '仪表盘参数（gauge 需要）',
          properties: {
            value: { type: 'number' },
            max: { type: 'number' },
            unit: { type: 'string' }
          },
          required: ['value']
        },
        indicators: {
          type: 'array',
          description: '雷达维度（radar 需要）',
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, max: { type: 'number' } },
            required: ['name', 'max']
          }
        },
        radarData: {
          type: 'array',
          items: { type: 'number' },
          description: '与 indicators 对应的数值（radar 需要）'
        }
      },
      required: ['type']
    }
  }
} as const

const SYSTEM_PROMPT = `你是数据可视化助手。请根据用户的需求，调用 render_chart 工具返回一份图表配置。要求：
- 只通过工具返回配置，不要输出多余解释；
- type 只能是 line / bar / pie / scatter / gauge / radar / funnel 之一；
- line/bar/scatter 必须给出 xAxis 与 series；
- pie/funnel 必须给出 data（每项含 name 与 value）；
- gauge 必须给出 gauge.value；
- radar 必须给出 indicators 与 radarData；
- 若对话中已存在「当前图表配置」，且用户是在此基础上做修改（改标题 / 换类型 / 增删数据 / 调整数值），
  请沿用原有数据结构，只改动用户要求的部分；
- 若用户未提供具体数据，可构造一组合理的示例数据。`

/** Day9：出图/微调的上下文 */
export interface ChartGenContext {
  /** 之前的多轮对话（不含本轮用户输入） */
  history?: ChatMessage[]
  /** 当前已渲染的图表配置（用于在多轮中「基于它修改」） */
  current?: ChartConfig | null
}

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

// 判断一句话是否为「在既有图表上微调」的意图
function isRefineIntent(text: string): boolean {
  return /改成|改为|换成|换一|换为|标题|追加|增加|再加|添加|新增|删|去掉|移除|类型|折线|柱状|柱形|条形|饼|散点|仪表|雷达|漏斗/.test(
    text
  )
}

/**
 * Day8/Day9：自然语言 → 图表配置（原始结果）。
 * - 无 Key 或开启 Mock：走内置规则生成；已有图表且是微调指令时走本地微调 Mock；
 * - 有 Key：走 Function Calling，并把「多轮上下文 + 当前配置」一并交给模型，实现多轮微调。
 */
export async function generateChartConfig(
  userText: string,
  ctx: ChartGenContext = {}
): Promise<unknown> {
  // 先用一次 /api/chat/status 确认服务端有没有配 Key（结果会缓存）
  await refreshLlmStatus()

  if (useMockLlm()) {
    await delay(600)
    if (ctx.current && isRefineIntent(userText)) {
      return mockRefine(ctx.current, userText)
    }
    return mockChartFromPrompt(userText)
  }

  const history = (ctx.history ?? []).filter((m) => m.role !== 'system')
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...(ctx.current
      ? [
          {
            role: 'system' as const,
            content: `当前图表配置（供修改参考）：\n${JSON.stringify(ctx.current)}`
          }
        ]
      : []),
    ...history,
    { role: 'user', content: userText }
  ]

  const res = await post<ChatResult>(
    '/chat',
    {
      messages,
      tools: [CHART_TOOL],
      toolChoice: { type: 'function', function: { name: 'render_chart' } }
    },
    { silent: true }
  )

  // 优先取工具调用参数；部分模型可能直接返回 JSON 文本，作为兜底
  return res?.toolArguments ?? res?.content ?? null
}

/**
 * 流式：SSE 逐字输出（Day 11–12 会用到）
 * - 用 Fetch + ReadableStream 读取
 * - 传入 AbortSignal 即可支持「中断生成」
 */
export async function chatStream(
  messages: ChatMessage[],
  onDelta: (text: string) => void,
  signal?: AbortSignal
) {
  // 走自己后端的 SSE 代理：浏览器不带任何凭证，Key 在服务端
  const res = await fetch(`${API_BASE}/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
    signal
  })

  if (!res.ok || !res.body) {
    // 流式走原生 fetch，拿不到 axios 拦截器那套解包；这里按状态码补出同样的 errorCode，
    // 保证「可重试 / 不可重试」的分类逻辑对 SSE 和普通请求是一致的。
    const msg = res.status === 503 ? '服务端未配置大模型（缺少 LLM_API_KEY）' : `模型服务异常（${res.status}）`
    throw new ApiError(msg, {
      status: res.status,
      errorCode:
        res.status === 503
          ? 'LLM_NOT_CONFIGURED'
          : res.status === 429
            ? 'LLM_RATE_LIMIT'
            : res.status === 401 || res.status === 403
              ? 'LLM_UNAUTHORIZED'
              : 'LLM_UPSTREAM'
    })
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) continue
      const data = trimmed.slice(5).trim()
      if (data === '[DONE]') return
      try {
        const json = JSON.parse(data)
        const delta = json.choices?.[0]?.delta?.content
        if (delta) onDelta(delta)
      } catch {
        // 忽略无法解析的行
      }
    }
  }
}
