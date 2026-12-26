<script setup lang="ts">
// 对话列：示例库 + 消息流（Markdown / 流式光标 / 中断标记）+ 输入框 + 滚动跟随
//
// 受控组件：不直接碰 store，只吃 props、吐事件。
// 好处是这层可以脱离 Pinia 单独渲染测试，也不会偷偷改别处的状态。
import { nextTick, ref, watch } from 'vue'
import ChartPanel from '@/components/ChartPanel.vue'
import { renderMarkdown } from '@/utils/markdown'
import type { ChatMessage, ExampleGroup } from '@/types'

const props = defineProps<{
  /** 当前会话标题 */
  title: string
  messages: ChatMessage[]
  loading: boolean
  isStreaming: boolean
  /** 未检测到 API Key，正在用内置 Mock */
  mockMode: boolean
  exampleGroups: ExampleGroup[]
}>()

const emit = defineEmits<{
  send: [text: string]
  stop: []
  clear: []
}>()

const input = ref('')
const bodyRef = ref<HTMLElement | null>(null)

function send() {
  const text = input.value
  if (!text.trim() || props.loading) return
  emit('send', text)
  input.value = ''
}

function pickExample(text: string) {
  input.value = text
  send()
}

/** Day11：助手消息按 Markdown 渲染，用户消息保持原样 */
function renderMessage(role: string, content: string): string {
  return role === 'assistant' ? renderMarkdown(content) : ''
}

// 消息变化时滚动到底部，保证最新一轮可见
watch(
  () => [props.messages.length, props.loading, props.messages.map((m) => m.content).join('')],
  () => {
    void nextTick(() => {
      const el = bodyRef.value
      if (el) el.scrollTop = el.scrollHeight
    })
  }
)
</script>

<template>
  <div class="chat-col">
    <ChartPanel title="AI 自然语言出图（LLM → 配置 JSON → 校验 → 渲染）">
      <div class="chat-toolbar">
        <span class="cur-title">{{ title }}</span>
        <button class="ghost" :disabled="!messages.length" @click="emit('clear')">清空对话</button>
      </div>

      <div ref="bodyRef" class="chat-body">
        <p v-if="mockMode" class="tip">
          演示模式：未检测到有效 API Key，正在使用内置 Mock（在 <code>.env.local</code>
          配置后可接入真实大模型）。
        </p>

        <!-- Day10：示例库分组 -->
        <div v-if="!messages.length" class="examples">
          <div v-for="g in exampleGroups" :key="g.name" class="example-group">
            <span class="label">{{ g.name }}</span>
            <button v-for="ex in g.items" :key="ex" class="chip" @click="pickExample(ex)">
              {{ ex }}
            </button>
          </div>
        </div>

        <!-- Day11：助手消息按 Markdown 渲染；流式中显示光标；中断后标注 -->
        <div v-for="(m, i) in messages" :key="i" :class="['msg', m.role]">
          <div
            v-if="m.role === 'assistant'"
            class="md"
            v-html="renderMessage(m.role, m.content)"
          ></div>
          <template v-else>{{ m.content }}</template>
          <span v-if="m.streaming" class="caret"></span>
          <span v-if="m.interrupted" class="interrupted">（已中断）</span>
        </div>
        <div v-if="loading" class="msg assistant typing">AI 正在生成图表…</div>
      </div>
    </ChartPanel>

    <div class="input-bar">
      <input
        v-model="input"
        placeholder="用一句话描述你想看的图表，例如：用饼图展示产业结构占比"
        @keyup.enter="send"
      />
      <button v-if="!isStreaming" :disabled="loading" @click="send">生成图表</button>
      <button v-else class="stop-btn" @click="emit('stop')">停止</button>
    </div>
  </div>
</template>

