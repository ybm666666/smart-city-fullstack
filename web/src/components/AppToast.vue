<script setup lang="ts">
/**
 * 全局 Toast 渲染层
 *
 * 仅消费 utils/toast.ts 里的响应式数组；点击可立即关闭。
 * 用 teleport 到 body，避免被大屏的 transform: scale 缩放影响字体大小。
 */
import { toasts, dismissToast } from '@/utils/toast'
</script>

<template>
  <teleport to="body">
    <div class="toast-stack" aria-live="polite">
      <div v-for="t in toasts" :key="t.id" :class="['toast', t.type]" @click="dismissToast(t.id)">
        <span class="dot" />
        <span class="text">{{ t.message }}</span>
      </div>
    </div>
  </teleport>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9999;
  display: flex;
  flex-direction: column;
  gap: 10px;
  pointer-events: none;
}
.toast {
  pointer-events: auto;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 220px;
  max-width: 420px;
  padding: 10px 16px;
  border-radius: 8px;
  font-size: 14px;
  line-height: 1.4;
  color: var(--color-text-primary);
  background: rgba(18, 28, 48, 0.95);
  border: 1px solid var(--color-blue-a30);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);
  animation: toast-in 0.2s ease-out;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-accent);
  flex: none;
}
.toast.error .dot {
  background: #ff6b6b;
}
.toast.success .dot {
  background: #3ddc97;
}
.toast.error {
  border-color: rgba(255, 107, 107, 0.5);
}
.toast.success {
  border-color: rgba(61, 220, 151, 0.5);
}
@keyframes toast-in {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
