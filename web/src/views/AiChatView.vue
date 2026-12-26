<script setup lang="ts">
// Day8：AI 自然语言出图 —— LLM/Mock → 配置 JSON → 校验 → 渲染
// Day9：多轮上下文 + 本地微调栏（改标题 / 换类型 / 增删数据）
// Day10：多会话管理（新建 / 切换 / 重命名 / 清空 / 删除 + 本地持久化）+ 示例库分组 + 错误提示与重试
// Day11：SSE 流式输出 + 中断生成 + 助手消息 Markdown 渲染
//
// 这一层只做「装配」：把 store 的状态分给三块互不关心的界面，把它们的动作回写进 store。
//   左：AiSessionSidebar —— 会话列表 / 重命名（自己管草稿态）
//   中：AiChatThread     —— 示例库 / 消息流 / 输入框（受控：props 进、事件出）
//   右：AiChartPreview   —— 图表预览 / 微调栏 / 错误与重试 / 配置 JSON
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import AiSessionSidebar from '@/components/ai/AiSessionSidebar.vue'
import AiChatThread from '@/components/ai/AiChatThread.vue'
import AiChartPreview from '@/components/ai/AiChartPreview.vue'
import { useAiStore } from '@/stores/ai'
import { DEFAULT_TITLE } from '@/utils/chatSession'

const store = useAiStore()
const {
  sessions,
  activeId,
  messages,
  loading,
  isStreaming,
  error,
  canRetry,
  chartConfig,
  usedFallback,
  mockMode,
  exampleGroups
} = storeToRefs(store)

const title = computed(() => store.activeSession?.title || DEFAULT_TITLE)

function onSend(text: string) {
  void store.send(text)
}
</script>

<template>
  <section class="ai">
    <!-- 最左：会话列表 -->
    <AiSessionSidebar
      :sessions="sessions"
      :active-id="activeId"
      @create="store.newSession()"
      @select="store.switchSession"
      @remove="store.deleteSession"
      @rename="store.renameSession"
    />

    <!-- 中：对话区 -->
    <AiChatThread
      :title="title"
      :messages="messages"
      :loading="loading"
      :is-streaming="isStreaming"
      :mock-mode="mockMode"
      :example-groups="exampleGroups"
      @send="onSend"
      @stop="store.stopStreaming()"
      @clear="store.clearMessages()"
    />

    <!-- 右：预览区 -->
    <AiChartPreview
      :chart-config="chartConfig"
      :loading="loading"
      :used-fallback="usedFallback"
      :can-retry="canRetry"
      :error="error"
      @retry="store.retry()"
      @refine="store.refine"
    />
  </section>
</template>

<style scoped>
.ai {
  flex: 1;
  display: flex;
  gap: 16px;
  min-height: 0;
}
@media (max-width: 1100px) {
  .ai {
    flex-direction: column;
  }
}
</style>
