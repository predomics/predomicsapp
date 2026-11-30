<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal" v-dialog="() => $emit('close')" aria-labelledby="validate-modal-title">
      <div class="modal-header">
        <h3 id="validate-modal-title">{{ $t('modals.validateTitle') }}</h3>
        <button type="button" class="close-btn" :aria-label="$t('common.close')" @click="$emit('close')"><span aria-hidden="true">&times;</span></button>
      </div>

      <div class="modal-body">
        <p class="hint">{{ $t('modals.validateDesc') }}</p>

        <label class="file-label">
          {{ $t('modals.xMatrix') }} <span class="required">*</span>
          <input type="file" accept=".tsv,.csv,.txt" @change="onXFile" />
        </label>

        <label class="file-label">
          {{ $t('modals.yLabels') }} <em class="optional">{{ multiclass ? $t('modals.yLabelsOptionalMc') : $t('modals.yLabelsOptional') }}</em>
          <input type="file" accept=".tsv,.csv,.txt" @change="onYFile" />
        </label>

        <label class="checkbox-label">
          <input type="checkbox" v-model="featuresInRows" />
          {{ $t('modals.featuresInRows') }}
        </label>

        <button class="btn btn-primary" :disabled="!xFile || running" @click="runValidation">
          {{ running ? $t('modals.validating') : $t('modals.runValidation') }}
        </button>

        <div v-if="error" class="msg msg-error">{{ error }}</div>

        <!-- Results -->
        <div v-if="result" class="validation-results">
          <h4>{{ $t('modals.validationResults') }}</h4>

          <div class="match-info">
            <span class="badge badge-ok">{{ $t('modals.featuresMatched', { n: result.matched_features.length }) }}</span>
            <span v-if="result.missing_features.length" class="badge badge-warn">{{ $t('modals.missing', { n: result.missing_features.length }) }}</span>
            <span class="badge">{{ $t('modals.nSamples', { n: result.n_samples }) }}</span>
          </div>

          <!-- Multiclass model: the predicted class is a name, there is no single score -->
          <template v-if="isMulticlass">
            <template v-if="result.evaluation">
              <div class="metrics-grid">
                <div class="metric-card">
                  <div class="metric-value">{{ result.evaluation.accuracy.toFixed(4) }}</div>
                  <div class="metric-label">{{ $t('results.mcAccuracy') }}</div>
                </div>
                <div class="metric-card">
                  <div class="metric-value">{{ result.evaluation.balanced_accuracy.toFixed(4) }}</div>
                  <div class="metric-label">{{ $t('results.mcBalancedAccuracy') }}</div>
                </div>
                <div class="metric-card">
                  <div class="metric-value">{{ result.evaluation.macro_f1.toFixed(4) }}</div>
                  <div class="metric-label">{{ $t('results.mcMacroF1') }}</div>
                </div>
                <div class="metric-card">
                  <div class="metric-value">{{ result.evaluation.n_evaluated }}</div>
                  <div class="metric-label">{{ $t('modals.mcEvaluated') }}</div>
                </div>
              </div>
              <p v-if="result.evaluation.n_labels_unknown" class="hint">
                {{ $t('modals.mcUnknownLabels', { n: result.evaluation.n_labels_unknown, classes: result.classes.join(', ') }) }}
              </p>
              <div class="confusion-section">
                <h5>{{ $t('modals.confusionMatrix') }}</h5>
                <table class="confusion-table">
                  <thead>
                    <tr>
                      <th>{{ $t('results.mcTrueClass') }}</th>
                      <th v-for="name in result.classes" :key="name">{{ name }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(row, r) in result.evaluation.confusion" :key="result.classes[r]">
                      <td class="row-label">{{ result.classes[r] }}</td>
                      <td v-for="(count, p) in row" :key="result.classes[p]" :class="{ 'mc-diagonal': r === p }">{{ count }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </template>

            <div class="predictions-section">
              <h5>{{ $t('modals.perSamplePredictions', { n: result.sample_names.length }) }}</h5>
              <div class="predictions-scroll">
                <table class="predictions-table">
                  <thead>
                    <tr>
                      <th>{{ $t('modals.colSample') }}</th>
                      <th>{{ $t('modals.colPredicted') }}</th>
                      <th v-if="result.real_labels">{{ $t('results.mcTrueClass') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(name, i) in result.sample_names" :key="name">
                      <td>{{ name }}</td>
                      <td>{{ result.predicted_labels[i] }}</td>
                      <td v-if="result.real_labels" :class="{ 'mc-wrong': result.real_labels[i] && result.real_labels[i] !== result.predicted_labels[i] }">
                        {{ result.real_labels[i] ?? '—' }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </template>

          <!-- Evaluation metrics -->
          <div v-if="result.evaluation && !isMulticlass" class="metrics-grid">
            <div class="metric-card">
              <div class="metric-value">{{ result.evaluation.auc.toFixed(4) }}</div>
              <div class="metric-label">{{ $t('results.auc') }}</div>
            </div>
            <div class="metric-card">
              <div class="metric-value">{{ result.evaluation.accuracy.toFixed(4) }}</div>
              <div class="metric-label">{{ $t('results.accuracy') }}</div>
            </div>
            <div class="metric-card">
              <div class="metric-value">{{ result.evaluation.sensitivity.toFixed(4) }}</div>
              <div class="metric-label">{{ $t('results.sensitivity') }}</div>
            </div>
            <div class="metric-card">
              <div class="metric-value">{{ result.evaluation.specificity.toFixed(4) }}</div>
              <div class="metric-label">{{ $t('results.specificity') }}</div>
            </div>
          </div>

          <!-- Confusion matrix -->
          <div v-if="result.evaluation && !isMulticlass" class="confusion-section">
            <h5>{{ $t('modals.confusionMatrix') }}</h5>
            <table class="confusion-table">
              <thead>
                <tr><th></th><th>{{ $t('modals.pred1') }}</th><th>{{ $t('modals.pred0') }}</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td class="row-label">{{ $t('modals.real1') }}</td>
                  <td class="tp">{{ result.evaluation.confusion_matrix.tp }}</td>
                  <td class="fn">{{ result.evaluation.confusion_matrix.fn }}</td>
                </tr>
                <tr>
                  <td class="row-label">{{ $t('modals.real0') }}</td>
                  <td class="fp">{{ result.evaluation.confusion_matrix.fp }}</td>
                  <td class="tn">{{ result.evaluation.confusion_matrix.tn }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Per-sample predictions table -->
          <div v-if="!isMulticlass" class="predictions-section">
            <h5>{{ $t('modals.perSamplePredictions', { n: result.sample_names.length }) }}</h5>
            <div class="predictions-scroll">
              <table class="predictions-table">
                <thead>
                  <tr>
                    <th>{{ $t('modals.colSample') }}</th>
                    <th>{{ $t('modals.colScore') }}</th>
                    <th>{{ $t('modals.colPredicted') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(name, i) in result.sample_names" :key="name">
                    <td>{{ name }}</td>
                    <td>{{ result.scores[i].toFixed(4) }}</td>
                    <td :class="result.predicted_classes[i] === 1 ? 'class-1' : 'class-0'">
                      {{ result.predicted_classes[i] }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Missing features -->
          <details v-if="result.missing_features.length > 0" class="missing-details">
            <summary>{{ $t('modals.missingFeatures', { n: result.missing_features.length }) }}</summary>
            <ul>
              <li v-for="f in result.missing_features" :key="f">{{ f }}</li>
            </ul>
          </details>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { api } from '../api'
import { apiError } from '../utils/apiError'
import { vDialog } from '../directives/dialog'


const props = defineProps({
  projectId: { type: String, required: true },
  jobId: { type: String, required: true },
  /** The job is a multiclass one: labels are class names, not 0/1. */
  multiclass: { type: Boolean, default: false },
})
defineEmits(['close'])

const xFile = ref(null)
const yFile = ref(null)
const featuresInRows = ref(true)
const running = ref(false)
const error = ref('')
const result = ref(null)
const isMulticlass = computed(() => result.value?.task === 'multiclass')

function onXFile(e) {
  xFile.value = e.target.files[0] || null
  result.value = null
  error.value = ''
}

function onYFile(e) {
  yFile.value = e.target.files[0] || null
}

async function runValidation() {
  if (!xFile.value) return
  running.value = true
  error.value = ''
  result.value = null

  const form = new FormData()
  form.append('x_file', xFile.value)
  if (yFile.value) form.append('y_file', yFile.value)
  form.append('features_in_rows', featuresInRows.value)

  try {
    const { data } = await api.analysis.validateJob(props.projectId, props.jobId,
      form,
    )
    result.value = data
  } catch (e) {
    error.value = apiError(e)
  } finally {
    running.value = false
  }
}
</script>

<style scoped>
.mc-diagonal { font-weight: 700; }
.mc-wrong { color: var(--danger, #cd1e1a); font-weight: 600; }
.modal-overlay {
  position: fixed; inset: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex; align-items: center; justify-content: center;
  z-index: 1000;
}
.modal {
  background: var(--bg-card, #1a1f2e);
  border: 1px solid var(--border-color, #2a2f3e);
  border-radius: 12px;
  width: 600px; max-width: 95vw;
  max-height: 90vh; overflow-y: auto;
  padding: 1.5rem;
}
.modal-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 1rem;
}
.modal-header h3 { margin: 0; font-size: 1.2rem; }
.close-btn {
  background: none; border: none; color: var(--text-secondary, #8888a0);
  font-size: 1.5rem; cursor: pointer; line-height: 1;
}
.close-btn:hover { color: var(--text-primary, #d0d0dc); }

.hint { color: var(--text-secondary, #8888a0); font-size: 0.85rem; margin-bottom: 1rem; }

.file-label {
  display: block; margin-bottom: 0.75rem; font-size: 0.9rem;
  color: var(--text-primary, #d0d0dc);
}
.file-label input[type="file"] {
  display: block; margin-top: 0.3rem;
}
.required { color: #FF3030; }
.optional { color: var(--text-secondary, #8888a0); font-size: 0.8rem; font-style: italic; }

.checkbox-label {
  display: flex; align-items: center; gap: 0.5rem;
  font-size: 0.85rem; margin-bottom: 1rem;
  color: var(--text-primary, #d0d0dc);
}

.btn { padding: 0.5rem 1.2rem; border-radius: 6px; border: none; cursor: pointer; font-size: 0.9rem; }
.btn-primary { background: var(--accent, #00BFFF); color: #fff; }
.btn-primary:hover { opacity: 0.9; }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }

.msg { padding: 0.5rem 0.75rem; border-radius: 6px; margin-top: 0.75rem; font-size: 0.85rem; }
.msg-error { background: rgba(255, 48, 48, 0.15); color: #FF3030; border: 1px solid rgba(255, 48, 48, 0.3); }

.validation-results { margin-top: 1.25rem; }
.validation-results h4 { margin-bottom: 0.75rem; color: var(--accent, #00BFFF); }
.validation-results h5 { margin: 1rem 0 0.5rem; font-size: 0.9rem; }

.match-info { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1rem; }
.badge {
  display: inline-block; padding: 0.2rem 0.6rem; border-radius: 12px;
  font-size: 0.75rem; background: rgba(255,255,255,0.08);
  color: var(--text-secondary, #8888a0);
}
.badge-ok { background: rgba(0, 191, 255, 0.15); color: #00BFFF; }
.badge-warn { background: rgba(255, 165, 0, 0.15); color: orange; }

.metrics-grid {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.5rem;
  margin-bottom: 1rem;
}
.metric-card {
  background: var(--bg-primary, #0f1219); border: 1px solid var(--border-color, #2a2f3e);
  border-radius: 8px; padding: 0.6rem; text-align: center;
}
.metric-value { font-size: 1.2rem; font-weight: 700; color: var(--accent, #00BFFF); }
.metric-label { font-size: 0.75rem; color: var(--text-secondary, #8888a0); text-transform: uppercase; letter-spacing: 0.05em; }

.confusion-table {
  border-collapse: collapse; font-size: 0.85rem; margin-bottom: 0.5rem;
}
.confusion-table th, .confusion-table td {
  padding: 0.4rem 0.75rem; border: 1px solid var(--border-color, #2a2f3e); text-align: center;
}
.confusion-table th { background: var(--bg-primary, #0f1219); font-size: 0.75rem; color: var(--text-secondary, #8888a0); }
.row-label { font-weight: 600; text-align: left; }
.tp, .tn { color: #4ade80; }
.fp, .fn { color: #FF3030; }

.predictions-scroll { max-height: 300px; overflow-y: auto; }
.predictions-table {
  width: 100%; border-collapse: collapse; font-size: 0.8rem;
}
.predictions-table th, .predictions-table td {
  padding: 0.3rem 0.5rem; border-bottom: 1px solid var(--border-color, #2a2f3e);
}
.predictions-table th {
  position: sticky; top: 0; background: var(--bg-card, #1a1f2e);
  font-size: 0.75rem; text-transform: uppercase; color: var(--text-secondary, #8888a0);
}
.class-1 { color: #00BFFF; }
.class-0 { color: #FF3030; }

.missing-details { margin-top: 0.75rem; font-size: 0.8rem; color: var(--text-secondary, #8888a0); }
.missing-details ul { padding-left: 1.5rem; margin-top: 0.3rem; }
.missing-details li { margin-bottom: 0.15rem; }
</style>
