import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

/**
 * Day15：单元测试配置。
 *
 * - 纯函数测试（utils/）跑在 node 环境，启动快；
 * - 组件测试用文件顶部的 `// @vitest-environment jsdom` 注释单独切到 jsdom，
 *   只需 @vue/test-utils + 这里的 vue 插件，不影响纯函数测试的速度。
 */
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.ts'],
    setupFiles: ['tests/setup.ts']
  }
})
