import axios, {
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig
} from 'axios'
import { showToast } from '@/utils/toast'

/**
 * 统一的请求错误对象。
 *
 * 以前所有失败都被压成 `new Error(中文文案)`，调用方想知道「这是限流还是 Key 过期」
 * 只能拿文案去正则匹配 —— 文案改一个字，错误分类就悄悄失效。
 * 现在把 status 和后端的 errorCode 一起挂到错误对象上，调用方按 code 分支即可。
 */
export class ApiError extends Error {
  /** HTTP 状态码（业务失败时为响应体里的 code） */
  readonly status?: number
  /** 后端给出的稳定错误码，如 LLM_RATE_LIMIT */
  readonly errorCode?: string

  constructor(message: string, options: { status?: number; errorCode?: string } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = options.status
    this.errorCode = options.errorCode
  }
}

/** 后端统一响应包：{ code, msg, data }（少数接口如 GeoJSON 直接返回裸数据） */
interface ApiEnvelope {
  code: number
  msg?: string
  message?: string
  errorCode?: string
  data?: unknown
}

function isEnvelope(v: unknown): v is ApiEnvelope {
  return !!v && typeof v === 'object' && 'code' in v
}

// 统一的 axios 实例（对应简历：封装 Axios 拦截器统一处理鉴权/异常）
const service: AxiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 15000
})

// 请求拦截器：自动注入 token
service.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = localStorage.getItem('token')
    if (token && config.headers) config.headers.Authorization = `Bearer ${token}`
    return config
  },
  (error) => Promise.reject(error)
)

/** 业务失败/网络异常时统一弹 toast；可通过 config.silent = true 关闭（如地图页静默兜底） */
function notify(config: unknown, message: string) {
  const silent = (config as { silent?: boolean } | undefined)?.silent === true
  if (!silent) showToast(message, 'error')
}

// 响应拦截器：统一判业务失败 + 统一异常提示。
//
// 注意它「不」负责拆包：axios 的 onFulfilled 必须返回 AxiosResponse，硬塞解包后的数据
// 只能写 `(response): any` 这种逃生舱类型。所以这里只判断成功/失败，拆包交给下面带泛型的 unwrap()。
service.interceptors.response.use(
  (response: AxiosResponse) => {
    const res: unknown = response.data
    if (isEnvelope(res)) {
      if (res.code === 0 || res.code === 200) return response
      if (res.code === 401) localStorage.removeItem('token')
      // 后端统一用 msg 字段；兼容个别外部接口用 message
      const message = res.msg || res.message || '请求失败'
      notify(response.config, message)
      return Promise.reject(
        new ApiError(message, {
          status: typeof res.code === 'number' ? res.code : undefined,
          errorCode: typeof res.errorCode === 'string' ? res.errorCode : undefined
        })
      )
    }
    return response
  },
  (error) => {
    const status = error?.response?.status
    // 优先用后端返回的业务提示（如 401 账号或密码错误 / 400 参数校验失败）
    const data = error?.response?.data
    const serverMsg = data?.msg
    const errorCode = typeof data?.errorCode === 'string' ? data.errorCode : undefined
    const message =
      serverMsg ||
      (status === 401 ? '登录已过期，请重新登录'
      : status === 403 ? '没有访问权限'
      : status === 404 ? '请求地址不存在'
      : status === 429 ? '请求过于频繁，请稍后再试'
      : status >= 500 ? '服务器开小差了'
      : error.code === 'ECONNABORTED' ? '请求超时，请稍后重试'
      : error.message || '网络异常')
    notify(error?.config, message)
    return Promise.reject(new ApiError(message, { status, errorCode }))
  }
)

/** 把 { code, msg, data } 拆成 data；非包装响应（如 GeoJSON 的 FeatureCollection）原样返回 */
function unwrap<T>(response: AxiosResponse): T {
  const body: unknown = response.data
  return (isEnvelope(body) ? body.data : body) as T
}

export default service

export function get<T>(url: string, params?: object, config?: { silent?: boolean }): Promise<T> {
  return service.get(url, { params, ...config }).then((res) => unwrap<T>(res))
}
export function post<T>(url: string, data?: object, config?: { silent?: boolean }): Promise<T> {
  return service.post(url, data, config).then((res) => unwrap<T>(res))
}
