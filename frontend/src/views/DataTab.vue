<template>
  <div class="data-tab">
    <!-- Summary stats bar -->
    <div class="summary-bar" v-if="summary">
      <div class="stat-card">
        <div class="stat-value">{{ summary.n_features }}</div>
        <div class="stat-label">{{ $t('data.features') }}</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">{{ summary.n_samples }}</div>
        <div class="stat-label">{{ $t('data.samples') }}</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">{{ summary.n_classes }}</div>
        <div class="stat-label">{{ $t('data.classes') }}</div>
      </div>
      <div class="stat-card" v-if="featureStats">
        <div class="stat-value accent">{{ featureStats.selected_count }}</div>
        <div class="stat-label">{{ $t('data.selected') }}</div>
      </div>
    </div>

    <!-- Two-panel layout -->
    <div class="data-panels">
      <!-- LEFT PANEL -->
      <aside class="left-panel">
        <!-- Dataset slots (2x2) -->
        <section class="section">
          <div class="section-title">{{ $t('data.datasets') }}</div>
          <div class="ds-grid">
            <div v-for="slot in dsSlots" :key="slot.role" class="ds-slot" :class="{ ok: slot.ds, missing: !slot.ds && slot.required, optional: !slot.required && !slot.ds }">
              <span class="ds-role">
                <span class="ds-state" aria-hidden="true">{{ slot.ds ? '\u2713' : (slot.required ? '\u26A0' : '\u25CB') }}</span>
                {{ slot.label }}
                <span class="ds-req">{{ slot.ds ? $t('data.slotProvided') : (slot.required ? $t('data.slotRequired') : $t('data.slotOptional')) }}</span>
              </span>
              <span v-if="slot.ds" class="ds-file">{{ slot.ds.filename }}
                <button type="button" class="ds-clear" @click="clearSlot(slot.role)" :title="$t('data.removeFromProject')" :aria-label="$t('data.removeNamed', { name: slot.ds.filename })"><SvgIcon name="x" :size="12" /></button>
              </span>
              <template v-else>
                <span class="ds-hint">{{ slot.hint }}</span>
                <select v-if="libraryDatasets.length > 0" class="ds-picker" :aria-label="$t('data.pickFromLibraryFor', { slot: slot.label })" @change="e => pickFromLibrary(e, slot.role)">
                  <option value="">{{ $t('data.pickFromLibrary') }}</option>
                  <option v-for="d in libraryDatasets" :key="d.id" :value="d.id">{{ d.name }}</option>
                </select>
                <label :class="['ds-upload', { 'ds-optional': !slot.required, busy: uploads[slot.role]?.busy }]">
                  <template v-if="uploads[slot.role]?.busy">{{ $t('data.uploadingPct', { pct: uploads[slot.role].pct }) }}</template>
                  <template v-else>{{ $t('data.uploadFor', { slot: slot.label }) }}</template>
                  <input type="file" accept=".tsv,.csv,.txt" :disabled="uploads[slot.role]?.busy" @change="e => uploadFile(e, slot.role)" />
                </label>
                <div v-if="uploads[slot.role]?.busy" class="ds-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="uploads[slot.role].pct">
                  <div class="ds-progress-bar" :style="{ width: uploads[slot.role].pct + '%' }"></div>
                </div>
              </template>
              <p v-if="uploads[slot.role]?.error" class="ds-error" role="alert">{{ uploads[slot.role].error }}</p>
              <p v-else-if="uploads[slot.role]?.done" class="ds-done" role="status">{{ $t('data.uploadDone') }}</p>
            </div>
            <!-- Metadata upload slot -->
            <div class="ds-slot" :class="{ ok: metadataDs, optional: !metadataDs }">
              <span class="ds-role">
                <span class="ds-state" aria-hidden="true">{{ metadataDs ? '\u2713' : '\u25CB' }}</span>
                {{ $t('data.metadata') }}
                <span class="ds-req">{{ metadataDs ? $t('data.slotProvided') : $t('data.slotOptional') }}</span>
              </span>
              <span v-if="metadataDs" class="ds-file">{{ metadataDs.filename }}
                <button type="button" class="ds-clear" @click="clearSlot('metadata')" :title="$t('data.removeFromProject')" :aria-label="$t('data.removeNamed', { name: metadataDs.filename })"><SvgIcon name="x" :size="12" /></button>
              </span>
              <template v-else>
                <span class="ds-hint">{{ $t('data.slotHint.metadata') }}</span>
                <label :class="['ds-upload', 'ds-optional', { busy: uploads.metadata?.busy }]">
                  <template v-if="uploads.metadata?.busy">{{ $t('data.uploadingPct', { pct: uploads.metadata.pct }) }}</template>
                  <template v-else>{{ $t('data.metadataUpload') }}</template>
                  <input type="file" accept=".tsv,.csv,.txt" :disabled="uploads.metadata?.busy" @change="e => uploadFile(e, 'metadata')" />
                </label>
              </template>
              <p v-if="uploads.metadata?.error" class="ds-error" role="alert">{{ uploads.metadata.error }}</p>
              <div v-if="metadataDs && metadataColumns.length > 0" class="metadata-y-select">
                <label>{{ $t('data.selectYVariable') }}
                  <select v-model="selectedYColumn" @change="onYColumnSelected">
                    <option value="">--</option>
                    <option v-for="col in metadataColumns" :key="col" :value="col">{{ col }}</option>
                  </select>
                </label>
                <span v-if="selectedYColumn" class="regression-badge">{{ $t('data.regressionMode') }}</span>
              </div>
            </div>
          </div>
          <details class="format-help">
            <summary>{{ $t('data.formatHelp.title') }}</summary>
            <ul>
              <li><strong>X</strong> — {{ $t('data.formatHelp.x') }}</li>
              <li><strong>y</strong> — {{ $t('data.formatHelp.y') }}</li>
              <li>{{ $t('data.formatHelp.test') }}</li>
              <li>{{ $t('data.formatHelp.sep') }}</li>
            </ul>
            <pre class="format-example" :aria-label="$t('data.formatHelp.example')">{{ formatExample }}</pre>
          </details>
        </section>

        <!-- Data options -->
        <section class="section">
          <div class="section-title">{{ $t('data.dataOptions') }}</div>
          <label class="inline-check">
            <input type="checkbox" v-model="cfg.data.features_in_rows" />
            {{ $t('data.featuresInRows') }}
          </label>
          <p class="opt-help">{{ $t('data.featuresInRowsHelp') }}</p>
          <label class="inline-check">
            <input type="checkbox" v-model="cfg.data.inverse_classes" />
            {{ $t('data.inverseClasses') }}
          </label>
          <p class="opt-help">{{ $t('data.inverseClassesHelp') }}</p>
          <div class="form-row">
            <label>{{ $t('data.holdoutRatio') }}
              <input type="number" v-model.number="cfg.data.holdout_ratio" min="0" max="1" step="0.05" />
            </label>
          </div>
          <p class="opt-help">{{ $t('data.holdoutRatioHelp') }}</p>
          <div class="form-col" v-if="summary && summary.class_labels">
            <span class="group-label">{{ $t('data.classLabels') }}</span>
            <div class="class-labels-row">
              <div
                v-for="(cls, i) in summary.class_labels"
                :key="i"
                class="class-label-chip"
                :class="{ target: isTargetClass(i) }"
              >
                <span class="class-index">{{ cls }}</span>
                <input
                  type="text"
                  :value="classDisplayName(i, cls)"
                  @input="e => setClassLabel(i, e.target.value)"
                  @blur="saveClassNames"
                  class="class-label-input"
                  :aria-label="$t('data.classNameFor', { label: cls })"
                  :placeholder="$t('data.className')"
                />
                <span v-if="isTargetClass(i)" class="target-badge">{{ $t('data.target') }}</span>
                <span v-else class="ref-badge">{{ $t('data.reference') }}</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Feature filtering -->
        <section class="section">
          <div class="section-title">{{ $t('data.featureFiltering') }}
            <span v-if="refreshing" class="refreshing" role="status">{{ $t('data.updating') }}</span>
          </div>
          <div class="form-col">
            <label>{{ $t('data.selectionMethod') }}
              <select v-model="cfg.data.feature_selection_method" @change="debouncedRefresh">
                <option value="wilcoxon">{{ $t('data.wilcoxon') }}</option>
                <option value="studentt">{{ $t('data.tTest') }}</option>
                <option value="bayesian_fisher">{{ $t('data.bayesianFisher') }}</option>
                <option value="none">{{ $t('data.none') }}</option>
              </select>
            </label>
            <label>{{ $t('data.minPrevalence') }}
              <input type="number" v-model.number="cfg.data.feature_minimal_prevalence_pct" min="0" max="100" @change="debouncedRefresh" />
            </label>
            <label>{{ $t('data.maxPValue') }}
              <input type="number" v-model.number="cfg.data.feature_maximal_adj_pvalue" min="0" max="1" step="0.01" @change="debouncedRefresh" />
            </label>
            <label>{{ $t('data.minFeatureValue') }}
              <input type="number" v-model.number="cfg.data.feature_minimal_feature_value" min="0" step="0.0001" @change="debouncedRefresh" />
            </label>
          </div>
        </section>

        <!-- Feature table -->
        <section class="section" v-if="featureStats && featureStats.features.length > 0">
          <div class="section-title">
            {{ $t('data.features') }}
            <span class="badge">{{ featureStats.selected_count }}/{{ featureStats.n_features }}</span>
          </div>
          <div class="feature-table-scroll">
            <table class="feature-table">
              <thead>
                <tr>
                  <th scope="col" :aria-sort="ariaSort('name')"><button type="button" class="sort-btn" @click="sortBy('name')">{{ $t('data.name') }} <span aria-hidden="true">{{ sortIcon('name') }}</span></button></th>
                  <th scope="col" :aria-sort="ariaSort('significance')"><button type="button" class="sort-btn" @click="sortBy('significance')">{{ statsIsBayes ? ct('|log10 BF|') : $t('data.significance') }} <span aria-hidden="true">{{ sortIcon('significance') }}</span></button></th>
                  <th scope="col" :aria-sort="ariaSort('prevalence')"><button type="button" class="sort-btn" @click="sortBy('prevalence')">{{ $t('data.prevalenceShort') }} <span aria-hidden="true">{{ sortIcon('prevalence') }}</span></button></th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="f in paginatedFeatures"
                  :key="f.index"
                  :class="[featureRowClass(f), { 'selected-row': plotFeatureNames.includes(f.name) }]"
                  tabindex="0"
                  @click="toggleFeature(f)"
                  @keydown.enter.prevent="toggleFeature(f)"
                >
                  <td class="feature-name-cell" :title="mspAnnotations[f.name]?.species || ''">
                    <span v-if="f.selected && (f.class === 0 || f.class === 1)" class="class-mark" :title="classNameFor(f.class)">{{ f.class === 0 ? '\u25CF' : '\u25C6' }}<span class="sr-only">{{ classNameFor(f.class) }}</span></span>
                    <span :title="f.name">{{ shortName(f.name) }}</span>
                    <span v-if="mspAnnotations[f.name]?.species" class="species-tag">{{ mspAnnotations[f.name].species.split(' ').length >= 2 ? mspAnnotations[f.name].species.split(' ')[0][0] + '. ' + mspAnnotations[f.name].species.split(' ').slice(1).join(' ') : mspAnnotations[f.name].species }}</span>
                  </td>
                  <td>{{ formatSignificance(f.significance, statsMethod) }}</td>
                  <td>{{ f.prevalence != null ? f.prevalence.toFixed(1) : '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="pagination" v-if="sortedFeatures.length > featPageSize">
            <button type="button" :aria-label="$t('common.prev')" @click="featPage = Math.max(0, featPage - 1)" :disabled="featPage === 0">&laquo;</button>
            <span>{{ featPage + 1 }}/{{ Math.ceil(sortedFeatures.length / featPageSize) }}</span>
            <button type="button" :aria-label="$t('common.next')" @click="featPage++" :disabled="(featPage + 1) * featPageSize >= sortedFeatures.length">&raquo;</button>
          </div>
        </section>
      </aside>

      <!-- RIGHT PANEL -->
      <section class="right-panel" :aria-label="$t('data.chartsRegion')">
        <AsyncState
          v-if="!hasTrainData || loadError || (loading && !featureStats)"
          :loading="loading"
          :error="loadError"
          :retry="loadAll"
          :empty="!hasTrainData"
          :loading-text="$t('data.loadingData')"
          :error-title="$t('data.loadFailed')"
        >
          <template #empty>
            <div class="no-data-yet">
              <p class="no-data-title">{{ $t('data.noDataTitle') }}</p>
              <p>{{ $t('data.noDataMsg') }}</p>
            </div>
          </template>
        </AsyncState>
        <template v-else>
        <div class="viz-header">
          <div class="viz-tabs" role="tablist" :aria-label="$t('data.chartsRegion')">
            <button type="button" role="tab" :aria-selected="vizTab === 'prevalence'" :class="{ active: vizTab === 'prevalence' }" @click="vizTab = 'prevalence'">{{ $t('data.prevalence') }}</button>
            <button type="button" role="tab" :aria-selected="vizTab === 'abundance'" :class="{ active: vizTab === 'abundance' }" @click="vizTab = 'abundance'">{{ $t('data.abundance') }}</button>
            <button type="button" role="tab" :aria-selected="vizTab === 'barcode'" :class="{ active: vizTab === 'barcode' }" @click="vizTab = 'barcode'">{{ $t('data.barcode') }}</button>
            <button type="button" role="tab" :aria-selected="vizTab === 'classHeatmap'" :class="{ active: vizTab === 'classHeatmap' }" @click="vizTab = 'classHeatmap'">{{ $t('data.classHeatmap') }}</button>
            <button type="button" role="tab" :aria-selected="vizTab === 'volcano'" :class="{ active: vizTab === 'volcano' }" @click="vizTab = 'volcano'">{{ $t('data.volcano') }}</button>
            <button type="button" role="tab" :aria-selected="vizTab === 'pcoa'" :class="{ active: vizTab === 'pcoa' }" @click="vizTab = 'pcoa'">{{ $t('data.pcoa') }}</button>
          </div>
          <span v-if="refreshing || loading" class="refreshing" role="status"><span class="mini-spinner" aria-hidden="true"></span>{{ $t('data.updating') }}</span>
          <label class="topn-control" v-if="featureStats">
            {{ $t('data.top') }}
            <input type="number" v-model.number="topN" :min="1" :max="maxTopN" step="1" class="topn-input" />
            / {{ featureStats.selected_count }} {{ $t('data.features') }}
          </label>
        </div>

        <AsyncState v-if="vizErrors[vizTab]" :error="vizErrors[vizTab]" :retry="retryCurrentViz" :error-title="$t('data.chartFailed')" />
        <p v-if="chartSummary" class="chart-summary" role="status">{{ chartSummary }}</p>

        <!-- Prevalence plot -->
        <section class="section viz-section" v-if="vizTab === 'prevalence'">
          <div ref="prevalenceChartEl" class="plotly-chart plotly-chart-tall"></div>
          <p v-if="!featureStats" class="info-text">{{ $t('data.noChartYet') }}</p>
        </section>

        <!-- Abundance by class -->
        <section class="section viz-section" v-if="vizTab === 'abundance'">
          <div class="viz-controls">
            <label class="toggle-label" :class="{ disabled: dataTransform !== 'raw' }">
              <input type="checkbox" v-model="abundanceLogScale" @change="renderAbundanceChart()" :disabled="dataTransform !== 'raw'" />
              {{ $t('data.logScale') }}
            </label>
            <label class="toggle-label">
              <span>{{ $t('data.transform') }}</span>
              <select v-model="dataTransform" @change="loadAbundance">
                <option value="raw">{{ $t('data.transformRaw') }}</option>
                <option value="log">{{ $t('data.transformLog') }}</option>
                <option value="zscore">{{ $t('data.transformZscore') }}</option>
              </select>
            </label>
          </div>
          <div ref="abundanceChartEl" class="plotly-chart plotly-chart-tall"></div>
          <p v-if="!featureStats" class="info-text">{{ $t('data.noChartYet') }}</p>
        </section>

        <!-- Barcode heatmap -->
        <section class="section viz-section" v-if="vizTab === 'barcode'">
          <div class="viz-controls">
            <label class="toggle-label">
              <span>{{ $t('data.transform') }}</span>
              <select v-model="dataTransform" @change="loadBarcodeData">
                <option value="raw">{{ $t('data.transformRaw') }}</option>
                <option value="log">{{ $t('data.transformLog') }}</option>
                <option value="zscore">{{ $t('data.transformZscore') }}</option>
              </select>
            </label>
          </div>
          <div ref="barcodeChartEl" class="plotly-chart plotly-chart-tall"></div>
          <p v-if="!featureStats" class="info-text">{{ $t('data.noChartYet') }}</p>
        </section>

        <!-- Class mean heatmap (features x classes) -->
        <section class="section viz-section" v-if="vizTab === 'classHeatmap'">
          <div class="viz-controls">
            <label class="toggle-label">
              <span>{{ $t('data.transform') }}</span>
              <select v-model="dataTransform" @change="loadClassHeatmap">
                <option value="raw">{{ $t('data.transformRaw') }}</option>
                <option value="log">{{ $t('data.transformLog') }}</option>
                <option value="zscore">{{ $t('data.transformZscore') }}</option>
              </select>
            </label>
          </div>
          <div ref="classHeatmapChartEl" class="plotly-chart plotly-chart-tall"></div>
          <p v-if="!featureStats" class="info-text">{{ $t('data.noChartYet') }}</p>
        </section>

        <!-- Volcano plot -->
        <section class="section viz-section" v-if="vizTab === 'volcano'">
          <div ref="volcanoChartEl" class="plotly-chart plotly-chart-tall"></div>
          <p v-if="!featureStats" class="info-text">{{ $t('data.noChartYet') }}</p>
          <p v-else-if="volcanoNotShown.hidden > 0" class="chart-note">{{ $t('data.volcanoNotShown', volcanoNotShown) }}</p>
        </section>

        <!-- PCoA -->
        <section class="section viz-section" v-if="vizTab === 'pcoa'">
          <div class="pcoa-controls">
            <label class="pcoa-control-item">
              <span>{{ $t('data.ordinationMethod') }}</span>
              <select v-model="pcoaMethod" @change="loadPcoa">
                <option value="pcoa">PCoA</option>
                <option value="tsne">t-SNE</option>
                <option value="umap">UMAP</option>
              </select>
            </label>
            <label class="pcoa-control-item">
              <span>{{ $t('data.pcoaMetric') }}</span>
              <select v-model="pcoaMetric" @change="loadPcoa">
                <option value="braycurtis">Bray-Curtis</option>
                <option value="euclidean">{{ $t('data.euclidean') }}</option>
                <option value="jaccard">Jaccard</option>
                <option value="cosine">{{ $t('data.cosine') }}</option>
              </select>
            </label>
            <label class="pcoa-control-item">
              <span>{{ $t('data.transform') }}</span>
              <select v-model="dataTransform" @change="loadPcoa">
                <option value="raw">{{ $t('data.transformRaw') }}</option>
                <option value="log">{{ $t('data.transformLog') }}</option>
                <option value="zscore">{{ $t('data.transformZscore') }}</option>
              </select>
            </label>
            <label v-if="pcoaMethod === 'tsne'" class="pcoa-control-item">
              <span>{{ $t('data.perplexity') }}</span>
              <input type="number" v-model.number="tsnePerplexity" min="5" max="100" step="5" @change="loadPcoa" class="param-input" />
            </label>
            <label v-if="pcoaMethod === 'umap'" class="pcoa-control-item">
              <span>{{ $t('data.nNeighbors') }}</span>
              <input type="number" v-model.number="umapNeighbors" min="2" max="100" step="1" @change="loadPcoa" class="param-input" />
            </label>
            <label v-if="pcoaMethod === 'umap'" class="pcoa-control-item">
              <span>{{ $t('data.minDist') }}</span>
              <input type="number" v-model.number="umapMinDist" min="0" max="1" step="0.05" @change="loadPcoa" class="param-input" />
            </label>
            <label class="pcoa-control-item">
              <span>{{ $t('data.pcoaFeatures') }}</span>
              <select v-model="pcoaFbmJobId" @change="onFbmJobChange">
                <option value="">{{ $t('data.allFeatures') }}</option>
                <option v-for="j in pcoaJobs" :key="j.id" :value="j.id">{{ j.label }}</option>
              </select>
            </label>
            <label class="toggle-label">
              <input type="checkbox" v-model="pcoaShowEllipses" @change="renderPcoaChart" />
              {{ $t('data.ellipses') }}
            </label>
            <div class="pcoa-dim-toggle">
              <button type="button" :aria-pressed="pcoaDim === '2d'" :class="{ active: pcoaDim === '2d' }" @click="pcoaDim = '2d'">2D</button>
              <button type="button" :aria-pressed="pcoaDim === '3d'" :class="{ active: pcoaDim === '3d' }" @click="pcoaDim = '3d'">3D</button>
            </div>
          </div>
          <div v-if="pcoaData" class="pcoa-stats-row">
            <span class="pcoa-info">
              {{ pcoaData.n_samples }} {{ $t('data.samples').toLowerCase() }}
              &middot; {{ pcoaData.n_features_used }} {{ $t('data.features').toLowerCase() }}
              &middot; {{ pcoaData.metric }}
            </span>
            <span v-if="pcoaData.permanova" class="pcoa-permanova" :class="{ significant: pcoaData.permanova.p_value < 0.05 }">
              PERMANOVA: F={{ pcoaData.permanova.F }}, R&sup2;={{ pcoaData.permanova.R2 }},
              p={{ pcoaData.permanova.p_value < 0.001 ? '< 0.001' : pcoaData.permanova.p_value }}
              <span v-if="pcoaData.permanova.p_value < 0.001" class="sig-star">***</span>
              <span v-else-if="pcoaData.permanova.p_value < 0.01" class="sig-star">**</span>
              <span v-else-if="pcoaData.permanova.p_value < 0.05" class="sig-star">*</span>
            </span>
          </div>
          <div ref="pcoaChartEl" class="plotly-chart plotly-chart-pcoa"></div>
          <AsyncState v-if="loadingPcoa" :loading="true" :loading-text="$t('data.loadingPcoa')" :slow-text="$t('data.pcoaSlow')" />
        </section>
        </template>
      </section>
    </div>
  </div>
</template>

<script setup>
import { shortFeatureName as shortName } from '../utils/chartLabels'
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useProjectStore } from '../stores/project'
import { useDatasetStore } from '../stores/dataset'
import { useConfigStore } from '../stores/config'
import { useThemeStore } from '../stores/theme'
import { useChartTheme } from '../composables/useChartTheme'
import { api } from '../api'
import { ct } from '../utils/chartText'
import { loadPlotlyLib, loadPlotly3d } from '../utils/plotly'

// Plotly is fetched on first render, not with the page.
let Plotly = null
async function ensurePlotly() {
  if (!Plotly) Plotly = await loadPlotlyLib()
  return Plotly
}
import { useI18n } from 'vue-i18n'
import SvgIcon from '../components/SvgIcon.vue'
import AsyncState from '../components/AsyncState.vue'
import { useToast } from '../composables/useToast'
import { apiError, ignoreError } from '../utils/apiError'
import { LONG_TIMEOUT_MS } from '../utils/http'
import { allProjectFiles } from '../utils/analysis'
import {
  isBayesFactor, compareSignificance, topSelectedFeatures, significanceStars, formatSignificance,
  volcanoPoints, volcanoCutLine, resultsSampleCount, fbmFeatureNames, DEFAULT_MIN_ABS_LOG_BF,
} from '../utils/featureStats'

const route = useRoute()
const router = useRouter()
const { toast, addToast } = useToast()
const store = useProjectStore()
const dsStore = useDatasetStore()
const configStore = useConfigStore()
const themeStore = useThemeStore()
const { chartColors, chartLayout, classStyle, featureLabel: _featureLabel } = useChartTheme()
const cfg = configStore.form
const { t } = useI18n()

// State
const loading = ref(false)
const refreshing = ref(false)
const loadError = ref('')
const vizErrors = reactive({})
const summary = ref(null)
const featureStats = ref(null)
const abundanceData = ref([])
const barcodeData = ref(null)
const classHeatmapData = ref(null)
const mspAnnotations = ref({})
const VIZ_TABS = ['prevalence', 'abundance', 'barcode', 'classHeatmap', 'volcano', 'pcoa']
// The chart being looked at is part of the URL: it survives a refresh and the back button.
const vizTab = ref(VIZ_TABS.includes(route.query.viz) ? route.query.viz : 'prevalence')
const pcoaData = ref(null)
const loadingPcoa = ref(false)
const pcoaMethod = ref('pcoa')
const pcoaMetric = ref('braycurtis')
const dataTransform = ref('raw')
const pcoaDim = ref('2d')
const pcoaShowEllipses = ref(true)
const pcoaFbmJobId = ref('')
const pcoaJobs = ref([])
const pcoaFbmFeatures = ref([])
const tsnePerplexity = ref(30)
const umapNeighbors = ref(15)
const umapMinDist = ref(0.1)

// Top N features control — shared across all plots
const abundanceLogScale = ref(false)
const topN = ref(50)
const maxTopN = computed(() => featureStats.value?.selected_count || 50)

// The method of the statistics on screen, not of the selector: the two differ
// while a refresh is pending, and `significance` changes meaning with it.
const statsMethod = computed(() => featureStats.value?.method || cfg.data.feature_selection_method)
const statsIsBayes = computed(() => isBayesFactor(statsMethod.value))

// Computed: top N selected features, strongest first (single source for all plots)
const plotFeatureNames = computed(() => {
  if (!featureStats.value?.features) return []
  return topSelectedFeatures(featureStats.value.features, statsMethod.value, topN.value).map(f => f.name)
})

const volcanoNotShown = computed(() => {
  const { notShown, total } = volcanoPoints(featureStats.value?.features, statsMethod.value)
  return { hidden: notShown, total }
})

// Feature table
const featPage = ref(0)
const featPageSize = 50
const sortField = ref('significance')
const sortDir = ref('asc')
const selectedFeatures = ref([])

// Chart refs
const prevalenceChartEl = ref(null)
const abundanceChartEl = ref(null)
const barcodeChartEl = ref(null)
const classHeatmapChartEl = ref(null)
const volcanoChartEl = ref(null)
const pcoaChartEl = ref(null)

const projectId = computed(() => route.params.id)

// --- Dataset slot logic (from SettingsTab) ---
const datasets = computed(() => store.current?.datasets || [])
const libraryDatasets = computed(() => dsStore.datasets)
const allFiles = computed(() => allProjectFiles(datasets.value))
function findFile(role) { return allFiles.value.find(f => f.role === role) || null }
const xTrainDs = computed(() => findFile('xtrain'))
const yTrainDs = computed(() => findFile('ytrain'))
const xTestDs = computed(() => findFile('xtest'))
const yTestDs = computed(() => findFile('ytest'))
const clinicalDs = computed(() => findFile('clinical'))
const metadataDs = computed(() => findFile('metadata'))
const dsSlots = computed(() => [
  { role: 'xtrain', label: t('data.slot.xtrain'), hint: t('data.slotHint.xtrain'), ds: xTrainDs.value, required: true },
  { role: 'ytrain', label: t('data.slot.ytrain'), hint: t('data.slotHint.ytrain'), ds: yTrainDs.value, required: true },
  { role: 'xtest', label: t('data.slot.xtest'), hint: t('data.slotHint.xtest'), ds: xTestDs.value, required: false },
  { role: 'ytest', label: t('data.slot.ytest'), hint: t('data.slotHint.ytest'), ds: yTestDs.value, required: false },
  { role: 'clinical', label: t('data.slot.clinical'), hint: t('data.slotHint.clinical'), ds: clinicalDs.value, required: false },
])

const formatExample = [
  'feature\tsample_1\tsample_2\tsample_3',
  'msp_0001\t0.0012\t0\t0.0450',
  'msp_0002\t0\t0.0031\t0.0007',
  '',
  'sample\tclass',
  'sample_1\t0',
  'sample_2\t1',
  'sample_3\t1',
].join('\n')

/** Per-slot upload state: { busy, pct, error, done } */
const uploads = reactive({})
const hasTrainData = computed(() => xTrainDs.value && yTrainDs.value)

// Metadata column selection for regression
const metadataColumns = ref([])
const selectedYColumn = ref(null)

onMounted(() => {
  dsStore.fetchDatasets()
  // Load metadata columns if metadata file already present
  nextTick(() => { if (metadataDs.value) fetchMetadataColumns() })
})

async function uploadFile(event, role) {
  const input = event.target
  const file = input.files[0]
  if (!file) return
  const formData = new FormData()
  formData.append('file', file)
  uploads[role] = { busy: true, pct: 0, error: '', done: false }
  try {
    // The slot that was clicked decides the role — not the file's name.
    await api.projects.uploadDataset(projectId.value, formData, {
      params: { role },
      timeout: LONG_TIMEOUT_MS,
      onUploadProgress: (ev) => {
        if (ev.total) uploads[role].pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100))
      },
    })
    await store.fetchOne(projectId.value)
    dsStore.fetchDatasets().catch(ignoreError)
    if (findFile(role)) {
      uploads[role] = { busy: false, pct: 100, error: '', done: true }
      setTimeout(() => { if (uploads[role]?.done) uploads[role].done = false }, 4000)
    } else {
      // The file is stored but was not attached to this slot.
      uploads[role] = { busy: false, pct: 0, done: false, error: t('data.uploadNotAssigned', { name: file.name }) }
    }
    if (role === 'metadata') await fetchMetadataColumns()
    else loadAll()
  } catch (e) {
    uploads[role] = { busy: false, pct: 0, done: false, error: t('data.uploadFailed', { error: apiError(e) }) }
  } finally {
    input.value = ''
  }
}

