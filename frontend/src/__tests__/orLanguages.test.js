/**
 * OR (clause) languages in the frontend: model terms, chips, parameter form.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '../i18n/index.js'
import { modelTerms, modelValues, contributionBlocker, termsFromIndices, termLabel, termRows, coefLabel, formatModelFormula, isOrLanguage } from '../utils/modelTerms'
import { useShapValues } from '../composables/useShapValues'
import ChartHelp from '../components/ChartHelp.vue'
import { parseMarkdown } from '../utils/miniMarkdown'
import CollapsibleSection from '../components/CollapsibleSection.vue'
import { PARAM_DEFS } from '../data/parameterDefs'
import { validateForm } from '../utils/paramValidation'

const OR_MODEL = {
  rank: 3,
  metrics: { language: 'ternary-or', data_type: 'prev', auc: 0.9 },
  features: { 3: 1, 8: 1, 21: 1, 30: -1 },
  named_features: { f3: 1, f8: 1, f21: 1, f30: -1 },
  clauses: [[3, 8], [21], [30]],
  named_clauses: [
    { coef: 1, features: ['f3', 'f8'] },
    { coef: 1, features: ['f21'] },
    { coef: -1, features: ['f30'] },
  ],
}
const CLASSIC = { metrics: { language: 'ternary', data_type: 'raw' }, named_features: { b: 1, a: -1, c: 1 } }

describe('modelTerms', () => {
  it('one term per clause for an OR model, in clause order', () => {
    const terms = modelTerms(OR_MODEL)
    expect(terms.map(t => t.names)).toEqual([['f3', 'f8'], ['f21'], ['f30']])
    expect(terms.map(t => t.coef)).toEqual([1, 1, -1])
  })

  it('one term per feature for a classic model, negatives first then alphabetical', () => {
    expect(modelTerms(CLASSIC).map(t => `${t.names[0]}:${t.coef}`)).toEqual(['a:-1', 'b:1', 'c:1'])
  })

  it('handles missing data', () => {
    expect(modelTerms(null)).toEqual([])
    expect(modelTerms({})).toEqual([])
    expect(modelTerms({ named_clauses: [], named_features: { x: 1 } })).toHaveLength(1)
  })

  it('termsFromIndices groups indices by clause and resolves names', () => {
    const names = Array.from({ length: 40 }, (_, i) => `f${i}`)
    const terms = termsFromIndices({ 3: 1, 8: 1, 21: 1, 30: -1 }, [[3, 8], [21], [30]], names)
    expect(terms.map(t => termLabel(t))).toEqual(['f3 ∨ f8', 'f21', 'f30'])
    expect(terms[2].coef).toBe(-1)
    const classic = termsFromIndices({ '12': -1, '2': 1 }, null, names)
    expect(classic.map(t => t.names[0])).toEqual(['f2', 'f12'])
    expect(termsFromIndices({ 99: 1 }, null, names)[0].names).toEqual(['feature_99'])
  })

  it('labels', () => {
    expect(coefLabel(1)).toBe('+1')
    expect(coefLabel(-1)).toBe('-1')
    expect(coefLabel(2)).toBe('+2')
    expect(termLabel({ names: ['a', 'b'] }, n => n.toUpperCase())).toBe('A ∨ B')
    expect(isOrLanguage('ternary-or')).toBe(true)
    expect(isOrLanguage('ternary')).toBe(false)
  })

  it('formatModelFormula', () => {
    expect(formatModelFormula(OR_MODEL)).toBe('((f3⁰ ∨ f8⁰) + f21⁰) - f30⁰')
    expect(formatModelFormula(CLASSIC)).toBe('(b + c) - a')
    expect(formatModelFormula({ metrics: { language: 'ratio-or', data_type: 'raw' },
      named_clauses: [{ coef: 1, features: ['A', 'B'] }, { coef: -1, features: ['C'] }] })).toBe('(A ∨ B) / (C + ε)')
    expect(formatModelFormula({ metrics: { language: 'pow2', data_type: 'log' }, named_features: { A: 2, B: -1 } })).toBe('2*ln(A) - ln(B)')
    expect(formatModelFormula({ metrics: { language: 'binary' }, named_features: { A: 1 } })).toBe('A')
    expect(formatModelFormula({ metrics: { language: 'binary-or' }, named_features: { A: 1, B: 1, C: 1 },
      named_clauses: [{ coef: 1, features: ['A', 'B'] }, { coef: 1, features: ['C'] }] })).toBe('(A ∨ B) + C')
    expect(formatModelFormula({})).toBe('')
  })
})

describe('ModelTerms component', () => {
  it('renders one chip per clause with the OR sign and the real coefficient', async () => {
    const { default: ModelTerms } = await import('../components/results/ModelTerms.vue')
    const wrapper = mount(ModelTerms, { props: { model: OR_MODEL, labelOf: n => n.toUpperCase() } })
    const chips = wrapper.findAll('.feature-chip')
    expect(chips).toHaveLength(3)
    expect(chips[0].classes()).toContain('clause')
    expect(chips[0].classes()).toContain('positive')
    expect(chips[0].text()).toBe('F3 ∨ F8 (+1)')
    expect(chips[1].classes()).not.toContain('clause')
    expect(chips[2].classes()).toContain('negative')
    expect(chips[2].text()).toBe('F30 (-1)')
  })

  it('shows classic models as before', async () => {
    const { default: ModelTerms } = await import('../components/results/ModelTerms.vue')
    const wrapper = mount(ModelTerms, { props: { model: CLASSIC } })
    expect(wrapper.findAll('.feature-chip').map(c => c.text())).toEqual(['a (-1)', 'b (+1)', 'c (+1)'])
  })
})

describe('model basket keeps clauses', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('copies named_clauses when present', async () => {
    const { useModelBasket } = await import('../composables/useModelBasket')
    const { basketItems, addToBasket } = useModelBasket('projOr')
    addToBasket('job1', 'Job 1', OR_MODEL)
    addToBasket('job1', 'Job 1', { ...CLASSIC, rank: 4 })
    expect(basketItems.value[0].named_clauses).toEqual(OR_MODEL.named_clauses)
    expect(basketItems.value[0].named_clauses).not.toBe(OR_MODEL.named_clauses)
    expect(basketItems.value[1]).not.toHaveProperty('named_clauses')
  })
})

describe('parameter form', () => {
  const languageDef = PARAM_DEFS.find(p => p.category === 'general' && p.key === 'language')
  const algoDef = PARAM_DEFS.find(p => p.category === 'general' && p.key === 'algo')
  const clauseDef = PARAM_DEFS.find(p => p.category === 'beam' && p.key === 'max_clause_size')

  it('offers the OR languages, tied to the Beam algorithm', () => {
    const or = languageDef.options.filter(o => o.value.endsWith('-or'))
    expect(or.map(o => o.value)).toEqual(['bin-or', 'ter-or', 'ratio-or'])
    for (const o of or) expect(o.onlyWith).toEqual({ key: 'algo', values: ['beam'], hint: 'parameters.beamOnly' })
    expect(languageDef.options.some(o => o.value === 'pow2-or')).toBe(false)
    expect(clauseDef).toBeTruthy()
    expect(clauseDef.defaultValue).toBe(3)
    expect(clauseDef.min).toBe(0)
  })

  it('validateForm reports an OR language picked with another algorithm', () => {
    const defs = [algoDef, languageDef]
    const bad = validateForm({ general: { algo: 'ga', language: 'bin,ter-or' } }, defs)
    expect(bad['general.language']).toEqual({
      code: 'onlyWith', params: { option: 'Ternary-OR', other: 'algo', values: 'beam' },
    })
    expect(validateForm({ general: { algo: 'beam', language: 'bin,ter-or' } }, defs)).toEqual({})
    expect(validateForm({ general: { algo: 'ga', language: 'bin,ter' } }, defs)).toEqual({})
  })

  it('ParamField disables unavailable options and keeps a picked one clearable', async () => {
    const { default: ParamField } = await import('../components/ParamField.vue')
    const mountWith = form => mount(ParamField, { props: { def: languageDef, form }, global: { plugins: [i18n] } })
    const byValue = (wrapper, value) => wrapper.findAll('.checkbox-group-item')[languageDef.options.findIndex(o => o.value === value)]

    let w = mountWith({ algo: 'ga', language: 'bin' })
    expect(byValue(w, 'ter-or').classes()).toContain('unavailable')
    expect(byValue(w, 'ter-or').find('input').attributes('disabled')).toBeDefined()
    expect(byValue(w, 'ter-or').attributes('title')).toContain('Beam')
    expect(byValue(w, 'ter').classes()).not.toContain('unavailable')
    expect(byValue(w, 'ter').find('input').attributes('disabled')).toBeUndefined()

    w = mountWith({ algo: 'beam', language: 'bin' })
    expect(byValue(w, 'ter-or').classes()).not.toContain('unavailable')
    expect(byValue(w, 'ter-or').find('input').attributes('disabled')).toBeUndefined()

    const form = { algo: 'ga', language: 'bin,ter-or' }
    w = mountWith(form)
    const item = byValue(w, 'ter-or')
    expect(item.classes()).toContain('unavailable')
    expect(item.find('input').attributes('disabled')).toBeUndefined()
    await item.find('input').trigger('change')
    expect(form.language).toBe('bin')
  })

  it('translates the new keys', () => {
    const { t, te } = i18n.global
    for (const key of ['params.general.language.opt.ter-or', 'params.beam.max_clause_size.label', 'paramErrors.onlyWith', 'parameters.beamOnly']) {
      expect(te(key), key).toBe(true)
    }
    expect(t('paramErrors.onlyWith', { option: 'Ternary-OR', other: 'Algorithm', values: 'beam' })).toContain('Ternary-OR')
  })
})

describe('ModelFormula component (best model as a rule)', () => {
  const BEST = {
    k: 4, auc: 0.9, threshold: 1.5, language: 'Ternary-OR', data_type: 'prev',
    features: { 3: 1, 8: 1, 21: 1, 30: -1 }, clauses: [[3, 8], [21], [30]],
  }
  const NAMES = Array.from({ length: 40 }, (_, i) => `f${i}`)

  it('shows positive and negative terms, the decision and the exact formula', async () => {
    const { default: ModelFormula } = await import('../components/results/ModelFormula.vue')
    const wrapper = mount(ModelFormula, {
      global: { plugins: [i18n] },
      props: { model: BEST, featureNames: NAMES, classNameFor: c => (c === 1 ? 'Cirrhosis' : 'Healthy') },
    })
    expect(wrapper.findAll('.rule-side.positive .rule-chip').map(c => c.text())).toEqual(['f3 ∨ f8', 'f21'])
    expect(wrapper.findAll('.rule-side.negative .rule-chip').map(c => c.text())).toEqual(['f30'])
    expect(wrapper.find('.rule-op').text()).toBe('−')
    expect(wrapper.find('.formula-text').text()).toBe('((f3⁰ ∨ f8⁰) + f21⁰) - f30⁰ ≥ 1.5')
    const decision = wrapper.find('.rule-decision').text()
    expect(decision).toContain('Cirrhosis')
    expect(decision).toContain('score ≥ 1.5')
    expect(decision).toContain('Healthy')
    expect(wrapper.find('.rule-meta').text()).toBe('Ternary-OR · prev · 4 features in 3 terms')
    expect(wrapper.findAll('.rule-legend li')).toHaveLength(3)
  })

  it('writes a ratio model as a fraction with ε and a binary model without a negative side', async () => {
    const { default: ModelFormula } = await import('../components/results/ModelFormula.vue')
    const ratio = mount(ModelFormula, {
      global: { plugins: [i18n] },
      props: { model: { language: 'ratio', data_type: 'raw', threshold: 1, features: { 0: 1, 1: -1 } }, featureNames: ['a', 'b'] },
    })
    expect(ratio.find('.rule-visual').classes()).toContain('ratio')
    expect(ratio.find('.rule-chip.epsilon').exists()).toBe(true)
    expect(ratio.find('.formula-text').text()).toBe('a / (b + ε) ≥ 1')

    const binary = mount(ModelFormula, {
      global: { plugins: [i18n] },
      props: { model: { language: 'bin', data_type: 'prev', threshold: 2, features: { 0: 1, 1: 1 } }, featureNames: ['a', 'b'], isRegression: true },
    })
    expect(binary.find('.rule-side.negative').exists()).toBe(false)
    expect(binary.find('.rule-decision').exists()).toBe(false)
    expect(binary.find('.formula-text').text()).toBe('a⁰ + b⁰')
  })
})

describe('contributions of an OR model', () => {
  const names = ['a', 'b', 'c', 'd']
  // features in rows, three samples
  const barcode = {
    feature_names: ['a', 'b', 'c', 'd'],
    sample_names: ['s1', 's2', 's3'],
    sample_classes: [0, 1, 1],
    matrix: [[0.1, 0.0, 0.5], [0.4, 0.2, 0.0], [0.3, 0.3, 0.3], [0.0, 0.6, 0.1]],
  }

  it('merges the rows of a clause into their maximum', () => {
    const terms = termsFromIndices({ 0: 1, 1: 1, 2: 1, 3: -1 }, [[0, 1], [2], [3]], names)
    const rows = termRows(barcode.feature_names, barcode.matrix, terms)
    expect(rows.map(r => r.name)).toEqual(['a ∨ b', 'c', 'd'])
    expect(rows[0].values).toEqual([0.4, 0.2, 0.5])
    expect(rows.map(r => r.coef)).toEqual([1, 1, -1])
    // rows outside the model are dropped, a clause keeps the features that are present
    const partial = termRows(['x', 'b', 'd'], [[9, 9, 9], [0.4, 0.2, 0.0], [0.0, 0.6, 0.1]], terms)
    expect(partial.map(r => r.name)).toEqual(['b', 'd'])
  })

  it('makes the contributions of a sample add up to the model score', () => {
    const model = { features: { 0: 1, 1: 1, 2: 1, 3: -1 }, clauses: [[0, 1], [2], [3]] }
    const shap = useShapValues().computeShapMatrix(barcode, model, names)
    expect(shap.featureNames).toEqual(['a ∨ b', 'c', 'd'])
    const totals = barcode.sample_names.map((_, j) => shap.shapMatrix.reduce((sum, row) => sum + row[j], 0))
    // max(a, b) + c - d
    const expected = [0.4 + 0.3 - 0.0, 0.2 + 0.3 - 0.6, 0.5 + 0.3 - 0.1]
    totals.forEach((v, j) => expect(v).toBeCloseTo(expected[j], 10))
  })

  it('leaves a classic model with one row per feature', () => {
    const shap = useShapValues().computeShapMatrix(barcode, { features: { 0: 1, 3: -1 } }, names)
    expect(shap.featureNames).toEqual(['a', 'd'])
    expect(shap.shapMatrix).toEqual([[0.1, 0.0, 0.5], [-0.0, -0.6, -0.1]])
    expect(shap.featureImportance.map(f => f.name)).toEqual(['d', 'a'])
  })
})

describe('contributions follow the data type of the model', () => {
  const names = ['A', 'B']
  const matrix = [[0, 0.002, 0.5], [0.00001, 0, 0.1]]

  it('reads a prevalence model as present or absent', () => {
    expect(modelValues(names, matrix, { dataType: 'prev', epsilon: 1e-5 })).toEqual([[0, 1, 1], [0, 0, 1]])
  })

  it('reads a log model as ln(value / epsilon), zero staying zero', () => {
    const [a] = modelValues(names, matrix, { dataType: 'log', epsilon: 1e-5 })
    expect(a[0]).toBe(0)
    expect(a[1]).toBeCloseTo(Math.log(0.002 / 1e-5), 10)
  })

  it('standardises a z-score model with the training statistics, and leaves a feature without them', () => {
    const out = modelValues(names, matrix, { dataType: 'zscore', zscoreStats: { A: [0.5, 0.25] } })
    expect(out[0]).toEqual([-2, (0.002 - 0.5) / 0.25, 0])
    expect(out[1]).toEqual(matrix[1])
  })

  it('leaves a raw model untouched and turns missing values into zero', () => {
    expect(modelValues(names, [[null, 0.3], [NaN, 1]], { dataType: 'raw' })).toEqual([[0, 0.3], [0, 1]])
    expect(modelValues(names, matrix)).toEqual(matrix)
  })

  it('makes the contributions of a prevalence model add up to its score', () => {
    const barcode = { feature_names: names, matrix, sample_names: ['s1', 's2', 's3'], sample_classes: [0, 0, 1] }
    const model = { features: { 0: 1, 1: -1 }, data_type: 'Prevalence' }
    const shap = useShapValues().computeShapMatrix(barcode, model, names, { dataType: model.data_type, epsilon: 1e-5 })
    const totals = barcode.sample_names.map((_, j) => shap.shapMatrix.reduce((sum, row) => sum + row[j], 0))
    expect(totals).toEqual([0, 1, 0])
  })
})

describe('chart help', () => {
  const text = '### What it shows\nA **map** of *values*.\nSecond line.\n\n- **Rows**: features\n- Columns: `samples`'

  it('reads headings, lists, paragraphs and inline marks', () => {
    expect(parseMarkdown(text)).toEqual([
      { type: 'heading', inline: [{ text: 'What it shows' }] },
      { type: 'paragraph', inline: [{ text: 'A ' }, { text: 'map', bold: true }, { text: ' of ' }, { text: 'values', italic: true }, { text: '.' }, { text: ' ' }, { text: 'Second line.' }] },
      { type: 'list', items: [[{ text: 'Rows', bold: true }, { text: ': features' }], [{ text: 'Columns: ' }, { text: 'samples', code: true }]] },
    ])
  })

  it('opens on a click on "?", lays the text out, and closes on Escape', async () => {
    const wrapper = mount(ChartHelp, { global: { plugins: [i18n] }, props: { text }, attachTo: document.body })
    const button = wrapper.find('button')
    const panel = wrapper.find('.chart-help-panel')
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(panel.isVisible()).toBe(false)
    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(panel.isVisible()).toBe(true)
    expect(panel.find('.chart-help-heading').text()).toBe('What it shows')
    expect(panel.findAll('li')).toHaveLength(2)
    expect(panel.find('strong').text()).toBe('map')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(panel.isVisible()).toBe(false)
    wrapper.unmount()
  })

  it('never turns the text into markup', () => {
    const wrapper = mount(ChartHelp, { global: { plugins: [i18n] }, props: { text: '<img src=x onerror=alert(1)> **b**' } })
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('.chart-help-panel').text()).toContain('<img src=x')
  })

  it('appears in a section only when the section has a help text', () => {
    const options = { global: { plugins: [i18n, createPinia()] }, slots: { title: 'Title' } }
    const without = mount(CollapsibleSection, { ...options, props: { sid: 'test.nohelp' } })
    const withHelp = mount(CollapsibleSection, { ...options, props: { sid: 'test.help', help: 'Explained' } })
    expect(without.find('.chart-help').exists()).toBe(false)
    expect(withHelp.find('.chart-help-panel').text()).toBe('Explained')
  })

  it('has a laid-out text in both languages for every section that asks for one', () => {
    const en = i18n.global.getLocaleMessage('en').results.chartHelp
    const fr = i18n.global.getLocaleMessage('fr').results.chartHelp
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort())
    for (const help of [en, fr]) {
      for (const key of Object.keys(help)) {
        const blocks = parseMarkdown(help[key])
        expect(blocks[0].type, key).toBe('heading')
        expect(blocks.some(b => b.type === 'list'), key).toBe(true)
      }
    }
    // every help text a result tab refers to exists
    const tabs = import.meta.glob('../components/results/tabs/*.vue', { query: '?raw', import: 'default', eager: true })
    const used = Object.values(tabs).flatMap(source => [...source.matchAll(/results\.chartHelp\.(\w+)/g)].map(m => m[1]))
    expect(used.length).toBeGreaterThan(30)
    for (const key of used) expect(en[key], key).toBeTruthy()
  })
})

describe('score of a sample from its contributions', () => {
  const names = ['A', 'B']
  const barcode = { feature_names: names, matrix: [[1, 0, 1], [1, 1, 0]], sample_names: ['s1', 's2', 's3'], sample_classes: [0, 0, 1] }
  const model = { features: { 0: 1, 1: -1 } }

  it('is the sum of the contributions for a ternary model', () => {
    const shap = useShapValues().computeShapMatrix(barcode, model, names, { language: 'Ternary', dataType: 'prev' })
    expect(shap.scores).toEqual([0, -1, 1])
    expect(shap.ratio).toBe(false)
  })

  it('is positive part over negative part plus epsilon for a ratio model', () => {
    const shap = useShapValues().computeShapMatrix(barcode, model, names, { language: 'ratio', dataType: 'prev', epsilon: 0.5 })
    expect(shap.scores).toEqual([1 / 1.5, 0, 2])
    expect(shap.ratio).toBe(true)
  })
})

describe('scores and safeguards of the contribution views', () => {
  const names = ['A', 'B']

  it('splits a ratio model by the sign of the coefficient, not of the contribution', () => {
    // z-scores: numerator feature at -0.5, denominator feature at +1 -> -0.5 / (1 + eps)
    const barcode = { feature_names: names, matrix: [[0.5], [3]], sample_names: ['s1'], sample_classes: [0] }
    const scoring = { language: 'ratio', dataType: 'zscore', epsilon: 1e-5, zscoreStats: { A: [1, 1], B: [1, 2] } }
    const shap = useShapValues().computeShapMatrix(barcode, { features: { 0: 1, 1: -1 } }, names, scoring)
    expect(shap.scores[0]).toBeCloseTo(-0.5 / (1 + 1e-5), 10)
  })

  it('refuses a z-score model whose statistics are missing', () => {
    const terms = termsFromIndices({ 0: 1, 1: -1 }, null, names)
    expect(contributionBlocker(names, terms, { dataType: 'zscore', zscoreStats: { A: [0, 1] } })).toEqual({ reason: 'zscore', missing: 1 })
    expect(contributionBlocker(names, terms, { dataType: 'zscore', zscoreStats: { A: [0, 1], B: [2, 3] } })).toBeNull()
    expect(contributionBlocker(names, terms, { dataType: 'prev' })).toBeNull()
  })

  it('refuses when some features of the model did not come back', () => {
    const terms = termsFromIndices({ 0: 1, 1: -1 }, [[0], [1]], names)
    expect(contributionBlocker(['A'], terms, { dataType: 'raw' })).toEqual({ reason: 'features', got: 1, expected: 2 })
  })
})
