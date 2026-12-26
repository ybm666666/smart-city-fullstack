<script setup lang="ts">
// Day10：会话列表栏 —— 新建 / 切换 / 重命名 / 删除
//
// 从 AiChatView 里拆出来的：重命名的「草稿态」只属于这一栏，
// 视图层不该为了一个输入框去管理 renamingId / renameText 两份状态。
import { nextTick, ref } from 'vue'
import { DEFAULT_TITLE } from '@/utils/chatSession'
import type { ChatSession } from '@/types'

defineProps<{
  sessions: ChatSession[]
  activeId: string
}>()

const emit = defineEmits<{
  create: []
  select: [id: string]
  remove: [id: string]
  rename: [id: string, title: string]
}>()

const renamingId = ref<string | null>(null)
const renameText = ref('')
// 重命名输入框只在「正在改名的那一项」里出现，用组件根节点限定查找范围，不污染全局选择器
const rootEl = ref<HTMLElement | null>(null)

function startRename(id: string, title: string) {
  renamingId.value = id
  renameText.value = title === DEFAULT_TITLE ? '' : title
  void nextTick(() => {
    const el = rootEl.value?.querySelector<HTMLInputElement>('.rename-input')
    el?.focus()
    el?.select()
  })
}

function commitRename() {
  if (!renamingId.value) return
  emit('rename', renamingId.value, renameText.value)
  cancelRename()
}

function cancelRename() {
  renamingId.value = null
  renameText.value = ''
}

function titleOf(title: string) {
  return title || DEFAULT_TITLE
}
</script>

<template>
  <aside ref="rootEl" class="session-col">
    <button class="new-btn" @click="emit('create')">＋ 新建对话</button>

    <ul class="session-list">
      <li
        v-for="s in sessions"
        :key="s.id"
        :class="['session-item', { active: s.id === activeId }]"
        @click="emit('select', s.id)"
      >
        <input
          v-if="renamingId === s.id"
          v-model="renameText"
          class="rename-input"
          placeholder="输入会话名称"
          @click.stop
          @keyup.enter="commitRename"
          @keyup.esc="cancelRename"
          @blur="commitRename"
        />
        <template v-else>
          <span class="session-title" :title="titleOf(s.title)">{{ titleOf(s.title) }}</span>
          <span class="session-actions">
            <button class="icon-btn" title="重命名" @click.stop="startRename(s.id, s.title)">
              ✎
            </button>
            <button class="icon-btn" title="删除" @click.stop="emit('remove', s.id)">✕</button>
          </span>
        </template>
      </li>
    </ul>

    <p class="session-count">共 {{ sessions.length }} 个对话 · 本地保存</p>
  </aside>
</template>

<style scoped>
.session-col {
  width: 196px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  background: var(--color-surface-panel);
  border: 1px solid var(--color-blue-a30);
  border-radius: 8px;
  min-height: 0;
}
.new-btn {
  padding: 8px 10px;
  font-size: 13px;
  color: var(--color-bg-base);
  background: var(--color-accent);
  border: none;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
}
.new-btn:hover {
  opacity: 0.88;
}
.session-list {
  list-style: none;
  margin: 0;
  padding: 0;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.session-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 8px;
  border-radius: 6px;
  font-size: 13px;
  color: var(--color-text-secondary);
  cursor: pointer;
  border: 1px solid transparent;
}
.session-item:hover {
  background: var(--color-blue-a12);
  color: var(--color-accent-pale);
}
.session-item.active {
  background: var(--color-accent-a16);
  border-color: var(--color-accent-a50);
  color: var(--color-accent);
}
.session-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.session-actions {
  display: none;
  gap: 2px;
}
.session-item:hover .session-actions,
.session-item.active .session-actions {
  display: flex;
}
.icon-btn {
  width: 20px;
  height: 20px;
  padding: 0;
  line-height: 1;
  font-size: 12px;
  color: var(--color-text-secondary);
  background: transparent;
  border: 1px solid var(--color-blue-a30);
  border-radius: 4px;
  cursor: pointer;
}
.icon-btn:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}
.rename-input {
  width: 100%;
  padding: 3px 6px;
  font-size: 13px;
  color: var(--color-text-primary);
  background: var(--color-surface-overlay-heavy);
  border: 1px solid var(--color-accent);
  border-radius: 4px;
  outline: none;
}
.session-count {
  font-size: 11px;
  color: var(--color-text-muted);
  text-align: center;
}
@media (max-width: 1100px) {
  .session-col {
    width: auto;
    max-height: 170px;
  }
}
</style>
