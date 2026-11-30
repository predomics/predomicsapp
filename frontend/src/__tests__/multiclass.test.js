/**
 * Multiclass runs in the frontend: parameter form and results section.
 */
import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { api } from '../api'
import i18n from '../i18n/index.js'
import en from '../i18n/locales/en.json'
import fr from '../i18n/locales/fr.json'
import { CATEGORIES, PARAM_DEFS, PARAM_INDEX } from '../data/parameterDefs'
import { buildDefaults } from '../stores/config'

const CLASSES = ['adenoma', 'cancer', 'control']

function metrics(confusion, extra = {}) {
  const n = confusion.flat().reduce((a, b) => a + b, 0)
  const right = confusion.reduce((a, row, i) => a + row[i], 0)
  return {
    accuracy: right / n, balanced_accuracy: 0.9, macro_precision: 0.91, macro_recall: 0.9, macro_f1: 0.905,
    recall: confusion.map((row, i) => row[i] / row.reduce((a, b) => a + b, 0)),
    precision: confusion.map((_, p) => confusion[p][p] / confusion.reduce((a, row) => a + row[p], 0)),
    confusion, mean_submodel_auc: 0.97, n, ...extra,
  }
}

function results({ test = true, source = 'test' } = {}) {
  const sub = (index, positive, negative, features) => ({
    index, positive, negative, positive_label: CLASSES[positive], negative_label: negative === null ? null : CLASSES[negative],
    margin_sd: 1.5, metrics: { language: 'ternary', data_type: 'raw', threshold: 0.5, k: Object.keys(features).length },
    features: Object.fromEntries(Object.keys(features).map((name, i) => [String(i), features[name]])),
    named_features: features, train_auc: 0.99, train_accuracy: 0.95, test_auc: 0.9, test_accuracy: 0.85,
  })
  return {
    task: 'multiclass',
    feature_names: ['f0', 'f1', 'f2', 'f3'],
    multiclass: {
      classes: CLASSES, strategy: 'ovo', aggregation: 'vote_tie_break', k: 4,
      train: metrics([[20, 0, 0], [0, 20, 0], [0, 0, 20]]),
      test: test ? metrics([[8, 0, 0], [0, 7, 1], [2, 0, 6]]) : null,
      test_source: test ? source : null,
      submodels: [sub(0, 1, 0, { f0: 1, f1: -1 }), sub(1, 2, 0, { f2: 1 }), sub(2, 2, 1, { f3: 1, f0: -1 })],
      predictions: {
        train: [{ name: 'tr1', real: 0, real_label: 'adenoma', predicted: 0, predicted_label: 'adenoma', correct: true }],
        ...(test ? {
          test: [
            { name: 'te1', real: 2, real_label: 'control', predicted: 0, predicted_label: 'adenoma', correct: false },
            { name: 'te2', real: 1, real_label: 'cancer', predicted: 1, predicted_label: 'cancer', correct: true },
            { name: 'te3', real: null, real_label: null, predicted: 1, predicted_label: 'cancer', correct: null },
          ],
        } : {}),
      },
    },
  }
}

async function mountResults(res) {
  const { default: MulticlassResults } = await import('../components/results/MulticlassResults.vue')
  return mount(MulticlassResults, { global: { plugins: [i18n] }, props: { results: res } })
}

