/**
 * 测试环境补丁：保证 jsdom 测试里总有一个可用的 Web Storage。
 *
 * 背景：Node >= 25 在 globalThis 上原生提供 localStorage / sessionStorage，
 * 且不传 --localstorage-file 时读取就会抛 ERR_INVALID_ARG_VALUE。
 * vitest 2.x 的 jsdom 环境在把 window 的键挂到 global 时，遇到「global 上已存在」
 * 的键会保留 global 原值（localStorage 不在 vitest 的 KEYS 白名单里），
 * 于是原生实现盖掉了 jsdom 的实现，localStorage.clear() 直接抛错。
 *
 * 这里只在「现有实现不可用」时补一个内存版 Storage，node 环境的纯函数测试不受影响。
 */
function isUsable(name: 'localStorage' | 'sessionStorage'): boolean {
  try {
    const store = (globalThis as unknown as Record<string, unknown>)[name] as
      | Storage
      | undefined
    if (!store || typeof store.setItem !== 'function') return false
    store.setItem('__vitest_probe__', '1')
    store.removeItem('__vitest_probe__')
    return true
  } catch {
    return false
  }
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, String(value))
  }
}

if (typeof window !== 'undefined') {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    if (isUsable(name)) continue
    try {
      Object.defineProperty(globalThis, name, {
        value: createMemoryStorage(),
        configurable: true,
        writable: true
      })
    } catch {
      // 属性不可配置时只能放弃覆盖
    }
  }
}