async function pickFromLibrary(event, role) {
  const dsId = event.target.value
  if (!dsId) return
  try {
    await dsStore.assignDataset(dsId, projectId.value)
    await store.fetchOne(projectId.value)
    if (!findFile(role)) {
      uploads[role] = { busy: false, pct: 0, done: false, error: t('data.libraryNoRole', { slot: role }) }
    } else {
      uploads[role] = { busy: false, pct: 0, done: false, error: '' }
    }
    loadAll()
  } catch (e) {
    toast.error(t('data.assignFailed', { error: apiError(e) }))
  }
  event.target.value = ''
}

async function clearSlot(role) {
  const file = allFiles.value.find(f => f.role === role)
  if (!file) return
  try {
    await dsStore.unassignDataset(file.datasetId, projectId.value)
    await store.fetchOne(projectId.value)
    if (role === 'metadata') {
      metadataColumns.value = []
      selectedYColumn.value = null
    }
    if (!hasTrainData.value) {
      summary.value = null
      featureStats.value = null
    }
    // Nothing is deleted (the dataset stays in the library), so offer the way back.
    addToast(t('data.removedFromProject', { name: file.filename }), 'info', 8000, {
      action: { label: t('common.undo'), onClick: () => undoClear(file.datasetId) },
    })
  } catch (e) {
    toast.error(t('data.unassignFailed', { error: apiError(e) }))
  }
}

