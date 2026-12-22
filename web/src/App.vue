<script setup lang="ts">
import DashboardLayout from '@/layouts/DashboardLayout.vue'
import AppToast from '@/components/AppToast.vue'
</script>

<template>
  <DashboardLayout />
  <!-- 全局轻提示：axios 拦截器在请求异常时统一触发，teleport 到 body 不受大屏缩放影响 -->
  <AppToast />
</template>
