/**
 * Ecosystem and stability charts (chart audit A9, A11, A12).
 *
 * A9  an imported network's edge sign comes from its declared type
 * A11 "In FBM signature" marks the features of the FBM, not of the whole population
 * A12 a sparsity level with a single model has no stability index and is never the peak
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import axios from 'axios'
import i18n from '../i18n'
import { RESULTS_KEY } from '../composables/useResultsTab'

const plotly = vi.hoisted(() => ({
  newPlot: vi.fn(() => Promise.resolve()), react: vi.fn(() => Promise.resolve()), purge: vi.fn(), relayout: vi.fn(), register: vi.fn(), Plots: { resize: vi.fn() },
}))
vi.mock('../utils/plotlyBundle', () => ({ default: plotly, TRACE_TYPES_2D: [] }))
vi.mock('../utils/plotly3d', () => ({ default: { name: 'scatter3d' } }))

// Same shape as data/scapis_network.json: an absolute weight next to the type.
const NETWORK = {
  metadata: { name: 'Reference' },
  nodes: ['a', 'b', 'c', 'd'].map((id, i) => ({ id, label: id, x: i, y: i % 2 })),
  edges: [
    { source: 'a', target: 'b', weight: 0.32, correlation: 0.32, type: 'positive' },
    { source: 'b', target: 'c', weight: 0.41, correlation: 0.41, type: 'negative' },
    { source: 'c', target: 'd', weight: 0.35, correlation: 0.35, type: 'negative' },
    { source: 'a', target: 'd', weight: -0.5 },
    { source: 'a', target: 'c', weight: 0.6 },
  ],
}

const model = (fit, named) => ({ metrics: { fit, k: Object.keys(named).length }, named_features: named })
// `c` and `d` are held by a model that is outside the FBM only.
const POPULATION = [model(0.9, { a: 1 }), model(0.88, { a: 1, b: -1 }), model(0.5, { c: 1, d: 1 })]
const filterFBM = (pop) => pop.filter(ind => ind.metrics.fit >= 0.8)

let routes
let saved
let pinia
function fakeApi(config) {
  const url = config.url.split('?')[0]
  const data = url in routes ? routes[url] : {}
  return Promise.resolve({ status: 200, statusText: 'OK', headers: {}, config, data: JSON.parse(JSON.stringify(data)) })
}

async function settle() {
  for (let i = 0; i < 6; i++) { await flushPromises(); await new Promise(r => setTimeout(r, 0)) }
}

/** Traces of the last chart drawn in the element matching `selector`. */
function tracesOf(wrapper, selector) {
  const el = wrapper.find(selector).element
  const call = plotly.newPlot.mock.calls.filter(c => c[0] === el).pop()
  if (!call) throw new Error(`no chart drawn in ${selector}`)
  return call[1]
}

/** Wait for the chart: Plotly is loaded on first use. */
async function drawn(wrapper, selector) {
  await vi.waitFor(() => tracesOf(wrapper, selector), { timeout: 5000, interval: 20 })
  await settle()
}