async function undoClear(datasetId) {
  try {
    await dsStore.assignDataset(datasetId, projectId.value)
    await store.fetchOne(projectId.value)
    loadAll()
  } catch (e) {
    toast.error(t('data.assignFailed', { error: apiError(e) }))
  }
}

async function fetchMetadataColumns() {
  const md = metadataDs.value
  if (!md) { metadataColumns.value = []; return }
  try {
    const { data } = await api.datasets.metadataColumns(md.datasetId,
      { silentError: true },
    )
    metadataColumns.value = (data.columns || []).filter(c => c.type === "numeric").map(c => c.name)
  } catch (e) {
    ignoreError(e)
    metadataColumns.value = []
  }
}

async function onYColumnSelected() {
  if (!selectedYColumn.value || !metadataDs.value) return
  try {
    await api.datasets.yFromMetadata(metadataDs.value.datasetId,
      { column: selectedYColumn.value }
    )
    await store.fetchOne(projectId.value)
    loadAll()
  } catch (e) {
    toast.error(t('data.yVariableFailed', { error: apiError(e) }))
  }
}

// --- Feature table logic ---
const sortedFeatures = computed(() => {
  if (!featureStats.value?.features) return []
  const arr = [...featureStats.value.features]
  const field = sortField.value
  const dir = sortDir.value === 'asc' ? 1 : -1
  arr.sort((a, b) => {
    let va = a[field], vb = b[field]
    if (va == null && vb == null) return 0
    if (va == null) return 1
    if (vb == null) return -1
    if (typeof va === 'string') return va.localeCompare(vb) * dir
    return (va - vb) * dir
  })
  return arr
})

