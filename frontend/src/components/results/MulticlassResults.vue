<template>
  <div class="sub-content mc" v-if="mc">
    <p class="mc-intro">
      {{ $t('results.mcIntro', { classes: classes.length, models: submodels.length }) }}
      {{ $t(`results.mcStrategy.${mc.strategy}`) }}
      {{ $t(`results.mcAggregation.${mc.aggregation}`) }}
    </p>

    <!-- Headline numbers, on the samples the model did not learn from when there are some -->
    <div class="mc-facts">
      <div class="mc-fact">
        <strong>{{ pct(scored.accuracy) }}</strong>
        <span>{{ $t('results.mcAccuracy') }}</span>
      </div>
      <div class="mc-fact">
        <strong>{{ pct(scored.balanced_accuracy) }}</strong>
        <span>{{ $t('results.mcBalancedAccuracy') }}</span>
      </div>
      <div class="mc-fact">
        <strong>{{ num(scored.macro_f1) }}</strong>
        <span>{{ $t('results.mcMacroF1') }}</span>
      </div>
      <div class="mc-fact">
        <strong>{{ mc.k }}</strong>
        <span>{{ $t('results.mcFeatures') }}</span>
      </div>
    </div>
    <p class="mc-note" :class="{ warn: !mc.test }">{{ scoredNote }}</p>

    <!-- Training against test, metric by metric -->
    <section class="mc-section">
      <h3>{{ $t('results.mcPerformance') }}</h3>
      <div class="mc-table-wrap">
        <table class="mc-table">
          <thead>
            <tr>
              <th scope="col">{{ $t('results.mcMetric') }}</th>
              <th scope="col" class="num">{{ $t('results.mcTrain') }} (n={{ mc.train.n }})</th>
              <th scope="col" class="num" v-if="mc.test">{{ testLabel }} (n={{ mc.test.n }})</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in metricRows" :key="row.key">
              <th scope="row">{{ row.label }}</th>
              <td class="num">{{ row.format(mc.train[row.key]) }}</td>
              <td class="num" v-if="mc.test">{{ row.format(mc.test[row.key]) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Confusion matrix -->
    <section class="mc-section">
      <div class="mc-section-head">
        <h3>{{ $t('results.mcConfusion') }}</h3>
        <div class="mc-toggle" v-if="mc.test" role="group" :aria-label="$t('results.mcSampleSet')">
          <button type="button" :class="{ active: shown === 'test' }" :aria-pressed="shown === 'test' ? 'true' : 'false'" @click="shown = 'test'">{{ testLabel }}</button>
          <button type="button" :class="{ active: shown === 'train' }" :aria-pressed="shown === 'train' ? 'true' : 'false'" @click="shown = 'train'">{{ $t('results.mcTrain') }}</button>
        </div>
      </div>
      <p class="mc-desc">{{ $t('results.mcConfusionDesc') }}</p>
      <div class="mc-table-wrap">
        <table class="mc-table mc-confusion">
          <thead>
            <tr>
              <th scope="col">{{ $t('results.mcTrueClass') }}</th>
              <th scope="col" class="num" v-for="name in classes" :key="name">{{ name }}</th>
              <th scope="col" class="num mc-side">{{ $t('results.mcRecall') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, r) in shownMetrics.confusion" :key="classes[r]">
              <th scope="row">{{ classes[r] }}</th>
              <td
                v-for="(count, p) in row"
                :key="classes[p]"
                class="num mc-cell"
                :class="{ diagonal: r === p }"
                :style="{ background: cellColor(count, row) }"
                :title="$t('results.mcCellTitle', { n: count, real: classes[r], predicted: classes[p] })"
              >{{ count }}</td>
              <td class="num mc-side">{{ pct(shownMetrics.recall[r]) }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{{ $t('results.mcPrecision') }}</th>
              <td class="num mc-side" v-for="(name, p) in classes" :key="name">{{ pct(shownMetrics.precision[p]) }}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>

    <!-- The two-class models behind the classifier -->
    <section class="mc-section">
      <h3>{{ $t('results.mcSubmodels') }}</h3>
      <p class="mc-desc">{{ $t('results.mcSubmodelsDesc') }}</p>
      <div class="mc-table-wrap">
        <table class="mc-table">
          <thead>
            <tr>
              <th scope="col">{{ $t('results.mcProblem') }}</th>
              <th scope="col">{{ $t('results.mcModel') }}</th>
              <th scope="col" class="num">k</th>
              <th scope="col" class="num">{{ $t('results.mcTrainAuc') }}</th>
              <th scope="col" class="num" v-if="mc.test">{{ $t('results.mcTestAuc', { set: testLabel }) }}</th>
              <th scope="col"><span class="sr-only">{{ $t('results.mcDetails') }}</span></th>
            </tr>
          </thead>
          <tbody>
            <template v-for="sub in submodels" :key="sub.index">
              <tr>
                <th scope="row" class="mc-problem">
                  {{ sub.positive_label }} <span class="mc-vs">{{ $t('results.mcVs') }}</span> {{ sub.negative_label ?? $t('results.mcTheRest') }}
                </th>
                <td>
                  <code class="mc-formula">{{ formulaOf(sub) }}</code>
                  <span class="mc-kind">{{ sub.metrics.language }} · {{ sub.metrics.data_type }}</span>
                </td>
                <td class="num">{{ sub.metrics.k }}</td>
                <td class="num">{{ num(sub.train_auc) }}</td>
                <td class="num" v-if="mc.test">{{ num(sub.test_auc) }}</td>
                <td class="num">
                  <button
                    type="button"
                    class="btn-sm btn-outline"
                    :aria-expanded="opened === sub.index ? 'true' : 'false'"
                    @click="opened = opened === sub.index ? null : sub.index"
                  >{{ opened === sub.index ? $t('results.mcHide') : $t('results.mcDetails') }}</button>
                </td>
              </tr>
              <tr v-if="opened === sub.index" class="mc-detail-row">
                <td :colspan="mc.test ? 6 : 5">
                  <ModelFormula
                    :model="ruleOf(sub)"
                    :feature-names="results.feature_names || []"
                    :label-of="labelOf"
                    :class-name-for="c => (c === 1 ? sub.positive_label : (sub.negative_label ?? $t('results.mcTheRest')))"
                  />
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Applying the classifier to other samples -->
    <section class="mc-section" v-if="projectId && jobId">
      <h3>{{ $t('results.externalValidation') }}</h3>
      <p class="mc-desc">{{ $t('results.mcValidationDesc') }}</p>
      <button type="button" class="btn-sm btn-outline" @click="validating = true">{{ $t('results.validateOnNewData') }}</button>
      <ValidateModal v-if="validating" :project-id="projectId" :job-id="jobId" multiclass @close="validating = false" />
    </section>

    <!-- Samples the classifier got wrong -->
    <section class="mc-section">
      <h3>{{ $t('results.mcErrors', { n: errors.length, total: scoredPredictions.length }) }}</h3>
      <p class="mc-desc" v-if="!errors.length">{{ $t('results.mcNoErrors') }}</p>
      <template v-else>
        <div class="mc-table-wrap">
          <table class="mc-table">
            <thead>
              <tr>
                <th scope="col">{{ $t('results.mcSample') }}</th>
                <th scope="col">{{ $t('results.mcTrueClass') }}</th>
                <th scope="col">{{ $t('results.mcPredicted') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in shownErrors" :key="p.name">
                <th scope="row">{{ p.name }}</th>
                <td>{{ p.real_label }}</td>
                <td>{{ p.predicted_label }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <button v-if="errors.length > shownErrors.length" type="button" class="btn-sm btn-outline" @click="allErrors = true">
          {{ $t('results.mcShowAllErrors', { n: errors.length - shownErrors.length }) }}
        </button>
      </template>
    </section>
  </div>
</template>

<script setup>
/**
 * Results of a multiclass job: the combined classifier (accuracy, confusion
 * matrix), the two-class models it is made of, and the samples it gets wrong.
 * Numbers are shown on the test (or held-out) samples when the job has some.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ModelFormula from './ModelFormula.vue'
import ValidateModal from '../ValidateModal.vue'
import { formatModelFormula } from '../../utils/modelTerms'
import { shortFeatureName } from '../../utils/chartLabels'

const props = defineProps({
  /** Full results of the job (results.json), with its `multiclass` block. */
  results: { type: Object, required: true },
  /** Optional display label for a feature name (e.g. species annotation). */
  labelOf: { type: Function, default: n => n },
  /** Project and job, to classify new samples with this model (hidden without them). */
  projectId: { type: String, default: '' },
  jobId: { type: String, default: '' },
})

const { t } = useI18n()

const MAX_ERRORS = 15
const mc = computed(() => props.results?.multiclass || null)
const classes = computed(() => mc.value?.classes || [])
const submodels = computed(() => mc.value?.submodels || [])

const shown = ref('test')
const opened = ref(null)
const allErrors = ref(false)
const validating = ref(false)
watch(mc, () => {
  shown.value = 'test'
  opened.value = null
  allErrors.value = false
})

/** Metrics the headline uses: test samples if any, else the training samples. */
const scored = computed(() => mc.value?.test || mc.value?.train || {})
const shownMetrics = computed(() => (shown.value === 'test' && mc.value?.test) || mc.value?.train || { confusion: [], recall: [], precision: [] })
const testLabel = computed(() => (mc.value?.test_source === 'holdout' ? t('results.mcHoldout') : t('results.mcTest')))
const scoredNote = computed(() => {
  if (!mc.value?.test) return t('results.mcScoredOnTrain')
  return t(mc.value.test_source === 'holdout' ? 'results.mcScoredOnHoldout' : 'results.mcScoredOnTest', { n: mc.value.test.n })
})

const metricRows = computed(() => [
  { key: 'accuracy', label: t('results.mcAccuracy'), format: pct },
  { key: 'balanced_accuracy', label: t('results.mcBalancedAccuracy'), format: pct },
  { key: 'macro_precision', label: t('results.mcMacroPrecision'), format: num },
  { key: 'macro_recall', label: t('results.mcMacroRecall'), format: num },
  { key: 'macro_f1', label: t('results.mcMacroF1'), format: num },
  { key: 'mean_submodel_auc', label: t('results.mcMeanAuc'), format: num },
])

const scoredPredictions = computed(() => {
  const preds = mc.value?.predictions || {}
  return (preds.test || preds.train || []).filter(p => p.correct !== null)
})
const errors = computed(() => scoredPredictions.value.filter(p => p.correct === false))
const shownErrors = computed(() => (allErrors.value ? errors.value : errors.value.slice(0, MAX_ERRORS)))

function pct(v) {
  return typeof v === 'number' ? (v * 100).toFixed(1) + '%' : '—'
}
function num(v) {
  return typeof v === 'number' ? v.toFixed(3) : '—'
}
/** One hue, darker with the share of the true class that went to this cell. */
function cellColor(count, row) {
  const total = row.reduce((a, b) => a + b, 0)
  if (!total || !count) return 'transparent'
  return `hsla(215, 70%, 50%, ${(0.08 + 0.42 * (count / total)).toFixed(3)})`
}
function formulaOf(sub) {
  return formatModelFormula(sub, {
    language: sub.metrics?.language, dataType: sub.metrics?.data_type,
    // Short species names here; the full names are in the details of the model.
    labelOf: n => shortFeatureName(props.labelOf(n)),
  })
}
/** A sub-model in the shape ModelFormula expects (like `best_individual`). */
function ruleOf(sub) {
  return {
    features: sub.features,
    clauses: sub.clauses,
    language: sub.metrics?.language,
    data_type: sub.metrics?.data_type,
    threshold: sub.metrics?.threshold,
  }
}
</script>

<style scoped>
.mc-intro,
.mc-desc,
.mc-note {
  font-size: 0.85rem;
  color: var(--text-secondary, #666);
  margin: 0 0 0.75rem;
  max-width: 60rem;
}
.mc-note.warn {
  color: var(--text-primary, #222);
  font-weight: 600;
}
.mc-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 2.5rem;
  margin: 1rem 0 0.5rem;
}
.mc-fact {
  display: flex;
  flex-direction: column;
  font-size: 0.82rem;
  color: var(--text-secondary, #666);
}
.mc-fact strong {
  font-size: 1.6rem;
  line-height: 1.2;
  color: var(--text-primary, #222);
  font-variant-numeric: tabular-nums;
}
.mc-section {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border, #ddd);
}
.mc-section h3 {
  margin: 0 0 0.4rem;
  font-size: 0.95rem;
}
.mc-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.mc-toggle {
  display: inline-flex;
  border: 1px solid var(--border, #ccc);
  border-radius: 6px;
  overflow: hidden;
}
.mc-toggle button {
  border: 0;
  background: transparent;
  color: var(--text-secondary, #666);
  padding: 0.25rem 0.7rem;
  font-size: 0.8rem;
  cursor: pointer;
}
.mc-toggle button.active {
  background: var(--accent, #1a1a2e);
  color: var(--accent-text, #fff);
}
.mc-table-wrap {
  overflow-x: auto;
  margin-bottom: 0.75rem;
}
.mc-table {
  border-collapse: collapse;
  font-size: 0.84rem;
  min-width: 24rem;
}
.mc-table th,
.mc-table td {
  text-align: left;
  padding: 0.4rem 0.75rem;
  border-bottom: 1px solid var(--border, #eee);
  vertical-align: middle;
}
.mc-table thead th {
  font-weight: 600;
  color: var(--text-secondary, #666);
  background: var(--bg-surface-alt, #fafafa);
}
.mc-table tbody th {
  font-weight: 600;
  color: var(--text-primary, #222);
}
.mc-table .num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.mc-confusion .mc-cell {
  min-width: 4.5rem;
  color: var(--text-primary, #222);
}
.mc-confusion .mc-cell.diagonal {
  font-weight: 700;
}
.mc-confusion .mc-side,
.mc-confusion tfoot th {
  color: var(--text-secondary, #666);
  font-weight: 400;
}
.mc-problem {
  white-space: nowrap;
}
.mc-vs {
  font-weight: 400;
  color: var(--text-secondary, #666);
}
.mc-formula {
  display: block;
  max-width: 46rem;
  font-size: 0.82rem;
  overflow-wrap: anywhere;
}
.mc-kind {
  font-size: 0.75rem;
  color: var(--text-secondary, #666);
}
.mc-detail-row td {
  background: var(--bg-surface-alt, #fafafa);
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
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
