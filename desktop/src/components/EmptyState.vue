<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{
  title: string
  text?: string
  icon?: Component
}>()
</script>

<template>
  <div class="empty">
    <div v-if="icon" class="empty-icon">
      <el-icon><component :is="icon" /></el-icon>
    </div>
    <div class="empty-title">{{ title }}</div>
    <div v-if="text" class="empty-text">{{ text }}</div>
    <slot />
  </div>
</template>
