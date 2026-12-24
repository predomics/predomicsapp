<template>
  <span ref="rootEl" class="chart-help">
    <button
      type="button"
      class="chart-help-button"
      :aria-label="$t('common.explainChart')"
      :title="$t('common.explainChart')"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="panelId"
      @click.stop="open = !open"
    >?</button>
    <span v-show="open" :id="panelId" :class="['chart-help-panel', { 'from-left': align === 'left' }]" role="note">
      <slot />
    </span>
  </span>
</template>

<script setup>
/**
 * A "?" next to the title of a chart: a click opens a short explanation of what
 * the chart shows (its axes, how to read it) over the page. It closes on a click
 * elsewhere or on Escape.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

defineProps({
  /** Side of the "?" the panel is anchored to: 'right' (it opens leftwards) or 'left'. */
  align: { type: String, default: 'right' },
})

let _count = 0
const panelId = `chart-help-${++_count}`
const open = ref(false)
const rootEl = ref(null)

function onDocumentClick(event) {
  if (open.value && rootEl.value && !rootEl.value.contains(event.target)) open.value = false
}
function onKeydown(event) {
  if (event.key === 'Escape') open.value = false
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.chart-help {
  position: relative;
  display: inline-flex;
  flex: none;
}
.chart-help-button {
  width: 1.35rem;
  height: 1.35rem;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--bg-card);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
}
.chart-help-button:hover,
.chart-help-button[aria-expanded='true'] { color: var(--accent); border-color: var(--accent); }
.chart-help-button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.chart-help-panel {
  position: absolute;
  z-index: 20;
  top: calc(100% + 0.4rem);
  right: 0;
  width: min(26rem, 80vw);
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-card);
  color: var(--text-body);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
  font-size: 0.85rem;
  font-weight: 400;
  line-height: 1.45;
  text-align: left;
  white-space: pre-line;
}
.chart-help-panel.from-left { right: auto; left: 0; }
</style>