beforeEach(() => {
  i18n.global.locale.value = 'en'
  pinia = createPinia()
  setActivePinia(pinia)
  saved = axios.defaults.adapter
  axios.defaults.adapter = fakeApi
  plotly.newPlot.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  axios.defaults.adapter = saved
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('external network (A9, A11)', () => {
  async function mountEcosystem({ provide = { [RESULTS_KEY]: { filterFBM } }, network = NETWORK } = {}) {
    routes = {
      '/api/data-explore/p1/external-networks': [],
      '/api/data-explore/reference-networks/list': [{ id: 'scapis', name: 'Reference', n_nodes: 4, n_edges: 5, source: 'reference' }],
      '/api/data-explore/reference-networks/scapis': network,
    }
    const { default: EcosystemTab } = await import('../components/results/EcosystemTab.vue')
    const wrapper = mount(EcosystemTab, {
      props: { projectId: 'p1', jobId: 'j1', population: POPULATION, active: false },
      global: { plugins: [pinia, i18n], provide },
      attachTo: document.body,
    })
    await settle()
    await wrapper.find('.eco-external-select').setValue('scapis')
    await drawn(wrapper, '.eco-external-section .eco-chart')
    return wrapper
  }

  it('an edge declared negative is drawn negative although its weight is positive', async () => {
    const wrapper = await mountEcosystem()
    const lines = tracesOf(wrapper, '.eco-external-section .eco-chart').filter(t => t.mode === 'lines')
    expect(lines.map(t => t.line.dash)).toEqual(['solid', 'dash', 'dash', 'dash', 'solid'])
    const colours = lines.map(t => t.line.color)
    expect(colours[1]).toBe(colours[2])
    expect(colours[1]).not.toBe(colours[0])
    expect(colours[3]).toBe(colours[1])   // no type: the sign of the weight
    expect(colours[4]).toBe(colours[0])
  })

  it('the legend counts the edges by sign', async () => {
    const wrapper = await mountEcosystem()
    const legend = wrapper.find('.eco-external-legend').text().replace(/\s+/g, ' ')
    expect(legend).toContain('Positive (2)')
    expect(legend).toContain('Negative (3)')
  })

  it('a feature held only by models outside the FBM is not marked "in FBM"', async () => {
    const wrapper = await mountEcosystem()
    const nodes = tracesOf(wrapper, '.eco-external-section .eco-chart').find(t => t.mode === 'markers+text')
    expect(nodes.marker.symbol).toEqual(['diamond', 'diamond', 'circle', 'circle'])
    expect(nodes.customdata[0]).toContain('In FBM signature')
    expect(nodes.customdata[2]).not.toContain('In FBM signature')
    expect(wrapper.find('.eco-external-legend').text()).toContain('In FBM signature (2)')
  })

  it('without the family of best models, nothing is marked', async () => {
    const wrapper = await mountEcosystem({ provide: {} })
    const nodes = tracesOf(wrapper, '.eco-external-section .eco-chart').find(t => t.mode === 'markers+text')
    expect(new Set(nodes.marker.symbol)).toEqual(new Set(['circle']))
    expect(wrapper.find('.eco-external-legend').text()).not.toContain('In FBM signature')
  })
})

describe('stability indices (A12)', () => {
  const level = (k, n, v) => ({ k, n_models: n, kuncheva: v, tanimoto: v, cw_rel: v, mean_auc: 0.8, mean_accuracy: 0.8 })
  const analysis = (by_k, peak) => ({
    stability_by_k: by_k,
    dendrogram: { labels: [], clusters: [], n_clusters: 0 },
    feature_sparsity_heatmap: { features: [], sparsity_levels: [], values: [] },
    stats: { n_models: by_k.reduce((s, d) => s + d.n_models, 0), n_features: 10, k_min: 2, k_max: 4, peak_stability_k: peak },
  })

  async function mountStability(data) {
    routes = { '/api/analysis/p1/jobs/j1/stability': data }
    const { default: StabilityTab } = await import('../components/results/StabilityTab.vue')
    const wrapper = mount(StabilityTab, {
      props: { projectId: 'p1', jobId: 'j1', population: [], active: true },
      global: { plugins: [pinia, i18n] },
      attachTo: document.body,
    })
    await drawn(wrapper, '.stab-chart')
    return wrapper
  }
  const indexTraces = (wrapper) =>
    tracesOf(wrapper, '.stab-chart').filter(t => ['Tanimoto', 'Kuncheva', 'CW_rel'].includes(t.name))

  it('a single-model level is a gap and never the peak', async () => {
    const wrapper = await mountStability(analysis([level(2, 5, 0.4), level(3, 1, null), level(4, 3, 0.6)], 4))
    const traces = indexTraces(wrapper)
    expect(traces).toHaveLength(3)
    for (const tr of traces) {
      expect(tr.y).toEqual([0.4, null, 0.6])
      expect(tr.connectgaps).toBe(false)
    }
    expect(wrapper.find('.stab-stats-bar').text()).toContain('k=4')
  })

  it('results stored with 1.0 for a lone model are read the same way', async () => {
    const wrapper = await mountStability(analysis([level(2, 5, 0.4), level(3, 1, 1.0)], 3))
    for (const tr of indexTraces(wrapper)) expect(tr.y).toEqual([0.4, null])
    const bar = wrapper.find('.stab-stats-bar').text()
    expect(bar).toContain('k=2')
    expect(bar).not.toContain('k=3')
  })

  it('says so when no level has two models', async () => {
    const wrapper = await mountStability(analysis([level(2, 1, null), level(3, 1, null)], null))
    for (const tr of indexTraces(wrapper)) expect(tr.y).toEqual([null, null])
    expect(wrapper.find('.stab-note').exists()).toBe(true)
    expect(wrapper.find('.stab-stats-bar').text()).not.toMatch(/k=\d/)
  })

  it('no note when every level can be compared', async () => {
    const wrapper = await mountStability(analysis([level(2, 5, 0.4), level(4, 3, 0.6)], 4))
    expect(wrapper.find('.stab-note').exists()).toBe(false)
  })
})