const paginatedFeatures = computed(() => {
  const start = featPage.value * featPageSize
  return sortedFeatures.value.slice(start, start + featPageSize)
})

// "Ascending" puts the weakest Bayes factors first: start the table strongest first.
watch(statsIsBayes, (bayes) => {
  if (sortField.value === 'significance') sortDir.value = bayes ? 'desc' : 'asc'
}, { immediate: true })

function sortBy(field) {
  if (sortField.value === field) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  } else {
    sortField.value = field
    sortDir.value = 'asc'
  }
  featPage.value = 0
}

function ariaSort(field) {
  if (sortField.value !== field) return 'none'
  return sortDir.value === 'asc' ? 'ascending' : 'descending'
}

function sortIcon(field) {
  if (sortField.value !== field) return ''
  return sortDir.value === 'asc' ? '\u25B2' : '\u25BC'
}

function featureRowClass(f) {
  if (!f.selected) return 'row-dimmed'
  if (f.class === 0) return 'row-class0'
  if (f.class === 1) return 'row-class1'
  return ''
}

function toggleFeature(f) {
  const idx = selectedFeatures.value.indexOf(f.name)
  if (idx >= 0) {
    selectedFeatures.value.splice(idx, 1)
  } else if (selectedFeatures.value.length < 20) {
    selectedFeatures.value.push(f.name)
  }
}

// --- Class label editing ---
function setClassLabel(index, value) {
  if (!cfg.data.classes) {
    cfg.data.classes = summary.value?.class_labels ? [...summary.value.class_labels] : []
  }
  cfg.data.classes[index] = value
}

function classDisplayName(index, rawLabel) {
  // Show saved name from project DB, fall back to config, fall back to raw label
  const saved = store.current?.class_names
  if (saved && saved[rawLabel]) return saved[rawLabel]
  if (cfg.data.classes && cfg.data.classes[index]) return cfg.data.classes[index]
  return ''
}

/** Name of a class for charts and tables: the user's own label when one was given. */
function classNameFor(cls) {
  const labels = summary.value?.class_labels || []
  const idx = labels.findIndex(l => String(l) === String(cls))
  const custom = idx >= 0 ? classDisplayName(idx, labels[idx]) : ''
  if (custom && String(custom) !== String(cls)) return custom
  return t('data.classN', { label: cls })
}

function isTargetClass(index) {
  const labels = summary.value?.class_labels || []
  // By default, last class (typically "1") is the target
  // If inverse_classes is on, first class (typically "0") becomes the target
  if (cfg.data.inverse_classes) return index === 0
  return index === labels.length - 1
}

async function saveClassNames() {
  if (!summary.value?.class_labels) return
  const names = {}
  summary.value.class_labels.forEach((cls, i) => {
    const val = cfg.data.classes?.[i]
    if (val && val !== cls) names[cls] = val
  })
  try {
    await store.updateProject(projectId.value, { class_names: names })
    renderCurrentViz()
  } catch (e) {
    toast.error(t('data.classNamesFailed', { error: apiError(e) }))
  }
}

// --- Theme colors (from shared composable) ---
// chartColors() and chartLayout() imported from useChartTheme

// --- API calls ---
async function loadSummary() {
  if (!hasTrainData.value) return
  try {
    const { data } = await api.dataExplore.summary(projectId.value, { timeout: LONG_TIMEOUT_MS })
    summary.value = data
    // Restore saved class names into config
    const saved = store.current?.class_names
    if (saved && data.class_labels) {
      cfg.data.classes = data.class_labels.map(cls => saved[cls] || cls)
    }
  } catch (e) {
    summary.value = null
    throw e
  }
}

async function loadFeatureStats() {
  if (!hasTrainData.value) return
  featPage.value = 0
  try {
    const { data } = await api.dataExplore.featureStats(projectId.value, {
      params: {
        method: cfg.data.feature_selection_method,
        prevalence_pct: cfg.data.feature_minimal_prevalence_pct,
        max_pvalue: cfg.data.feature_maximal_adj_pvalue,
        min_feature_value: cfg.data.feature_minimal_feature_value,
      },
      timeout: LONG_TIMEOUT_MS,
    })
    featureStats.value = data
    // Set topN to min(selected_count, 50)
    topN.value = Math.min(data.selected_count || 50, 50)
  } catch (e) {
    featureStats.value = null
    throw e
  }
}

/** Run one chart loader; a failure shows in that chart's panel with Retry. */
async function guardViz(tab, fn) {
  vizErrors[tab] = ''
  try {
    await fn()
  } catch (e) {
    if (e?.response?.status === 404 && tab === 'pcoa') { ignoreError(e); pcoaData.value = null; return }
    vizErrors[tab] = apiError(e)
  }
}

async function loadAbundance() {
  const feats = plotFeatureNames.value
  if (feats.length === 0 || !hasTrainData.value) return
  await guardViz('abundance', async () => {
    const { data } = await api.dataExplore.featureAbundance(projectId.value, {
      params: { features: feats.join(','), transform: dataTransform.value },
      timeout: LONG_TIMEOUT_MS,
    })
    abundanceData.value = data.features || []
    await nextTick()
    renderAbundanceChart()
  })
}

async function loadMspAnnotations() {
  if (!featureStats.value?.features) return
  const names = featureStats.value.features.map(f => f.name).filter(n => n.startsWith('msp_'))
  if (names.length === 0) return
  try {
    // Annotations are a nicety (species names): never block or alarm the page for them.
    const { data } = await api.dataExplore.mspAnnotations({ features: names }, { silentError: true })
    mspAnnotations.value = data.annotations || {}
    renderCurrentViz()
  } catch (e) {
    ignoreError(e)
  }
}

/** Get a short display label for a feature: "msp_0069 P. vulgatus" */
function featureLabel(name) {
  return _featureLabel(name, mspAnnotations.value)
}

async function loadBarcodeData() {
  const feats = plotFeatureNames.value
  if (feats.length === 0 || !hasTrainData.value) return
  await guardViz('barcode', async () => {
    const { data } = await api.dataExplore.barcode(projectId.value, {
      params: { features: feats.join(','), transform: dataTransform.value },
      timeout: LONG_TIMEOUT_MS,
    })
    barcodeData.value = data
    await nextTick()
    renderBarcodeChart()
  })
}

async function loadClassHeatmap() {
  const feats = plotFeatureNames.value
  if (feats.length === 0 || !hasTrainData.value) return
  await guardViz('classHeatmap', async () => {
    const { data } = await api.dataExplore.classHeatmap(projectId.value, {
      params: { features: feats.join(','), transform: dataTransform.value },
      timeout: LONG_TIMEOUT_MS,
    })
    classHeatmapData.value = data
    await nextTick()
    renderClassHeatmapChart()
  })
}

async function loadPcoaJobs() {
  try {
    const { data } = await api.analysis.listJobs(projectId.value, { silentError: true })
    pcoaJobs.value = (data || [])
      .filter(j => j.status === 'completed')
      .map(j => ({ id: j.job_id, label: j.name || t('data.jobNamed', { id: j.job_id.slice(0, 8) }) }))
  } catch (e) { ignoreError(e); pcoaJobs.value = [] }
}

async function onFbmJobChange() {
  if (!pcoaFbmJobId.value) {
    pcoaFbmFeatures.value = []
    loadPcoa()
    return
  }
  try {
    const { data } = await api.analysis.jobResults(projectId.value, pcoaFbmJobId.value, { timeout: LONG_TIMEOUT_MS })
    // The interval is over the samples the models were fitted on; without that
    // number there is no FBM to compute, and the population size is not a substitute.
    const n = resultsSampleCount(data)
    if (n == null) {
      toast.error(t('data.fbmFailed', { error: t('data.fbmNoSampleCount') }))
      pcoaFbmFeatures.value = []
      loadPcoa()
      return
    }
    pcoaFbmFeatures.value = fbmFeatureNames(data?.population, n)
    loadPcoa()
  } catch (e) {
    toast.error(t('data.fbmFailed', { error: apiError(e) }))
    pcoaFbmFeatures.value = []
    loadPcoa()
  }
}

async function loadPcoa() {
  if (!hasTrainData.value) return
  loadingPcoa.value = true
  vizErrors.pcoa = ''
  try {
    const params = { method: pcoaMethod.value, metric: pcoaMetric.value, transform: dataTransform.value }
    if (pcoaMethod.value === 'tsne') {
      params.perplexity = tsnePerplexity.value
    } else if (pcoaMethod.value === 'umap') {
      params.n_neighbors = umapNeighbors.value
      params.min_dist = umapMinDist.value
    }
    if (pcoaDim.value === '3d') params.n_components = 3
    if (pcoaFbmFeatures.value.length > 0) {
      params.features = pcoaFbmFeatures.value.join(',')
    }
    const { data } = await api.dataExplore.ordination(projectId.value, { params, timeout: LONG_TIMEOUT_MS })
    pcoaData.value = data
    await nextTick()
    renderPcoaChart()
  } catch (e) {
    if (e.response?.status === 404) {
      ignoreError(e)
      pcoaData.value = null
    } else {
      vizErrors.pcoa = apiError(e)
    }
  } finally {
    loadingPcoa.value = false
  }
}

let _loadSeq = 0
async function loadAll() {
  if (!hasTrainData.value) return
  const mine = ++_loadSeq
  loading.value = true
  loadError.value = ''
  try {
    // Summary and feature statistics are independent: ask for both at once.
    await Promise.all([loadSummary(), loadFeatureStats()])
    if (mine !== _loadSeq) return
    loading.value = false
    await nextTick()
    renderCurrentViz()
    // The remaining charts fill in behind the first one; each reports its own failure.
    loadMspAnnotations()
    await Promise.all([loadAbundance(), loadBarcodeData()])
  } catch (e) {
    if (mine !== _loadSeq) { ignoreError(e); return }
    loadError.value = apiError(e)
  } finally {
    if (mine === _loadSeq) loading.value = false
  }
}

function retryCurrentViz() {
  const tab = vizTab.value
  if (tab === 'abundance') return loadAbundance()
  if (tab === 'barcode') return loadBarcodeData()
  if (tab === 'classHeatmap') return loadClassHeatmap()
  if (tab === 'pcoa') return loadPcoa()
  return loadAll()
}

/** One sentence describing the visible chart, for screen-reader users. */
const chartSummary = computed(() => {
  if (!featureStats.value) return ''
  return t('data.chartSummary', {
    chart: t(`data.${vizTab.value}`),
    n: plotFeatureNames.value.length,
    selected: featureStats.value.selected_count,
    total: featureStats.value.n_features,
  })
})

