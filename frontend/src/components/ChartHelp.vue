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
    <div v-show="open" :id="panelId" :class="['chart-help-panel', { 'from-left': align === 'left' }]" role="note">
      <HelpBody />
    </div>
  </span>
</template>

<script setup>
/**
 * A "?" next to the title of a chart: a click opens a short explanation of what
 * the chart shows (its axes, how to read it) over the page. It closes on a click
 * elsewhere or on Escape.
 *
 * The text is written in a small subset of Markdown (utils/miniMarkdown.js):
 * "### Heading", "- item", **bold**, *italic*, `code`.
 */
import { h, onBeforeUnmount, onMounted, ref } from 'vue'
import { parseMarkdown } from '../utils/miniMarkdown'

const props = defineProps({
  /** The explanation, in Markdown. */
  text: { type: String, default: '' },
  /** Side of the "?" the panel is anchored to: 'right' (it opens leftwards) or 'left'. */
  align: { type: String, default: 'right' },
})

let _count = 0
const panelId = `chart-help-${++_count}`
const open = ref(false)
const rootEl = ref(null)

const inline = parts => parts.map(p => (p.bold ? h('strong', p.text) : p.italic ? h('em', p.text) : p.code ? h('code', p.text) : p.text))
const HelpBody = () => parseMarkdown(props.text).map(block => {
  if (block.type === 'heading') return h('p', { class: 'chart-help-heading' }, inline(block.inline))
  if (block.type === 'list') return h('ul', block.items.map(item => h('li', inline(item))))
  return h('p', inline(block.inline))
})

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
  width: min(30rem, 85vw);
  max-height: 70vh;
  overflow-y: auto;
  padding: 0.85rem 1rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-card);
  color: var(--text-body);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
  font-size: 0.85rem;
  font-weight: 400;
  line-height: 1.5;
  text-align: left;
}
.chart-help-panel.from-left { right: auto; left: 0; }
.chart-help-panel :deep(p) { margin: 0 0 0.5rem; }
.chart-help-panel :deep(.chart-help-heading) {
  margin: 0.75rem 0 0.3rem;
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
.chart-help-panel :deep(.chart-help-heading:first-child) { margin-top: 0; }
.chart-help-panel :deep(ul) { margin: 0 0 0.5rem; padding-left: 1.1rem; }
.chart-help-panel :deep(li) { margin-bottom: 0.25rem; }
.chart-help-panel :deep(strong) { color: var(--text-primary); font-weight: 600; }
.chart-help-panel :deep(code) { font-size: 0.8rem; }
.chart-help-panel :deep(> :last-child) { margin-bottom: 0; }
</style>