describe('multiclass parameters', () => {
  it('a new form is a two-class run, with one-vs-one ready', () => {
    const form = buildDefaults()
    expect(form.general.task).toBe('binary')
    expect(form.multiclass).toEqual({ strategy: 'ovo', aggregation: 'vote_tie_break', sharing: 'unconstrained' })
  })

  it('the multiclass section opens only for a multiclass run', () => {
    const cat = CATEGORIES.find(c => c.id === 'multiclass')
    expect(cat.enabledWhen).toEqual({ key: 'general.task', value: 'multiclass' })
    expect(PARAM_DEFS.filter(p => p.category === 'multiclass').map(p => p.key)).toEqual(['strategy', 'aggregation', 'sharing'])
  })

  it('the choices a first run needs are not hidden under Advanced', () => {
    for (const id of ['general.task', 'multiclass.strategy', 'multiclass.aggregation']) {
      expect(PARAM_INDEX[id].level, id).toBe('basic')
    }
  })

  it('every label, description and option is translated in both languages', () => {
    for (const locale of [en, fr]) {
      expect(locale.paramCategories.multiclass).toBeTruthy()
      for (const def of [PARAM_INDEX['general.task'], ...PARAM_DEFS.filter(p => p.category === 'multiclass')]) {
        const entry = locale.params[def.category][def.key]
        expect(entry.label && entry.desc, def.key).toBeTruthy()
        for (const opt of def.options) expect(entry.opt[opt.value], `${def.key}.${opt.value}`).toBeTruthy()
      }
      for (const key of ['ovo', 'ova']) expect(locale.results.mcStrategy[key]).toBeTruthy()
      for (const key of ['vote', 'vote_tie_break', 'maximization']) expect(locale.results.mcAggregation[key]).toBeTruthy()
    }
    const mcKeys = locale => Object.keys(locale.results).filter(k => k.startsWith('mc')).sort()
    expect(mcKeys(fr)).toEqual(mcKeys(en))
  })
})

describe('MulticlassResults', () => {
  it('headlines the test samples and says so', async () => {
    const wrapper = await mountResults(results())
    const facts = wrapper.findAll('.mc-fact strong').map(f => f.text())
    expect(facts[0]).toBe('87.5%')                 // 21 of 24 test samples, not the 100% of training
    expect(facts[3]).toBe('4')
    expect(wrapper.find('.mc-note').text()).toContain('24 test samples')
    expect(wrapper.find('.mc-note').classes()).not.toContain('warn')
  })

  it('names a holdout as such', async () => {
    const wrapper = await mountResults(results({ source: 'holdout' }))
    expect(wrapper.find('.mc-note').text()).toContain('held out')
    expect(wrapper.find('.mc-toggle').text()).toContain('Holdout')
  })

  it('warns when only the training samples can be scored', async () => {
    const wrapper = await mountResults(results({ test: false }))
    expect(wrapper.find('.mc-fact strong').text()).toBe('100.0%')
    expect(wrapper.find('.mc-note').classes()).toContain('warn')
    expect(wrapper.find('.mc-note').text()).toContain('optimistic')
    expect(wrapper.find('.mc-toggle').exists()).toBe(false)
  })

  it('draws the confusion matrix of the chosen sample set', async () => {
    const wrapper = await mountResults(results())
    const cells = () => wrapper.findAll('.mc-confusion .mc-cell').map(c => c.text())
    expect(cells()).toEqual(['8', '0', '0', '0', '7', '1', '2', '0', '6'])
    expect(wrapper.findAll('.mc-confusion .mc-cell.diagonal')).toHaveLength(3)
    expect(wrapper.findAll('.mc-confusion tbody .mc-side').map(c => c.text())).toEqual(['100.0%', '87.5%', '75.0%'])
    await wrapper.findAll('.mc-toggle button')[1].trigger('click')
    expect(cells()).toEqual(['20', '0', '0', '0', '20', '0', '0', '0', '20'])
  })

  it('lists each two-class model with its classes and formula, and opens its rule', async () => {
    const wrapper = await mountResults(results())
    const problems = wrapper.findAll('.mc-problem').map(p => p.text().replace(/\s+/g, ' '))
    expect(problems).toEqual(['cancer from adenoma', 'control from adenoma', 'control from cancer'])
    expect(wrapper.findAll('.mc-formula')[0].text()).toBe('f0 - f1')
    expect(wrapper.find('.mc-detail-row').exists()).toBe(false)
    await wrapper.findAll('tbody button')[0].trigger('click')
    const rule = wrapper.find('.mc-detail-row')
    expect(rule.exists()).toBe(true)
    expect(rule.text()).toContain('cancer')
    expect(rule.text()).toContain('adenoma')
  })

  it('names the other classes for a one-vs-all model', async () => {
    const res = results()
    res.multiclass.strategy = 'ova'
    res.multiclass.submodels.forEach(s => { s.negative = null; s.negative_label = null })
    const wrapper = await mountResults(res)
    expect(wrapper.find('.mc-problem').text().replace(/\s+/g, ' ')).toBe('cancer from the other classes')
    expect(wrapper.find('.mc-intro').text()).toContain('one-vs-all')
  })

  it('lists the misclassified samples, leaving unlabelled ones out', async () => {
    const wrapper = await mountResults(results())
    const section = wrapper.findAll('.mc-section').at(-1)
    expect(section.find('h3').text()).toBe('Misclassified samples (1 of 2)')
    expect(section.findAll('tbody tr')).toHaveLength(1)
    expect(section.find('tbody tr').text()).toContain('te1')
  })

  it('renders nothing for a job without a multiclass block', async () => {
    const wrapper = await mountResults({ feature_names: [] })
    expect(wrapper.find('.mc').exists()).toBe(false)
  })
})