// Debounced refresh for filter changes
let _refreshTimer = null
function debouncedRefresh() {
  clearTimeout(_refreshTimer)
  _refreshTimer = setTimeout(async () => {
    refreshing.value = true
    try {
      await loadFeatureStats()
      loadError.value = ''
      await Promise.all([loadAbundance(), loadBarcodeData()])
      renderCurrentViz()
    } catch (e) {
      loadError.value = apiError(e)
    } finally {
      refreshing.value = false
    }
  }, 500)
}

/** Left margin for feature labels: generous on a desktop, bounded on a narrow screen. */
function leftMargin(max) {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1200
  return Math.max(70, Math.min(max, Math.round(w * 0.28)))
}

// --- Chart renderers ---
async function renderPrevalenceChart() {
  await nextTick()
  await ensurePlotly()
  if (!prevalenceChartEl.value || !featureStats.value) return
  const c = chartColors()

  const names = plotFeatureNames.value
  if (names.length === 0) return
  const featureMap = Object.fromEntries(featureStats.value.features.map(f => [f.name, f]))
  const features = names.map(n => featureMap[n]).filter(Boolean)

  const nFeat = features.length
  const barH = 0.35  // half-height of overall bar

  // ggplot-like: numeric y-axis with shapes for equal spacing
  const shapes = []
  const annotations = []

  for (let i = 0; i < nFeat; i++) {
    const f = features[i]
    // Overall prevalence bar (faint background)
    shapes.push({
      type: 'rect', x0: 0, x1: f.prevalence || 0,
      y0: i - barH, y1: i + barH,
      fillcolor: c.dimmed + '55', line: { width: 0 },
    })
    // Significance stars
    const stars = significanceStars(f.significance, statsMethod.value)
    if (stars) {
      annotations.push({
        x: Math.max(f.prevalence_0 || 0, f.prevalence_1 || 0, f.prevalence || 0) + 3,
        y: i,
        text: stars,
        showarrow: false,
        font: { color: c.danger, size: 12, family: 'monospace' },
      })
    }
  }

  // Class-specific markers as scatter traces
  const traces = [
    {
      type: 'scatter', mode: 'markers', name: classNameFor(0),
      x: features.map(f => f.prevalence_0),
      y: features.map((_, i) => i),
      marker: { color: c.class0, size: 8, symbol: 'circle' },
    },
    {
      type: 'scatter', mode: 'markers', name: classNameFor(1),
      x: features.map(f => f.prevalence_1),
      y: features.map((_, i) => i),
      marker: { color: c.class1, size: 8, symbol: 'diamond' },
    },
  ]

  Plotly.newPlot(prevalenceChartEl.value, traces, chartLayout({
    xaxis: { title: { text: t('data.axis.prevalencePct'), font: { color: c.text } }, range: [0, 105], gridcolor: c.grid, color: c.text },
    yaxis: {
      tickvals: features.map((_, i) => i), ticktext: features.map(f => featureLabel(f.name)),
      range: [nFeat - 0.5, -0.5], automargin: true, color: c.text, fixedrange: true,
    },
    height: Math.max(400, nFeat * 22),
    shapes,
    annotations,
    legend: { orientation: 'h', y: 1.05, font: { color: c.text } },
    margin: { t: 30, b: 50, l: leftMargin(180), r: 40 },
  }), { responsive: true, displayModeBar: false })
}

async function renderAbundanceChart() {
  await nextTick()
  await ensurePlotly()
  if (!abundanceChartEl.value || abundanceData.value.length === 0) return
  const c = chartColors()

  // Sort features by significance (most significant at top, like prevalence)
  let features = [...abundanceData.value]
  if (featureStats.value) {
    const byName = new Map(featureStats.value.features.map(f => [f.name, f]))
    const cmp = compareSignificance(statsMethod.value)
    features.sort((a, b) => cmp(byName.get(a.name), byName.get(b.name)))
  }

  const nFeat = features.length
  const classKeys = [...new Set(features.flatMap(f => Object.keys(f.classes)))].sort()
  const nCls = classKeys.length
  const clsColors = classKeys.map(k => k === '0' ? c.class0 : c.class1)
  const clsFills = classKeys.map(k => k === '0' ? c.class0Alpha : c.class1Alpha)

  // ggplot-like layout: numeric y for equal spacing, grouped boxes per class
  const boxH = 0.18 / nCls         // half-height of one box (thin)
  const offsets = nCls === 2 ? [-0.14, 0.14] : [0]

  const shapes = []
  const traces = []

  // Legend entries (one invisible scatter per class)
  for (let ci = 0; ci < nCls; ci++) {
    traces.push({
      type: 'scatter', mode: 'markers', x: [null], y: [null],
      name: classNameFor(classKeys[ci]),
      marker: { color: clsColors[ci], size: 10, symbol: 'square' },
      showlegend: true,
    })
  }

  for (let ci = 0; ci < nCls; ci++) {
    const cls = classKeys[ci]
    const col = clsColors[ci]
    const fill = clsFills[ci]

    // Hover trace for this class
    const hoverX = [], hoverY = [], hoverText = []

    const isTransformed = dataTransform.value && dataTransform.value !== 'raw'
    const useLogAxis = abundanceLogScale.value && !isTransformed
    for (let i = 0; i < nFeat; i++) {
      const rawStats = features[i].classes[cls]
      if (!rawStats) continue
      // Zero-replacement is only meaningful for raw values on a log axis.
      // When data is already log/zscore transformed, values may be negative
      // and must be plotted directly on a linear axis.
      const logFloor = (rawStats.mean || 1e-6) / 10
      const stats = useLogAxis
        ? { ...rawStats, min: rawStats.min || logFloor, q1: rawStats.q1 || logFloor, median: rawStats.median || logFloor, q3: rawStats.q3 || logFloor, max: rawStats.max || logFloor }
        : rawStats
      const yC = i + offsets[ci]

      // IQR box
      shapes.push({
        type: 'rect', x0: stats.q1, x1: stats.q3,
        y0: yC - boxH, y1: yC + boxH,
        fillcolor: fill, line: { color: col, width: 1.5 },
      })
      // Median line
      shapes.push({
        type: 'line', x0: stats.median, x1: stats.median,
        y0: yC - boxH, y1: yC + boxH,
        line: { color: col, width: 2.5 },
      })
      // Left whisker
      shapes.push({
        type: 'line', x0: stats.min, x1: stats.q1, y0: yC, y1: yC,
        line: { color: col, width: 1 },
      })
      // Right whisker
      shapes.push({
        type: 'line', x0: stats.q3, x1: stats.max, y0: yC, y1: yC,
        line: { color: col, width: 1 },
      })
      // Whisker caps
      shapes.push({
        type: 'line', x0: stats.min, x1: stats.min,
        y0: yC - boxH * 0.5, y1: yC + boxH * 0.5,
        line: { color: col, width: 1.5 },
      })
      shapes.push({
        type: 'line', x0: stats.max, x1: stats.max,
        y0: yC - boxH * 0.5, y1: yC + boxH * 0.5,
        line: { color: col, width: 1.5 },
      })

      hoverX.push(stats.median)
      hoverY.push(yC)
      hoverText.push(
        `<b>${features[i].name}</b> (${classNameFor(cls)})<br>` +
        `${ct('Min')}: ${stats.min.toFixed(6)}<br>Q1: ${stats.q1.toFixed(6)}<br>` +
        `${ct('Median')}: ${stats.median.toFixed(6)}<br>Q3: ${stats.q3.toFixed(6)}<br>` +
        `${ct('Max')}: ${stats.max.toFixed(6)}<br>${ct('Mean')}: ${stats.mean.toFixed(6)}<br>` +
        `n=${stats.n}<extra></extra>`
      )
    }

    // Invisible scatter for hover tooltips
    traces.push({
      type: 'scatter', mode: 'markers',
      x: hoverX, y: hoverY,
      hovertemplate: hoverText,
      marker: { color: c.transparent, size: 14 },
      showlegend: false,
    })
  }

  // Significance annotations on the right
  const annotations = []
  if (featureStats.value) {
    for (let i = 0; i < nFeat; i++) {
      const item = features[i]
      const fstat = featureStats.value.features.find(f => f.name === item.name)
      const stars = significanceStars(fstat?.significance, statsMethod.value)
      if (stars) {
        const maxVal = Math.max(...Object.values(item.classes).map(s => s.max))
        annotations.push({
          x: maxVal * 1.1, y: i,
          text: stars,
          showarrow: false,
          font: { color: c.danger, size: 12, family: 'monospace' },
        })
      }
    }
  }

  const isTransformed = dataTransform.value && dataTransform.value !== 'raw'
  const useLogAxis = abundanceLogScale.value && !isTransformed
  const axisTitle = isTransformed
    ? (dataTransform.value === 'log' ? ct('log(abundance)') : ct('z-score'))
    : (useLogAxis ? ct('Abundance (log)') : ct('Abundance'))

  // Compute explicit x-range across all class stats. Plotly's autorange is
  // driven by trace data (here, only medians), not by layout shapes, so the
  // viewport would snap to the medians and clip the whiskers — especially
  // visible under the log transform where every median collapses to log(epsilon).
  let xMin = Infinity, xMax = -Infinity
  for (const f of features) {
    for (const s of Object.values(f.classes)) {
      if (Number.isFinite(s.min) && s.min < xMin) xMin = s.min
      if (Number.isFinite(s.max) && s.max > xMax) xMax = s.max
    }
  }
  let xRange
  if (Number.isFinite(xMin) && Number.isFinite(xMax)) {
    if (useLogAxis) {
      xRange = [Math.log10(Math.max(xMin, 1e-12)), Math.log10(Math.max(xMax, 1e-12))]
    } else {
      const pad = (xMax - xMin) * 0.05 || 1
      xRange = [xMin - pad, xMax + pad]
    }
  }

  Plotly.newPlot(abundanceChartEl.value, traces, chartLayout({
    xaxis: {
      title: { text: axisTitle, font: { color: c.text } },
      type: useLogAxis ? 'log' : 'linear',
      range: xRange,
      gridcolor: c.grid, color: c.text,
    },
    yaxis: {
      tickvals: features.map((_, i) => i), ticktext: features.map(f => featureLabel(f.name)),
      range: [nFeat - 0.5, -0.5], automargin: true, color: c.text, fixedrange: true,
    },
    height: Math.max(400, nFeat * 22),
    shapes,
    annotations,
    legend: { orientation: 'h', y: 1.05, font: { color: c.text } },
    margin: { t: 30, b: 50, l: leftMargin(180), r: 40 },
  }), { responsive: true, displayModeBar: false })
}

