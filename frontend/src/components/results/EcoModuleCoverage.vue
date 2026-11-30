<template>
  <div class="eco-coverage-section">
    <h4>{{ $t('results.ecoCoverageTitle') }}</h4>
    <p class="eco-coverage-desc">{{ $t('results.ecoCoverageDesc') }}</p>

    <div v-if="loading" class="loading">{{ $t('common.loading') }}</div>
    <div v-else-if="error" class="error-text">{{ error }}</div>
    <template v-else-if="coverage">
      <p v-if="coverage.modules_source && coverage.modules_source !== 'file'" class="eco-coverage-desc">
        {{ $t('results.ecoCoverageDetected', { method: coverage.modules_source }) }}
      </p>

      <div class="eco-coverage-facts">
        <div class="eco-coverage-fact">
          <strong>{{ coverage.n_in_network }} / {{ coverage.n_features }}</strong>
          <span>{{ $t('results.ecoCoverageInNetwork', { models: coverage.n_models }) }}</span>
        </div>
        <div class="eco-coverage-fact">
          <strong>{{ coverage.modules_hit }} / {{ coverage.modules_total }}</strong>
          <span>
            {{ $t('results.ecoCoverageModulesHit') }}
            <template v-if="coverage.expected_modules_hit != null">{{ $t('results.ecoCoverageExpected', { value: coverage.expected_modules_hit.toFixed(1) }) }}</template>
          </span>
        </div>
        <div v-if="coverage.top_share != null" class="eco-coverage-fact">
          <strong>{{ pct(coverage.top_share) }}</strong>
          <span>
            {{ $t('results.ecoCoverageTopShare') }}
            <template v-if="coverage.expected_top_share != null">{{ $t('results.ecoCoverageExpectedP', { value: pct(coverage.expected_top_share), p: formatP(coverage.p_concentrated) }) }}</template>
          </span>
        </div>
      </div>

      <div class="eco-coverage-table-wrap">
        <table class="eco-coverage-table">
          <thead>
            <tr>
              <th>{{ $t('results.ecoModule') }}</th>
              <th>{{ $t('results.ecoCoverageSize') }}</th>
              <th>{{ $t('results.ecoCoverageUsed') }}</th>
              <th>{{ classLabelAt(1) }} / {{ classLabelAt(0) }}</th>
              <th>{{ $t('results.ecoCoverageP') }}</th>
              <th>{{ $t('results.ecoCoverageTop') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="mod in shownModules" :key="mod.id">
              <td>
                <span class="eco-coverage-module">
                  <span class="eco-coverage-dot" :style="{ background: mod.color }"></span>
                  {{ $t('results.ecoModule') }} {{ mod.id + 1 }}
                </span>
              </td>
              <td>{{ mod.size }}</td>
              <td>
                <span class="eco-coverage-bar">
                  <span class="eco-coverage-track" :style="{ width: (100 * mod.size / maxSize) + 'px' }">
                    <span class="eco-coverage-fill" :style="{ width: (mod.size ? 100 * mod.hits / mod.size : 0) + '%', background: mod.color }"></span>
                  </span>
                  <span class="eco-coverage-count">{{ mod.hits }}</span>
                </span>
              </td>
              <td>{{ mod.n_class1 }} / {{ mod.n_class0 }}</td>
              <td :class="{ 'eco-coverage-strong': mod.p_enrichment != null && mod.p_enrichment < 0.05 }">{{ mod.p_enrichment != null ? formatP(mod.p_enrichment) : '—' }}</td>
              <td class="eco-coverage-species">{{ mod.top_features.map(f => f.species).join(', ') || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <button
        v-if="hiddenModules > 0"
        type="button"
        class="btn-sm btn-outline"
        @click="showAll = true"
      >
        {{ $t('results.ecoCoverageShowAll', { n: hiddenModules }) }}
      </button>

      <p v-if="coverage.n_outside > 0" class="eco-coverage-desc">
        <strong>{{ $t('results.ecoCoverageOutside', { n: coverage.n_outside }) }}</strong>
        {{ outsideWhy }}
        {{ coverage.outside.slice(0, 8).map(f => `${f.species} (${pct(f.prevalence)})`).join(', ') }}
      </p>
      <p class="eco-coverage-desc">{{ $t('results.ecoCoverageNote') }}</p>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { api } from '../../api'
import { apiError } from '../../utils/apiError'

/**
 * How the features of a job's best models are spread over the modules (guilds) of a
 * network: the computed co-abundance network (params = its settings) or an uploaded /
 * reference one (params = { network_id, network_source }).
 */
const props = defineProps({
  projectId: { type: String, required: true },
  jobId: { type: String, required: true },
  params: { type: Object, required: true },
  classLabels: { type: Array, default: () => [] },
  /** Why a model feature can be missing from this network. */
  outsideWhy: { type: String, default: '' },
})

const { t } = useI18n()

const coverage = ref(null)
const loading = ref(false)
const error = ref(null)
const showAll = ref(false)
let request = 0

/** Modules with no model feature are folded away once there are many modules. */
const MAX_ROWS = 12
const ranked = computed(() => {
  const mods = coverage.value?.modules || []
  return mods.length <= MAX_ROWS ? mods : [...mods].sort((a, b) => b.hits - a.hits || b.size - a.size)
})
const shownModules = computed(() => (showAll.value ? ranked.value : ranked.value.slice(0, MAX_ROWS)))
const hiddenModules = computed(() => ranked.value.length - shownModules.value.length)
const maxSize = computed(() => Math.max(1, ...(coverage.value?.modules || []).map(m => m.size)))

function classLabelAt(i) {
  return props.classLabels?.[i] || t('data.classN', { label: i })
}
function pct(v) {
  return (v * 100).toFixed(v > 0 && v < 0.1 ? 1 : 0) + '%'
}
function formatP(p) {
  if (p == null) return '—'
  return p < 0.001 ? '<0.001' : p.toFixed(3)
}

async function load() {
  const current = ++request
  loading.value = true
  error.value = null
  showAll.value = false
  try {
    const { data } = await api.dataExplore.fbmModuleCoverage(props.projectId, {
      params: { job_id: props.jobId, ...props.params },
    })
    // A slower answer for older settings must not replace a newer one.
    if (current === request) coverage.value = data
  } catch (err) {
    if (current === request) {
      coverage.value = null
      error.value = apiError(err)
    }
  } finally {
    if (current === request) loading.value = false
  }
}

onMounted(load)
watch(() => [props.projectId, props.jobId, JSON.stringify(props.params)], load)
</script>

<style scoped>
.eco-coverage-section {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border, #ddd);
}
.eco-coverage-section h4 {
  margin: 0 0 0.25rem;
  font-size: 0.9rem;
}
.eco-coverage-desc {
  font-size: 0.82rem;
  color: var(--text-secondary, #666);
  margin: 0 0 0.75rem;
}
.eco-coverage-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 2rem;
  margin-bottom: 0.75rem;
}
.eco-coverage-fact {
  display: flex;
  flex-direction: column;
  max-width: 18rem;
  font-size: 0.82rem;
  color: var(--text-secondary, #666);
}
.eco-coverage-fact strong {
  font-size: 1.15rem;
  color: var(--text-primary, #222);
  font-variant-numeric: tabular-nums;
}
.eco-coverage-table-wrap {
  overflow-x: auto;
  margin-bottom: 0.75rem;
}
.eco-coverage-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.82rem;
}
.eco-coverage-table th,
.eco-coverage-table td {
  text-align: left;
  padding: 0.4rem 0.6rem;
  border-bottom: 1px solid var(--border, #eee);
}
.eco-coverage-table th {
  font-weight: 600;
  color: var(--text-secondary, #666);
  background: var(--bg-surface-alt, #fafafa);
}
.eco-coverage-table tr:hover {
  background: var(--bg-hover, #f5f5f5);
}
.eco-coverage-module,
.eco-coverage-bar {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  white-space: nowrap;
}
.eco-coverage-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
}
.eco-coverage-track {
  display: inline-block;
  height: 12px;
  min-width: 6px;
  border-radius: 3px;
  background: var(--bg-hover, #eee);
  overflow: hidden;
}
.eco-coverage-fill {
  display: block;
  height: 100%;
}
.eco-coverage-count {
  font-size: 0.78rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.eco-coverage-strong {
  font-weight: 600;
}
.btn-sm {
  padding: 0.3rem 0.7rem;
  border-radius: 4px;
  font-size: 0.75rem;
  cursor: pointer;
}
.btn-outline {
  background: transparent;
  border: 1px solid var(--border, #ccc);
  color: var(--text-secondary, #666);
}
.btn-outline:hover {
  color: var(--text-primary, #222);
}
.eco-coverage-species {
  color: var(--text-secondary, #666);
}
</style>
