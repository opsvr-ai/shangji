<script setup lang="ts">
import { computed } from 'vue'
import type { DashboardTrendPoint } from '@shared/types'

const props = defineProps<{ points: DashboardTrendPoint[] }>()

const W = 720
const H = 240
const PAD = { left: 38, right: 14, top: 14, bottom: 28 }
const innerW = W - PAD.left - PAD.right
const innerH = H - PAD.top - PAD.bottom

const total = computed(() =>
  props.points.reduce((sum, point) => sum + point.sent + point.replies + point.bounces + point.failed, 0),
)
const maxValue = computed(() =>
  Math.max(1, ...props.points.flatMap((point) => [point.sent, point.replies, point.bounces, point.failed])),
)
const top = computed(() => Math.max(4, Math.ceil(maxValue.value / 4) * 4))
const ticks = computed(() => [0, 1, 2, 3, 4].map((index) => Math.round((top.value / 4) * index)))

function x(index: number): number {
  const count = Math.max(1, props.points.length - 1)
  return PAD.left + (index / count) * innerW
}
function y(value: number): number {
  return PAD.top + innerH - (value / top.value) * innerH
}
function line(key: 'sent' | 'replies' | 'bounces' | 'failed'): string {
  return props.points.map((point, index) => `${x(index).toFixed(1)},${y(point[key]).toFixed(1)}`).join(' ')
}
function showLabel(index: number): boolean {
  return index === 0 || index === props.points.length - 1 || index % 5 === 0
}
const hasData = computed(() => total.value > 0)
const series = [
  { key: 'sent' as const, label: '发送', color: 'var(--brand)' },
  { key: 'replies' as const, label: '回复', color: 'var(--info)' },
  { key: 'bounces' as const, label: '退信', color: 'var(--danger)' },
  { key: 'failed' as const, label: '失败', color: 'var(--warn)' },
]
</script>

<template>
  <div class="trend-wrap">
    <div class="legend">
      <span v-for="item in series" :key="item.key" class="legend-item">
        <span class="swatch" :style="{ background: item.color }" />{{ item.label }}
      </span>
      <span class="spacer" />
      <span class="tiny muted">近 30 天</span>
    </div>

    <div v-if="!hasData" class="empty">
      <div class="empty-title">近 30 天还没有发送或回复记录</div>
      <div class="empty-text">发送第一封并收到回复后，这里会出现趋势线。</div>
    </div>

    <svg v-else :viewBox="`0 0 ${W} ${H}`" class="chart" role="img" aria-label="近 30 天发送、回复、退信、失败趋势">
      <g>
        <line
          v-for="tick in ticks"
          :key="`grid-${tick}`"
          :x1="PAD.left"
          :x2="W - PAD.right"
          :y1="y(tick)"
          :y2="y(tick)"
          stroke="var(--line)"
          stroke-dasharray="3 4"
        />
        <text
          v-for="tick in ticks"
          :key="`label-${tick}`"
          :x="PAD.left - 8"
          :y="y(tick) + 4"
          text-anchor="end"
          font-size="10"
          fill="var(--text-3)"
        >
          {{ tick }}
        </text>
      </g>

      <g v-for="item in series" :key="item.key">
        <polyline
          :points="line(item.key)"
          fill="none"
          :stroke="item.color"
          stroke-width="2"
          stroke-linejoin="round"
          stroke-linecap="round"
          :stroke-dasharray="item.key === 'failed' ? '4 4' : undefined"
        />
        <template v-for="(point, index) in points" :key="`${item.key}-${index}`">
          <circle
            v-if="point[item.key] > 0"
            :cx="x(index)"
            :cy="y(point[item.key])"
            r="2.2"
            :fill="item.color"
          >
            <title>{{ point.day }} · {{ item.label }} {{ point[item.key] }}</title>
          </circle>
        </template>
      </g>

      <text
        v-for="(point, index) in points"
        v-show="showLabel(index)"
        :key="`day-${point.day}`"
        :x="x(index)"
        :y="H - 8"
        text-anchor="middle"
        font-size="10"
        fill="var(--text-3)"
      >
        {{ point.day.slice(5) }}
      </text>
    </svg>
  </div>
</template>

<style scoped>
.trend-wrap {
  width: 100%;
}
.legend {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 8px;
  font-size: 11.5px;
  color: var(--text-2);
}
.legend .spacer {
  flex: 1;
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.swatch {
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.chart {
  width: 100%;
  height: auto;
  display: block;
}
.empty {
  padding: 34px 20px;
  text-align: center;
}
.empty-title {
  font-size: 13px;
  font-weight: 600;
}
.empty-text {
  font-size: 11.5px;
  color: var(--text-3);
  margin-top: 4px;
}
</style>
