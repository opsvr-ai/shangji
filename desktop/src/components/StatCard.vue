<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  label: string
  value: number | string
  unit?: string
  foot?: string
  bar?: number
  accent?: 'brand' | 'info' | 'warn'
}>()

const barWidth = computed(() => `${Math.max(0, Math.min(100, props.bar ?? 0))}%`)
</script>

<template>
  <div class="stat">
    <div class="stat-label">{{ label }}</div>
    <div class="stat-value">
      {{ value }}<span v-if="unit" class="stat-unit">{{ unit }}</span>
    </div>
    <div v-if="bar !== undefined" class="stat-bar">
      <span :style="{ width: barWidth, background: accent === 'warn' ? 'linear-gradient(90deg,#f59e0b,#b45309)' : undefined }" />
    </div>
    <div v-else class="stat-foot">{{ foot }}</div>
  </div>
</template>
