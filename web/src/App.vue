<script setup lang="ts">
import { onMounted } from 'vue'
import DashboardLayout from '@/layouts/DashboardLayout.vue'
import AppToast from '@/components/AppToast.vue'
import { refreshLlmStatus } from '@/api/llm'

// 启动就问一次「服务端有没有配大模型」（只拿布尔值，Key 不会下发到浏览器）
onMounted(() => void refreshLlmStatus())
</script>

<template>
  <DashboardLayout />
  <!-- 全局轻提示：axios 拦截器在请求异常时统一触发，teleport 到 body 不受大屏缩放影响 -->
  <AppToast />
</template>
