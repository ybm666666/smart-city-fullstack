import { reactive } from 'vue'

/**
 * 极简全局 Toast
 *
 * - 纯响应式数组，不依赖任何 UI 库（项目零 UI 组件依赖，不为一个提示引入 Element Plus）；
 * - 由 http.ts 的响应拦截器在请求异常时调用，页面里任何地方也可以手动 showToast；
 * - AppToast.vue 负责渲染，挂在 App.vue 根部，全站只渲染一次。
 */

export type ToastType = 'error' | 'success' | 'info'

export interface ToastItem {
  id: number
  type: ToastType
  message: string
}

export const toasts = reactive<ToastItem[]>([])

let seed = 0
// 同一时间最多显示 3 条，超出自动挤掉最早的，避免连续失败时刷屏
const MAX_TOASTS = 3
const DURATION = 3000

export function dismissToast(id: number): void {
  const idx = toasts.findIndex((t) => t.id === id)
  if (idx !== -1) toasts.splice(idx, 1)
}

export function showToast(message: string, type: ToastType = 'error', duration = DURATION): number {
  const text = String(message || '').trim() || '操作失败'
  // 去重：同一条提示还没消失时不重复弹
  const existed = toasts.find((t) => t.type === type && t.message === text)
  if (existed) return existed.id

  const id = ++seed
  toasts.push({ id, type, message: text })
  if (toasts.length > MAX_TOASTS) toasts.splice(0, toasts.length - MAX_TOASTS)

  if (typeof window !== 'undefined') {
    window.setTimeout(() => dismissToast(id), duration)
  }
  return id
}

export function clearToasts(): void {
  toasts.splice(0, toasts.length)
}