async function renderBarcodeChart() {
  await nextTick()
  await ensurePlotly()
  if (!barcodeChartEl.value || !barcodeData.value || barcodeData.value.matrix.length === 0) return
  const c = chartColors()
  const d = barcodeData.value

  // The backend already applies the chosen transform (raw/log/zscore). For
  // raw we re-apply log4 to compress the dynamic range; for log/zscore the
  // values are already on a linear-display-appropriate scale (and include
  // negatives), so we pass them through unchanged and use a divergent or
  // linear colorscale accordingly.
  const transform = d.transform || 'raw'
  const LOG4 = Math.log(4)
  let lo = Infinity, hi = -Infinity
  let z
  let floor
  let colorscale
  let tickVals = []
  let tickTexts = []
  let colorbarTitle

  if (transform === 'raw') {
    const zLog = d.matrix.map(row => row.map(v => {
      if (v <= 0) return null
      const lv = Math.log(v) / LOG4
      if (lv < lo) lo = lv
      if (lv > hi) hi = lv
      return lv
    }))
    if (!isFinite(lo)) lo = -10
    if (!isFinite(hi)) hi = 0
    floor = lo - 1
    z = zLog.map(row => row.map(v => v === null ? floor : v))

    const span = hi - floor
    const whiteEnd = Math.max(0.01, (lo - floor) / span)
    // Viridis, light → dark: perceptually uniform and readable with colour-vision deficiencies.
    const dataColors = ['#fde725', '#a0da39', '#4ac16d', '#1fa187', '#277f8e', '#365c8d', '#46327e', '#440154']
    const zeroBg = c.paper
    colorscale = [[0, zeroBg], [whiteEnd, zeroBg]]
    for (let i = 0; i < dataColors.length; i++) {
      colorscale.push([whiteEnd + (1 - whiteEnd) * (i + 1) / dataColors.length, dataColors[i]])
    }
    const nTicks = 5
    for (let i = 0; i <= nTicks; i++) {
      const lv = lo + (hi - lo) * i / nTicks
      tickVals.push(lv)
      tickTexts.push(Math.pow(4, lv).toExponential(1))
    }
    colorbarTitle = `${ct('Value')} (log\u2084)`
  } else {
    // log or zscore: use the values directly. Raw zeros are masked to null
    // (renders as background) so "absent" cells stay visually empty regardless
    // of where they land under the transform.
    const mask = d.zero_mask || d.matrix.map(row => row.map(() => false))
    z = d.matrix.map((row, ri) => row.map((v, si) => {
      if (mask[ri] && mask[ri][si]) return null
      return Number.isFinite(v) ? v : null
    }))
    for (const row of z) for (const v of row) {
      if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v }
    }
    if (!isFinite(lo)) lo = 0
    if (!isFinite(hi)) hi = 1
    floor = lo

    // Unified divergent colormap (negative colour / neutral / positive colour, from the chart theme). zscore anchors white at 0
    // (data-independent meaning: above/below the mean). log has no natural
    // zero anchor — every value is negative — so stretch the colormap across
    // the actual data range so both blue and red are used.
    colorscale = c.diverging
    if (transform === 'zscore') {
      // Symmetric around 0 using the 95th percentile of |value| so a few
      // outliers don't wash the rest toward white.
      const abs = []
      for (const row of z) for (const v of row) if (Number.isFinite(v)) abs.push(Math.abs(v))
      abs.sort((a, b) => a - b)
      const m = (abs.length > 0 ? abs[Math.floor(abs.length * 0.95)] : 1) || 1
      lo = -m; hi = m; floor = lo
      colorbarTitle = 'z-score'
    } else {
      // log: use the actual (clipped) data range. Clip extremes with 5th/95th
      // percentiles so a few outliers don't distort the scale.
      const vals = []
      for (const row of z) for (const v of row) if (Number.isFinite(v)) vals.push(v)
      vals.sort((a, b) => a - b)
      if (vals.length > 0) {
        lo = vals[Math.floor(vals.length * 0.05)]
        hi = vals[Math.floor(vals.length * 0.95)]
      }
      if (!(hi > lo)) { hi = lo + 1 }
      floor = lo
      colorbarTitle = 'log(abundance)'
    }
  }

  // Split data by class for faceted panels
  const boundaries = [0, ...d.class_boundaries, d.sample_names.length]
  const nCls = d.class_labels.length
  const traces = []
  const annotations = []

  // Compute facet x-axis domains with small gap between panels
  const gap = 0.03
  const totalSpace = 1 - gap * (nCls - 1) - 0.06 // reserve space for colorbar
  const classSizes = []
  for (let ci = 0; ci < nCls; ci++) {
    classSizes.push(boundaries[ci + 1] - boundaries[ci])
  }
  const totalSamples = classSizes.reduce((a, b) => a + b, 0)

  let xPos = 0
  const domains = []
  for (let ci = 0; ci < nCls; ci++) {
    const w = totalSpace * (classSizes[ci] / totalSamples)
    domains.push([xPos, xPos + w])
    xPos += w + gap
  }

  for (let ci = 0; ci < nCls; ci++) {
    const start = boundaries[ci]
    const end = boundaries[ci + 1]
    const classSamples = d.sample_names.slice(start, end)
    const classZ = z.map(row => row.slice(start, end))
    const classRaw = d.matrix.map(row => row.slice(start, end))

    const xRef = ci === 0 ? 'x' : `x${ci + 1}`
    const yRef = ci === 0 ? 'y' : `y${ci + 1}`

    traces.push({
      z: classZ,
      x: classSamples,
      y: d.feature_names.map(n => featureLabel(n)),
      type: 'heatmap',
      colorscale,
      zmin: floor, zmax: hi,
      ...(transform === 'zscore' ? { zmid: 0 } : {}),
      xaxis: xRef,
      yaxis: yRef,
      showscale: ci === nCls - 1,
      colorbar: ci === nCls - 1 ? {
        title: { text: colorbarTitle, font: { color: c.text, size: 10 } },
        ...(tickVals.length > 0 ? { tickvals: tickVals, ticktext: tickTexts } : {}),
        tickfont: { color: c.text, size: 10 },
        len: 0.8, thickness: 12,
      } : undefined,
      hovertemplate: classRaw.map((row, ri) =>
        row.map((v, si) =>
          `${ct('Feature')}: ${d.feature_names[ri]}<br>${ct('Sample')}: ${classSamples[si]}<br>${ct('Value')}: ${v.toExponential(4)}<extra></extra>`
        )
      ),
    })

    // Facet title annotation (class label above each panel)
    annotations.push({
      text: `<b>${classNameFor(d.class_labels[ci])}</b> (n=${classSizes[ci]})`,
      xref: 'paper', yref: 'paper',
      x: (domains[ci][0] + domains[ci][1]) / 2,
      y: 1.04,
      showarrow: false,
      font: { color: c.text, size: 12 },
    })
  }

  // Build layout with multiple x/y axes
  const layout = {
    height: Math.max(300, d.feature_names.length * 20 + 80),
    margin: { t: 40, b: 30, l: leftMargin(120), r: 60 },
    paper_bgcolor: c.paper,
    plot_bgcolor: c.paper,
    font: { family: 'system-ui, sans-serif', size: 12, color: c.text },
    annotations,
  }

  for (let ci = 0; ci < nCls; ci++) {
    const xKey = ci === 0 ? 'xaxis' : `xaxis${ci + 1}`
    const yKey = ci === 0 ? 'yaxis' : `yaxis${ci + 1}`

    layout[xKey] = {
      domain: domains[ci],
      showticklabels: false,
      color: c.text,
      gridcolor: c.grid,
    }
    layout[yKey] = {
      anchor: ci === 0 ? 'x' : `x${ci + 1}`,
      automargin: true,
      color: c.text,
      showticklabels: ci === 0, // only show feature names on leftmost panel
    }
  }

  Plotly.newPlot(barcodeChartEl.value, traces, layout, { responsive: true, displayModeBar: true })
}

async function renderVolcanoChart() {
  await nextTick()
  await ensurePlotly()
  if (!volcanoChartEl.value || !featureStats.value) return
  const c = chartColors()
  const features = featureStats.value.features
  const method = statsMethod.value
  const bayes = isBayesFactor(method)

  // Features the filter did not keep carry no value and are left out; the note
  // under the chart says how many.
  const { points } = volcanoPoints(features, method)
  const xTitle = t('data.axis.meanDifference', { a: classNameFor(1), b: classNameFor(0) })
  const yTitle = bayes ? ct('|log10 BF|') : ct('−log10(raw p)')

  function trace(pts, name, marker) {
    return {
      x: pts.map(p => p.x), y: pts.map(p => p.y),
      text: pts.map(p => p.name),
      customdata: pts.map(p => (p.capped ? '≥ ' : '') + p.y.toFixed(2)),
      hovertemplate: `%{text}<br>${xTitle}: %{x:.4g}<br>${yTitle}: %{customdata}<extra></extra>`,
      mode: 'markers', type: 'scatter', name, marker,
    }
  }

  const traces = []
  const class0 = points.filter(p => p.cls === 0)
  const class1 = points.filter(p => p.cls === 1)
  if (class0.length > 0) traces.push(trace(class0, classNameFor(0), { color: c.class0, size: 6, symbol: 'circle' }))
  if (class1.length > 0) traces.push(trace(class1, classNameFor(1), { color: c.class1, size: 6, symbol: 'diamond' }))

  // The filter cuts on the adjusted p-value, which is not returned: the line
  // drawn is the cut as it shows on this axis, and is labelled as such.
  const cut = volcanoCutLine(features, method, DEFAULT_MIN_ABS_LOG_BF)
  const shapes = []
  const annotations = []
  if (cut) {
    shapes.push({
      type: 'line', x0: 0, x1: 1, xref: 'paper',
      y0: cut.y, y1: cut.y,
      line: { color: c.danger, width: 1, dash: 'dash' },
    })
    annotations.push({
      x: 1, xref: 'paper', xanchor: 'right', y: cut.y, yanchor: 'bottom', showarrow: false,
      text: cut.kind === 'bayes'
        ? `${ct('Selection threshold')}: ${ct('|log10 BF|')} ≥ ${cut.y}`
        : `${ct('Largest raw p among kept features')}: ${cut.p.toExponential(2)}`,
      font: { color: c.text, size: 12 },
    })
  }

  Plotly.newPlot(volcanoChartEl.value, traces, chartLayout({
    xaxis: { title: { text: xTitle, font: { color: c.text } }, gridcolor: c.grid, color: c.text, zeroline: true, zerolinecolor: c.grid },
    yaxis: { title: { text: yTitle, font: { color: c.text } }, gridcolor: c.grid, color: c.text, rangemode: 'tozero' },
    legend: { orientation: 'h', y: 1.12, font: { color: c.text } },
    height: 400,
    shapes,
    annotations,
  }), { responsive: true, displayModeBar: false })
}