<style scoped>
.chat-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.chat-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
  padding-bottom: 6px;
  border-bottom: 1px dashed var(--color-blue-a25);
}
.cur-title {
  font-size: 13px;
  color: var(--color-accent-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ghost {
  flex: none;
  padding: 3px 10px;
  font-size: 12px;
  color: var(--color-text-secondary);
  background: transparent;
  border: 1px solid var(--color-blue-a30);
  border-radius: 4px;
  cursor: pointer;
}
.ghost:hover:not(:disabled) {
  color: var(--color-accent);
  border-color: var(--color-accent);
}
.ghost:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.chat-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.tip {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-bottom: 10px;
  line-height: 1.5;
}
.tip code {
  color: var(--color-accent);
}
.examples {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}
.example-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.examples .label {
  font-size: 12px;
  color: var(--color-text-muted);
  min-width: 28px;
}
.chip {
  padding: 4px 10px;
  font-size: 12px;
  color: var(--color-text-secondary);
  background: var(--color-blue-a10);
  border: 1px solid var(--color-blue-a30);
  border-radius: 20px;
  cursor: pointer;
  transition: all 0.2s;
}
.chip:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}
.msg {
  padding: 8px 12px;
  margin-bottom: 8px;
  border-radius: 8px;
  max-width: 85%;
  font-size: 14px;
  line-height: 1.5;
}
.msg.user {
  background: var(--color-accent-a15);
  color: var(--color-text-primary);
  margin-left: auto;
}
.msg.assistant {
  background: var(--color-success-a10);
  color: var(--color-success-text);
}
.typing {
  color: var(--color-text-secondary);
}
/* Day11：流式光标 */
.caret {
  display: inline-block;
  width: 2px;
  height: 1em;
  margin-left: 2px;
  vertical-align: text-bottom;
  background: var(--color-accent);
  animation: blink 1s steps(2, start) infinite;
}
@keyframes blink {
  to {
    visibility: hidden;
  }
}
.interrupted {
  margin-left: 6px;
  font-size: 12px;
  color: var(--color-warning);
  opacity: 0.9;
}
/* Day11：Markdown 渲染样式 */
.md :deep(p) {
  margin: 0 0 8px;
}
.md :deep(p:last-child) {
  margin-bottom: 0;
}
.md :deep(h1),
.md :deep(h2),
.md :deep(h3),
.md :deep(h4) {
  margin: 10px 0 6px;
  font-size: 15px;
  font-weight: 600;
  color: var(--color-accent-strong);
  line-height: 1.4;
}
.md :deep(h1) {
  font-size: 17px;
}
.md :deep(h2) {
  font-size: 16px;
}
.md :deep(ul),
.md :deep(ol) {
  margin: 0 0 8px;
  padding-left: 20px;
}
.md :deep(li) {
  margin: 2px 0;
}
.md :deep(code) {
  padding: 1px 5px;
  font-size: 12px;
  color: var(--color-accent);
  background: var(--color-surface-overlay-strong);
  border-radius: 3px;
}
.md :deep(pre) {
  margin: 0 0 8px;
  padding: 10px;
  overflow-x: auto;
  background: var(--color-surface-overlay-strong);
  border: 1px solid var(--color-blue-a20);
  border-radius: 6px;
}
.md :deep(pre code) {
  padding: 0;
  color: var(--color-accent-strong);
  background: transparent;
}
.md :deep(blockquote) {
  margin: 0 0 8px;
  padding: 4px 10px;
  font-size: 13px;
  color: var(--color-text-dim);
  border-left: 3px solid var(--color-accent-a50);
  background: var(--color-blue-a06);
}
.md :deep(a) {
  color: var(--color-accent);
  text-decoration: underline;
}
.md :deep(strong) {
  color: var(--color-accent-ghost);
  font-weight: 600;
}
.md :deep(hr) {
  margin: 10px 0;
  border: none;
  border-top: 1px dashed var(--color-blue-a30);
}
.stop-btn {
  background: var(--color-danger-strong) !important;
  color: var(--color-text-inverse) !important;
}
.input-bar {
  display: flex;
  gap: 10px;
}
.input-bar input {
  flex: 1;
  padding: 10px;
  background: var(--color-surface-panel-strong);
  border: 1px solid var(--color-blue-a30);
  border-radius: 6px;
  color: var(--color-text-primary);
  outline: none;
}
.input-bar input:focus {
  border-color: var(--color-accent);
}
.input-bar button {
  padding: 10px 20px;
  background: var(--color-accent);
  border: none;
  border-radius: 6px;
  color: var(--color-bg-base);
  font-weight: 600;
  cursor: pointer;
}
.input-bar button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