describe('classifying new samples with a multiclass model', () => {
  it('the Multiclass tab offers it only when it knows the job', async () => {
    const { default: MulticlassResults } = await import('../components/results/MulticlassResults.vue')
    const without = mount(MulticlassResults, { global: { plugins: [i18n] }, props: { results: results() } })
    expect(without.text()).not.toContain('Validate on New Data')
    const withJob = mount(MulticlassResults, {
      global: { plugins: [i18n] }, props: { results: results(), projectId: 'p1', jobId: 'j1' },
    })
    expect(withJob.text()).toContain(en.results.validateOnNewData)
  })

  it('the dialog shows class names, the K×K confusion matrix and wrong predictions', async () => {
    const spy = vi.spyOn(api.analysis, 'validateJob').mockResolvedValue({
      data: {
        task: 'multiclass', classes: CLASSES, sample_names: ['s0', 's1', 's2'], n_samples: 3,
        predicted_classes: [0, 1, 2], predicted_labels: ['adenoma', 'cancer', 'control'],
        real_labels: ['adenoma', 'cancer', 'cancer'], matched_features: ['f0', 'f1'], missing_features: [],
        evaluation: {
          accuracy: 2 / 3, balanced_accuracy: 0.5, macro_f1: 0.5556, n_evaluated: 3, n_labels_unknown: 0,
          confusion: [[1, 0, 0], [0, 1, 1], [0, 0, 0]],
        },
      },
    })
    const { default: ValidateModal } = await import('../components/ValidateModal.vue')
    const wrapper = mount(ValidateModal, {
      global: { plugins: [i18n] }, props: { projectId: 'p1', jobId: 'j1', multiclass: true },
    })
    expect(wrapper.text()).toContain('class names as in the training labels')
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'X.tsv')] })
    await input.trigger('change')
    await wrapper.find('button.btn-primary').trigger('click')
    await flushPromises()
    expect(spy).toHaveBeenCalledOnce()

    expect(wrapper.findAll('.metric-value').map(m => m.text())).toEqual(['0.6667', '0.5000', '0.5556', '3'])
    const matrix = wrapper.findAll('.confusion-table tbody tr').map(r => r.findAll('td').map(c => c.text()))
    expect(matrix).toEqual([['adenoma', '1', '0', '0'], ['cancer', '0', '1', '1'], ['control', '0', '0', '0']])
    const rows = wrapper.findAll('.predictions-table tbody tr')
    expect(rows.map(r => r.findAll('td')[1].text())).toEqual(['adenoma', 'cancer', 'control'])
    expect(rows[2].find('.mc-wrong').exists()).toBe(true)
    expect(rows[0].find('.mc-wrong').exists()).toBe(false)
    // nothing of the two-class layout (score column, 2×2 matrix) is drawn
    expect(wrapper.text()).not.toContain(en.modals.colScore)
    spy.mockRestore()
  })
})

