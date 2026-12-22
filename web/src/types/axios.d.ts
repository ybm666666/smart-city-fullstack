// 扩展 axios 请求配置：允许传入 silent 关闭响应拦截器的统一 toast 提示
// （单独放一个 .d.ts，避免 env.d.ts 变成模块文件而丢失全局 ImportMetaEnv 声明）
import 'axios'

declare module 'axios' {
  export interface AxiosRequestConfig {
    /** 为 true 时请求异常不弹全局 toast（由调用方自行处理错误） */
    silent?: boolean
  }
}
