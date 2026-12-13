<script setup lang="ts">
import { computed } from 'vue'
import {
  CATEGORY_LABEL,
  CATEGORY_TONE,
  MESSAGE_STATUS_LABEL,
  MESSAGE_STATUS_TONE,
  STATUS_LABEL,
  STATUS_TONE,
} from '@shared/constants'

const props = defineProps<{
  kind?: 'company' | 'message' | 'inbound' | 'plain'
  value: string
  label?: string
}>()

const tone = computed(() => {
  if (props.kind === 'message') return MESSAGE_STATUS_TONE[props.value] || 'muted'
  if (props.kind === 'inbound') return CATEGORY_TONE[props.value] || 'muted'
  if (props.kind === 'plain') return 'plain'
  return STATUS_TONE[props.value] || 'muted'
})

const text = computed(() => {
  if (props.label) return props.label
  if (props.kind === 'message') return MESSAGE_STATUS_LABEL[props.value] || props.value
  if (props.kind === 'inbound') return CATEGORY_LABEL[props.value] || props.value
  return STATUS_LABEL[props.value] || props.value
})
</script>

<template>
  <span class="pill" :class="tone">
    <span class="dot" />
    {{ text }}
  </span>
</template>