describe('cross-validation and shared variables in the results', () => {
  function withCv() {
    const res = results()
    const fold = (acc, features) => ({
      train: { n: 45, accuracy: 0.9 }, valid: { n: 15, accuracy: acc, balanced_accuracy: acc, macro_f1: acc },
      k: features.length, features,
    })
    res.multiclass.cv = {
      folds: [fold(0.6, ['f0', 'f1']), fold(0.8, ['f0', 'f9']), fold(0.7, ['f0', 'f1', 'f8'])],
      accuracy: { mean: 0.7, sd: 0.0816 }, balanced_accuracy: { mean: 0.7, sd: 0.0816 },
      macro_f1: { mean: 0.7, sd: 0.0816 }, train_accuracy: { mean: 0.9, sd: 0 },
    }
    res.multiclass.features = ['f0', 'f2']
    return res
  }

  it('shows mean ± sd, one row per fold and the variables found again', async () => {
    const wrapper = await mountResults(withCv())
    const section = wrapper.findAll('.mc-section').find(s => s.find('h3').text().startsWith('Cross-validation'))
    expect(section.find('h3').text()).toBe('Cross-validation (3 folds)')
    expect(section.find('.mc-fact strong').text().replace(/\s+/g, ' ')).toBe('70.0% ± 8.2%')
    expect(section.findAll('tbody tr')).toHaveLength(3)
    const chips = section.findAll('.mc-recurring li').map(c => c.text().replace(/\s+/g, ' '))
    expect(chips).toEqual(['3/3 f0', '2/3 f1'])          // f8 and f9 appear in one fold only
    expect(section.findAll('.mc-in-model').map(c => c.text())).toEqual(['f0'])
  })

  it('has no cross-validation section for a job without it', async () => {
    const wrapper = await mountResults(results())
    expect(wrapper.text()).not.toContain('Cross-validation')
    expect(wrapper.text()).not.toContain('Shared variables')
  })

  it('lists the shared variables of a constrained model', async () => {
    const res = results()
    res.multiclass.sharing = 'semi_constrained'
    res.multiclass.core_features = ['f0', 'f3']
    const wrapper = await mountResults(res)
    expect(wrapper.find('.mc-intro').text()).toContain('A core of 2 variables is used by every model.')
    const section = wrapper.findAll('.mc-section').find(s => s.find('h3').text().startsWith('Shared variables'))
    expect(section.find('h3').text()).toBe('Shared variables (2)')
    expect(section.findAll('li').map(l => l.text())).toEqual(['f0', 'f3'])
  })
})

describe('Simple mode', () => {
  it('leaves the choice between two classes and more to the server', async () => {
    const { buildSimplePayload } = await import('../utils/simpleRun')
    for (const preset of ['quick', 'standard', 'thorough']) {
      expect(buildSimplePayload(preset).general.task).toBe('auto')
    }
  })
})

describe('the family of models behind a two-class problem', () => {
  it('is listed in the details of the model, best first', async () => {
    const res = results()
    const alt = (rank, features, auc) => ({
      rank, metrics: { language: 'ternary', data_type: 'raw', k: Object.keys(features).length, auc }, named_features: features,
    })
    res.multiclass.submodels[0].alternatives = [alt(0, { f0: 1, f1: -1 }, 0.99), alt(1, { f0: 1, f2: -1 }, 0.97)]
    res.multiclass.submodels[0].population_size = 40
    const wrapper = await mountResults(res)
    await wrapper.findAll('tbody button')[0].trigger('click')
    const detail = wrapper.find('.mc-detail-row')
    expect(detail.find('.mc-alt-title').text()).toBe('Models found for this two-class problem (2 of 40)')
    expect(detail.findAll('.mc-alt tbody tr').map(r => r.find('.mc-formula').text())).toEqual(['f0 - f1', 'f0 - f2'])
    // a sub-model without stored alternatives shows its rule only
    await wrapper.findAll('tbody button')[0].trigger('click')
    await wrapper.findAll('.mc-section tbody > tr > td > button')[1].trigger('click')
    expect(wrapper.find('.mc-detail-row .mc-alt').exists()).toBe(false)
  })
})