async function renderPcoaChart() {
  await nextTick()
  await ensurePlotly()
  if (!pcoaChartEl.value || !pcoaData.value) return
  const c = chartColors()
  const d = pcoaData.value
  const ve = d.variance_explained
  const method = d.method || pcoaMethod.value

  // Build axis labels based on method
  const axisLabel = (dim) => {
    if (method === 'pcoa' && ve) return `PCo${dim} (${ve[dim - 1]}%)`
    if (method === 'tsne') return `t-SNE ${dim}`
    if (method === 'umap') return `UMAP ${dim}`
    return `${ct('Dim')} ${dim}`
  }
  const hoverPrefix = method === 'pcoa' ? 'PCo' : method === 'tsne' ? 't-SNE ' : method === 'umap' ? 'UMAP ' : `${ct('Dim')} `

  // Colour and marker symbol per class: the symbol keeps classes apart without colour.
  const classColorMap = {}
  const classSymbolMap = {}
  d.class_labels.forEach((lbl, i) => {
    const style = classStyle(i)
    classColorMap[lbl] = style.color
    classSymbolMap[lbl] = style.symbol
  })

  if (pcoaDim.value === '3d') {
    await loadPlotly3d()
    if (!pcoaChartEl.value) return
    const traces = d.class_labels.map(cls => {
      const mask = d.sample_classes.map((sc, i) => String(sc) === cls ? i : -1).filter(i => i >= 0)
      return {
        x: mask.map(i => d.coords[i][0]),
        y: mask.map(i => d.coords[i][1]),
        z: mask.map(i => d.coords[i][2]),
        text: mask.map(i => d.sample_names[i]),
        mode: 'markers',
        type: 'scatter3d',
        name: classNameFor(cls),
        marker: { color: classColorMap[cls], symbol: classSymbolMap[cls], size: 4, opacity: 0.85 },
        hovertemplate: `%{text}<br>${hoverPrefix}1: %{x:.3f}<br>${hoverPrefix}2: %{y:.3f}<br>${hoverPrefix}3: %{z:.3f}<extra></extra>`,
      }
    })

    Plotly.newPlot(pcoaChartEl.value, traces, {
      ...chartLayout({ height: 550 }),
      scene: {
        xaxis: { title: { text: axisLabel(1), font: { color: c.text } }, gridcolor: c.grid, color: c.text },
        yaxis: { title: { text: axisLabel(2), font: { color: c.text } }, gridcolor: c.grid, color: c.text },
        zaxis: { title: { text: axisLabel(3), font: { color: c.text } }, gridcolor: c.grid, color: c.text },
        bgcolor: c.paper,
      },
      legend: { orientation: 'h', y: -0.05, font: { color: c.text } },
    }, { responsive: true, displayModeBar: true })
  } else {
    const traces = d.class_labels.map(cls => {
      const mask = d.sample_classes.map((sc, i) => String(sc) === cls ? i : -1).filter(i => i >= 0)
      return {
        x: mask.map(i => d.coords[i][0]),
        y: mask.map(i => d.coords[i][1]),
        text: mask.map(i => d.sample_names[i]),
        mode: 'markers',
        type: 'scatter',
        name: classNameFor(cls),
        marker: { color: classColorMap[cls], symbol: classSymbolMap[cls], size: 7, opacity: 0.8, line: { color: classColorMap[cls], width: 0.5 } },
        hovertemplate: `%{text}<br>${hoverPrefix}1: %{x:.3f}<br>${hoverPrefix}2: %{y:.3f}<extra></extra>`,
      }
    })

    // Add confidence ellipses as scatter traces (filled closed curves)
    if (pcoaShowEllipses.value && d.ellipses) {
      for (const cls of d.class_labels) {
        const ell = d.ellipses[cls]
        if (!ell) continue
        traces.push({
          x: ell.x,
          y: ell.y,
          mode: 'lines',
          type: 'scatter',
          name: t('data.ci95For', { name: classNameFor(cls) }),
          line: { color: classColorMap[cls], width: 2, dash: 'dash' },
          fill: 'toself',
          fillcolor: classColorMap[cls] + '18',
          hoverinfo: 'skip',
          showlegend: false,
        })
      }
    }

    Plotly.newPlot(pcoaChartEl.value, traces, chartLayout({
      xaxis: { title: { text: axisLabel(1), font: { color: c.text } }, gridcolor: c.grid, color: c.text, zeroline: true, zerolinecolor: c.grid },
      yaxis: { title: { text: axisLabel(2), font: { color: c.text } }, gridcolor: c.grid, color: c.text, zeroline: true, zerolinecolor: c.grid },
      legend: { orientation: 'h', y: 1.12, font: { color: c.text } },
      height: 500,
    }), { responsive: true, displayModeBar: false })
  }
}

function renderCurrentViz() {
  if (vizTab.value === 'prevalence') renderPrevalenceChart()
  else if (vizTab.value === 'abundance') renderAbundanceChart()
  else if (vizTab.value === 'barcode') renderBarcodeChart()
  else if (vizTab.value === 'classHeatmap') {
    if (!classHeatmapData.value) loadClassHeatmap()
    else renderClassHeatmapChart()
  }
  else if (vizTab.value === 'volcano') renderVolcanoChart()
  else if (vizTab.value === 'pcoa') {
    if (!pcoaData.value && !loadingPcoa.value) loadPcoa()
    else renderPcoaChart()
  }
}

async function renderClassHeatmapChart() {
  await nextTick()
  await ensurePlotly()
  if (!classHeatmapChartEl.value || !classHeatmapData.value || classHeatmapData.value.matrix.length === 0) return
  const d = classHeatmapData.value

  // Row-center on per-feature mean so colors show per-class deviation.
  // Use a global 95th-percentile of |value| for the color scale: robust to a
  // single high-variance outlier row (which otherwise flattens every other row
  // under global max-abs scaling) and keeps magnitude information (which full
  // per-row renormalization would destroy — especially bad with 2 classes where
  // every centered row collapses to exactly [+x, -x]).
  const rowCentered = d.matrix.map(row => {
    const valid = row.filter(v => Number.isFinite(v))
    if (valid.length === 0) return row.map(() => 0)
    const mean = valid.reduce((a, b) => a + b, 0) / valid.length
    return row.map(v => Number.isFinite(v) ? v - mean : 0)
  })
  const absVals = []
  for (const row of rowCentered) for (const v of row) if (Number.isFinite(v)) absVals.push(Math.abs(v))
  absVals.sort((a, b) => a - b)
  const p95 = absVals.length > 0 ? absVals[Math.floor(absVals.length * 0.95)] : 1
  const maxAbs = p95 > 0 ? p95 : 1

  // Divergent colorscale from the chart theme: below the row mean → neutral → above it
  const colorscale = chartColors().diverging

  const customdata = d.matrix.map((row, i) =>
    row.map((v, j) => [v, rowCentered[i][j]])
  )

  const trace = {
    z: rowCentered,
    x: d.class_labels.map(cls => classNameFor(cls)),
    y: d.feature_names.map(featureLabel),
    type: 'heatmap',
    colorscale,
    zmin: -maxAbs,
    zmax: maxAbs,
    zmid: 0,
    customdata,
    hovertemplate: `${ct('Feature')}: %{y}<br>${ct('Class')}: %{x}<br>${ct('Value')} (${d.transform}): %{customdata[0]:.4g}<br>${ct('Δ from row mean')}: %{customdata[1]:.4g}<extra></extra>`,
    colorbar: { title: { text: 'Δ ' + d.transform }, thickness: 12 },
  }

  const layout = chartLayout({
    title: t('data.classHeatmapTitle', { transform: d.transform }),
    xaxis: { title: t('data.axis.class'), side: 'bottom' },
    yaxis: { title: t('data.axis.feature'), autorange: 'reversed', tickfont: { size: 10 } },
    margin: { l: leftMargin(220), r: 40, t: 50, b: 60 },
  })

  // Force complete redraw to avoid Plotly cached state when transform changes
  Plotly.purge(classHeatmapChartEl.value)
  Plotly.newPlot(classHeatmapChartEl.value, [trace], layout, { responsive: true, displayModeBar: true })
}

// Watchers for chart rendering
watch(vizTab, async (tab) => {
  router.replace({ query: { ...route.query, viz: tab === 'prevalence' ? undefined : tab } }).catch(() => {})
  await nextTick()
  renderCurrentViz()
})

watch(() => themeStore.isDark, () => renderCurrentViz())

// When topN changes, reload abundance/barcode data and re-render all
let _topNTimer = null
watch(topN, () => {
  clearTimeout(_topNTimer)
  _topNTimer = setTimeout(async () => {
    await Promise.all([loadAbundance(), loadBarcodeData()])
    renderCurrentViz()
  }, 300)
})

// Re-render PCoA when switching 2D/3D
watch(pcoaDim, () => {
  if (pcoaData.value) renderPcoaChart()
})

// Watch for dataset changes (after upload/assign). loadAll() ignores stale
// answers, so a second trigger while one is running cannot leave old data up.
watch(hasTrainData, (val, old) => { if (val && !old) loadAll() })

const CHART_REFS = [prevalenceChartEl, abundanceChartEl, barcodeChartEl, classHeatmapChartEl, volcanoChartEl, pcoaChartEl]
onBeforeUnmount(() => {
  clearTimeout(_refreshTimer)
  clearTimeout(_topNTimer)
  _loadSeq++
  // Plotly keeps WebGL contexts and listeners alive until purged.
  for (const r of CHART_REFS) {
    if (Plotly && r.value) { try { Plotly.purge(r.value) } catch { /* already gone */ } }
  }
})

onMounted(() => {
  if (hasTrainData.value) loadAll()
  loadPcoaJobs()
  // Restore class names from project DB into config
  const saved = store.current?.class_names
  if (saved && summary.value?.class_labels) {
    cfg.data.classes = summary.value.class_labels.map(cls => saved[cls] || cls)
  }
})
</script>

<style scoped>
.data-tab { max-width: 100%; }

.summary-bar {
  display: flex;
  gap: 1rem;
  margin-bottom: 1rem;
}

.stat-card {
  background: var(--bg-card);
  padding: 0.75rem 1.25rem;
  border-radius: 8px;
  box-shadow: var(--shadow);
  text-align: center;
  flex: 1;
}

.stat-value {
  font-size: 1.3rem;
  font-weight: 700;
  color: var(--text-primary);
}
.stat-value.accent { color: var(--accent); }
.stat-label { font-size: 0.75rem; color: var(--text-faint); margin-top: 0.15rem; }

/* Two-panel layout */
.data-panels {
  display: grid;
  grid-template-columns: 340px 1fr;
  gap: 1.5rem;
  align-items: start;
}

.left-panel {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-height: calc(100vh - 200px);
  overflow-y: auto;
  position: sticky;
  top: 80px;
}

.right-panel {
  min-width: 0;
}

/* Dataset slots (2x2) */
.ds-grid {
  display: grid;
  /* minmax(0, …): a wide child (a select, a long file name) must not widen its
     column and push the other one out of the panel. */
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.5rem;
}

.ds-slot {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 0.2rem;
  padding: 0.4rem 0.6rem;
  border-radius: 6px;
  border: 1.5px dashed var(--border);
  font-size: 0.75rem;
}
.ds-slot.ok { border-color: var(--success); border-style: solid; background: var(--success-bg-alt); }
.ds-slot.missing { border-color: var(--warning); background: var(--warning-bg-alt); }
.ds-slot.optional:not(.ok) { border-color: var(--border-light); background: var(--bg-badge); }

