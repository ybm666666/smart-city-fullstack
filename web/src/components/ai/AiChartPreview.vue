<script setup lang="ts">
// 图表预览区：渲染 ConfigChart + 本地微调（改标题 / 换类型 / 增删数据）+ 错误提示 + 配置 JSON
//
// 从 AiChatView 拆出来：这一栏只关心「有一份 ChartConfig 之后的事」，
// 与对话、会话管理无关，所以用一个 props 进 / 事件出的受控组件表达最清楚。
import { computed, ref } from 'vue'
import ChartPanel from '@/components/ChartPanel.vue'
import ConfigChart from '@/components/ConfigChart.vue'
import PanelState from '@/components/PanelState.vue'
import type { RefineAction } from '@/utils/chartOps'
import type { ChartConfig, ChartType } from '@/types'

const props = defineProps<{
  /** 当前图表配置（null = 还没出图） */
  chartConfig: ChartConfig | null
  /** 是否正在出图 */
  loading: boolean
  /** 当前显示的是否为降级兜底的默认图表 */
  usedFallback: boolean
  /** 最近一次错误是否值得重试 */
  canRetry: boolean
  /** 最近一次错误提示 */
  error: string | null
}>()

const emit = defineEmits<{
  retry: []
  refine: [action: RefineAction]
}>()

const TYPE_OPTIONS: { value: ChartType; label: string }[] = [
  { value: 'line', label: '折线图' },
  { value: 'bar', label: '柱状图' },
  { value: 'pie', label: '饼图' },
  { value: 'scatter', label: '散点图' },
  { value: 'radar', label: '雷达图' },
  { value: 'funnel', label: '漏斗图' },
  { value: 'gauge', label: '仪表盘' }
]

const titleDraft = ref('')
const showJson = ref(false)

const configJson = computed(() =>
  props.chartConfig ? JSON.stringify(props.chartConfig, null, 2) : ''
)

function applyTitle() {
  const t = titleDraft.value.trim()
  if (!t) return
  emit('refine', { kind: 'setTitle', title: t })
  titleDraft.value = ''
}

function onTypeChange(e: Event) {
  emit('refine', { kind: 'changeType', type: (e.target as HTMLSelectElement).value as ChartType })
}
</script>

<template>
  <div class="preview-col">
    <ChartPanel title="图表预览">
      <PanelState v-if="loading" loading />
      <template v-else-if="chartConfig">
        <div v-if="usedFallback" class="warn">
          <span>出图失败，已降级展示默认图表</span>
          <button v-if="canRetry" class="retry-btn" @click="emit('retry')">重试</button>
        </div>
        <div class="preview-body">
          <ConfigChart :config="chartConfig" />
        </div>
      </template>
      <PanelState v-else empty empty-text="说出你的需求，AI 会在这里渲染图表" />
    </ChartPanel>

    <!-- Day9：微调栏 -->
    <div v-if="chartConfig" class="refine-bar">
      <span class="refine-label">微调：</span>
      <input
        v-model="titleDraft"
        class="title-input"
        placeholder="修改图表标题"
        @keyup.enter="applyTitle"
      />
      <button class="mini" @click="applyTitle">改标题</button>
      <select class="type-select" :value="chartConfig.type" @change="onTypeChange">
        <option v-for="t in TYPE_OPTIONS" :key="t.value" :value="t.value">{{ t.label }}</option>
      </select>
      <button class="mini" @click="emit('refine', { kind: 'appendPoint' })">＋ 加数据</button>
      <button class="mini" @click="emit('refine', { kind: 'removeLast' })">－ 删末项</button>
    </div>

    <!-- Day10：错误提示 + 重试 -->
    <div v-if="error && canRetry" class="error-box">
      <span class="error-text">最近一次错误：{{ error }}</span>
      <button class="retry-btn" @click="emit('retry')">重试</button>
    </div>
    <p v-else-if="error" class="err">最近一次错误：{{ error }}</p>

    <div v-if="chartConfig" class="json-box">
      <button class="json-toggle" @click="showJson = !showJson">
        {{ showJson ? '收起' : '查看' }}配置 JSON
      </button>
      <pre v-if="showJson" class="json">{{ configJson }}</pre>
    </div>
  </div>
</template>

<style scoped>
.preview-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.preview-body {
  flex: 1;
  min-height: 0;
}
.warn {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--color-warning-strong);
  margin-bottom: 6px;
}
/* Day9：微调栏 */
.refine-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  background: var(--color-surface-panel);
  border: 1px solid var(--color-blue-a20);
  border-radius: 6px;
}
.refine-label {
  font-size: 12px;
  color: var(--color-text-secondary);
}
.title-input {
  flex: 1;
  min-width: 100px;
  padding: 5px 8px;
  font-size: 12px;
  background: var(--color-surface-overlay);
  border: 1px solid var(--color-blue-a30);
  border-radius: 4px;
  color: var(--color-text-primary);
  outline: none;
}
.type-select {
  padding: 5px 8px;
  font-size: 12px;
  background: var(--color-surface-overlay);
  border: 1px solid var(--color-blue-a30);
  border-radius: 4px;
  color: var(--color-text-primary);
  outline: none;
}
.mini {
  padding: 5px 10px;
  font-size: 12px;
  color: var(--color-accent);
  background: var(--color-blue-a10);
  border: 1px solid var(--color-blue-a30);
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
}
.mini:hover {
  border-color: var(--color-accent);
}
/* Day10：错误提示 / 重试 */
.error-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--color-danger);
  background: var(--color-danger-bg);
  border: 1px solid var(--color-danger-border);
  border-radius: 6px;
}
.error-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.retry-btn {
  flex: none;
  padding: 2px 10px;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-bg-base);
  background: var(--color-warning);
  border: none;
  border-radius: 4px;
  cursor: pointer;
}
.retry-btn:hover {
  opacity: 0.85;
}
.json-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.json-toggle {
  align-self: flex-start;
  padding: 4px 12px;
  font-size: 12px;
  color: var(--color-text-secondary);
  background: transparent;
  border: 1px solid var(--color-blue-a30);
  border-radius: 4px;
  cursor: pointer;
}
.json {
  max-height: 200px;
  overflow: auto;
  padding: 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-accent-strong);
  background: var(--color-surface-overlay);
  border: 1px solid var(--color-blue-a20);
  border-radius: 6px;
  white-space: pre-wrap;
  word-break: break-all;
}
.err {
  font-size: 12px;
  color: var(--color-danger);
}
</style>