.ds-role {
  font-weight: 600;
  color: var(--text-secondary);
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.ds-file {
  color: var(--success-dark);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ds-upload {
  cursor: pointer;
  color: var(--text-primary);
  font-size: 0.75rem;
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 0.15rem 0.4rem;
  text-align: center;
  transition: background 0.15s;
}
.ds-upload:hover { background: var(--bg-card-hover); }
.ds-slot select, .ds-slot input { max-width: 100%; min-width: 0; }

.metadata-y-select {
  margin-top: 0.3rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.metadata-y-select label {
  font-size: 0.75rem;
  color: var(--text-secondary);
}
.metadata-y-select select {
  font-size: 0.75rem;
  padding: 0.15rem 0.3rem;
  border-radius: 4px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  width: 100%;
}
.regression-badge {
  display: inline-block;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  color: var(--accent);
  background: var(--accent-bg);
  padding: 0.1rem 0.35rem;
  border-radius: 3px;
  letter-spacing: 0.03em;
}
.ds-upload.ds-optional { color: var(--text-faint); border-color: var(--border-light); }
.ds-upload input[type="file"] { display: none; }

.ds-picker {
  font-size: 0.75rem;
  padding: 0.15rem 0.25rem;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--bg-input);
  color: var(--text-body);
  max-width: 100%;
}

.ds-clear {
  background: none;
  border: none;
  color: var(--text-faint);
  cursor: pointer;
  font-size: 0.85rem;
  padding: 0 0.15rem;
  line-height: 1;
  vertical-align: middle;
}
.ds-clear:hover { color: var(--danger); }

/* Sections */
.section {
  background: var(--bg-card);
  padding: 0.75rem 1rem;
  border-radius: 8px;
  box-shadow: var(--shadow);
}

.section-title {
  font-weight: 600;
  font-size: 0.85rem;
  color: var(--text-primary);
  margin-bottom: 0.5rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.badge {
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--accent);
  background: var(--bg-badge);
  padding: 0.1rem 0.4rem;
  border-radius: 10px;
}

/* Form layout */
.form-col {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.form-row {
  display: flex;
  gap: 0.75rem;
  margin-bottom: 0.4rem;
  flex-wrap: wrap;
}

.form-col label, .form-row label {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  font-size: 0.75rem;
  color: var(--text-secondary);
  flex: 1;
  min-width: 80px;
}

input, select {
  padding: 0.3rem 0.4rem;
  border: 1px solid var(--border);
  border-radius: 4px;
  font-size: 0.8rem;
  background: var(--bg-input);
  color: var(--text-body);
}

input[type="checkbox"] {
  width: auto;
  align-self: flex-start;
  margin-top: 0.1rem;
}

.inline-check {
  flex-direction: row !important;
  align-items: center;
  gap: 0.35rem !important;
  font-weight: 600;
  font-size: 0.8rem;
  color: var(--text-primary) !important;
  margin-bottom: 0.4rem;
}

/* Feature table */
.feature-table-scroll {
  max-height: 320px;
  overflow-y: auto;
}

.feature-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.75rem;
}

.feature-table th {
  text-align: left;
  padding: 0.35rem 0.3rem;
  border-bottom: 2px solid var(--border-light);
  color: var(--text-secondary);
  font-weight: 600;
  white-space: nowrap;
  position: sticky;
  top: 0;
  background: var(--bg-card);
  z-index: 1;
}

.feature-table th.sortable { cursor: pointer; user-select: none; }
.feature-table th.sortable:hover { color: var(--text-primary); }

.feature-table td {
  padding: 0.3rem;
  border-bottom: 1px solid var(--border-lighter);
  color: var(--text-body);
}

.feature-table tr { cursor: pointer; transition: background 0.15s; }
.feature-table tbody tr:hover { background: var(--bg-card-hover); }

.feature-name-cell {
  font-weight: 500;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.species-tag {
  font-weight: 400;
  font-style: italic;
  font-size: 0.75rem;
  color: var(--text-faint);
  margin-left: 0.2rem;
}

.row-class0 { border-left: 3px solid #1565c0; }
:root.dark .row-class0 { border-left-color: #4fc3f7; }
.row-class1 { border-left: 3px solid #2e7d32; }
:root.dark .row-class1 { border-left-color: #81c784; }
.row-dimmed { opacity: 0.45; }
.selected-row { background: var(--bg-badge) !important; }

.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  margin-top: 0.5rem;
  font-size: 0.75rem;
}
.pagination button {
  padding: 0.2rem 0.5rem;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--bg-card);
  color: var(--text-body);
  cursor: pointer;
}
.pagination button:disabled { opacity: 0.5; cursor: not-allowed; }

/* Class label inputs */
.class-labels-row {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.3rem;
}
.class-label-chip {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.5rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  transition: border-color 0.2s;
}
.class-label-chip.target {
  border-color: var(--brand);
  background: var(--info-bg);
}
.class-index {
  font-weight: 700;
  font-size: 0.8rem;
  color: var(--text-muted);
  min-width: 1.2em;
  text-align: center;
}
.class-label-input {
  width: 100px;
  padding: 0.2rem 0.35rem;
  font-size: 0.75rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-input);
  color: var(--text-body);
}
.target-badge, .ref-badge {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  padding: 0.1rem 0.3rem;
  border-radius: 3px;
}
.target-badge {
  background: var(--brand);
  color: var(--accent-text);
}
.ref-badge {
  background: var(--bg-badge);
  color: var(--text-muted);
}

/* Viz header with tabs + top-N control */
.viz-header {
  display: flex;
  align-items: flex-end;
  gap: 1rem;
  margin-bottom: 1rem;
}

.topn-control {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.78rem;
  color: var(--text-secondary);
  white-space: nowrap;
  margin-left: auto;
  margin-bottom: 1px;
}

.topn-input {
  width: 52px;
  padding: 0.2rem 0.3rem;
  font-size: 0.78rem;
  text-align: center;
}

.viz-controls {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 0.5rem;
}

.toggle-label {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.8rem;
  color: var(--text-secondary);
  cursor: pointer;
  user-select: none;
}

.toggle-label input[type="checkbox"] {
  accent-color: var(--brand);
}

/* Viz tabs: segmented control */
.viz-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  padding: 0.25rem;
  background: var(--bg-tab-switcher);
  border: 1px solid var(--border);
  border-radius: 9px;
}

.viz-tabs button {
  padding: 0.4rem 0.8rem;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-body);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.viz-tabs button:hover { background: var(--bg-card); color: var(--text-primary); }
.viz-tabs button.active {
  background: var(--accent);
  color: var(--accent-text);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
}
.viz-tabs button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.viz-section { min-height: 350px; }

.plotly-chart { width: 100%; min-height: 300px; }
.plotly-chart-tall { min-height: 400px; }

.ds-state { font-weight: 700; margin-right: 0.15rem; }
.ds-req { font-weight: 400; font-size: 0.75rem; color: var(--text-secondary); margin-left: 0.3rem; text-transform: none; }
.ds-hint { display: block; font-size: 0.75rem; color: var(--text-secondary); line-height: 1.3; margin: 0.15rem 0 0.3rem; }
.ds-upload.busy { opacity: 0.8; cursor: progress; }
.ds-progress { height: 4px; background: var(--border-light); border-radius: 2px; margin-top: 0.3rem; overflow: hidden; }
.ds-progress-bar { height: 100%; background: var(--info); transition: width 0.2s; }
.ds-error { font-size: 0.75rem; color: var(--danger-dark); font-weight: 600; margin-top: 0.3rem; }
.ds-done { font-size: 0.75rem; color: var(--success-dark); font-weight: 600; margin-top: 0.3rem; }
.format-help { margin-top: 0.6rem; font-size: 0.78rem; color: var(--text-secondary); }
.format-help summary { cursor: pointer; font-weight: 600; }
.format-help ul { margin: 0.4rem 0 0.4rem 1.1rem; line-height: 1.45; }
.format-example { background: var(--bg-badge); border-radius: 6px; padding: 0.5rem 0.6rem; font-size: 0.75rem; overflow-x: auto; }
.opt-help { font-size: 0.75rem; color: var(--text-secondary); margin: -0.1rem 0 0.45rem 1.4rem; line-height: 1.35; }
.group-label { font-size: 0.8rem; color: var(--text-secondary); }
.sort-btn { background: none; border: none; padding: 0; font: inherit; color: inherit; cursor: pointer; font-weight: inherit; }
.class-mark { margin-right: 0.25rem; font-size: 0.75rem; }
.refreshing { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.75rem; font-weight: 400; color: var(--text-secondary); margin-left: 0.6rem; }
.mini-spinner { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--border); border-top-color: var(--info); animation: dt-spin 0.8s linear infinite; }
@keyframes dt-spin { to { transform: rotate(360deg); } }
.no-data-yet { text-align: center; }
.no-data-title { font-weight: 600; color: var(--text-primary); margin-bottom: 0.3rem; }
.viz-tabs { overflow-x: auto; }
.info-text { color: var(--text-muted); font-size: 0.82rem; font-style: italic; text-align: center; padding: 2rem 0; }
.chart-note { color: var(--text-muted); font-size: 0.82rem; margin: 0.4rem 0 0; }
.loading { text-align: center; padding: 2rem; color: var(--text-faint); }

/* PCoA */
.pcoa-controls {
  display: flex;
  align-items: flex-end;
  gap: 1rem;
  margin-bottom: 0.75rem;
}
.pcoa-control-item {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  font-size: 0.75rem;
  color: var(--text-secondary);
}
.pcoa-control-item select {
  min-width: 120px;
}
.pcoa-dim-toggle {
  display: flex;
}
.pcoa-dim-toggle button {
  padding: 0.3rem 0.7rem;
  border: 1px solid var(--border);
  background: var(--bg-input);
  color: var(--text-body);
  font-size: 0.8rem;
  cursor: pointer;
}
.pcoa-dim-toggle button:first-child { border-radius: 4px 0 0 4px; }
.pcoa-dim-toggle button:last-child { border-radius: 0 4px 4px 0; border-left: none; }
.pcoa-dim-toggle button.active { background: var(--accent); color: #fff; border-color: var(--accent); }
.pcoa-stats-row {
  display: flex;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 0.5rem;
}
.pcoa-info { font-size: 0.78rem; color: var(--text-faint); }
.pcoa-permanova {
  font-size: 0.78rem;
  color: var(--text-secondary);
  background: var(--bg-badge);
  padding: 0.2rem 0.6rem;
  border-radius: 6px;
  font-family: monospace;
}
.pcoa-permanova.significant { color: var(--success-dark); background: var(--success-bg-alt); }
.sig-star { color: var(--danger); font-weight: 700; margin-left: 0.2rem; }
.plotly-chart-pcoa { min-height: 500px; }

@media (max-width: 1000px) {
  .data-panels { grid-template-columns: 1fr; }
  .left-panel { max-height: none; position: static; }
}
.chart-summary { font-size: 0.82rem; color: var(--text-secondary); margin: 0 0 0.5rem; }
</style>
