/**
 * Result charts: what a job reports (regression fit, scikit-learn features,
 * inverted classes), the pheromone timeline rows, and the sign colours.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import {
  coefficientOverlap, convergenceRange, isSklearnResult, metricsSource, performanceMetrics,
  pheromoneTimelineMatrix, predictedClass, regressionFit, trackingKey,
} from '../utils/modelTerms'
import { useChartTheme, withAlpha } from '../composables/useChartTheme'
import { useThemeStore } from '../stores/theme'

describe('regression jobs', () => {
  // what the worker writes for a Spearman job: an object, and an AUC left at 0
  const spearman = { regression: { fit_function: 'spearman', best_fit: 0.61 }, best_individual: { auc: 0, fit: 0.61 } }
  const classification = { best_individual: { auc: 0.9, fit: 0.88 } }

  it('a job is a regression when the worker stored its regression block', () => {
    expect(regressionFit(spearman)).toBe('spearman')
    expect(regressionFit(classification)).toBeNull()
    expect(regressionFit(null)).toBeNull()
    // older flag written as a boolean: still a regression, fit function unknown
    expect(regressionFit({ regression: true })).toBe('fit')
  })

  it('a model taken to the basket keeps the fit function of its job', () => {
    expect(regressionFit({ metrics: { fit: -1.2, fit_function: 'rmse' } })).toBe('rmse')
    expect(regressionFit({ metrics: { auc: 0.8, fit: 0.8 } })).toBeNull()
  })

  it('only the fit is drawn for a regression job', () => {
    expect(performanceMetrics(spearman)).toEqual(['fit'])
    expect(trackingKey(spearman)).toBe('best_fit')
    expect(performanceMetrics(classification)).toEqual(['auc', 'accuracy', 'sensitivity', 'specificity'])
    expect(trackingKey(classification)).toBe('best_auc')
  })

  it('the convergence range is not clamped to [0, 1] for a regression fit', () => {
    // -RMSE: every value is negative
    const [lo, hi] = convergenceRange([-3.2, -2.1, -1.4], false)
    expect(lo).toBeLessThan(-3.2)
    expect(hi).toBeGreaterThan(-1.4)
    expect(hi).toBeLessThan(0)
    // a correlation that starts below zero
    expect(convergenceRange([-0.2, 0.1, 0.4], false)[0]).toBeLessThan(-0.2)
    // a flat curve still gets a visible range
    const flat = convergenceRange([0.5, 0.5], false)
    expect(flat[1]).toBeGreaterThan(flat[0])
  })

  it('the AUC range stays inside [0, 1] and ignores missing generations', () => {
    expect(convergenceRange([0.97, 0.99, null], true)).toEqual([0.97 - 0.05, 1])
    expect(convergenceRange([0.02, 0.5], true)[0]).toBe(0)
    expect(convergenceRange([null, undefined], true)).toBeNull()
  })
})

describe('inverse classes', () => {
  it('without the option, a score at or above the threshold predicts class 1', () => {
    expect(predictedClass(0.7, 0.5)).toBe(1)
    expect(predictedClass(0.5, 0.5)).toBe(1)
    expect(predictedClass(0.2, 0.5)).toBe(0)
  })

  it('with the option, the prediction is given in the labels of the data file', () => {
    // The model was trained on swapped labels: its class 1 is the file's class 0.
    // A sample of file class 0 that the model scores high is correctly classified.
    const fileClass = 0
    expect(predictedClass(0.7, 0.5, true)).toBe(fileClass)
    expect(predictedClass(0.2, 0.5, true)).toBe(1)
    expect(predictedClass(0.5, 0.5, true)).toBe(0)
  })
})

describe('scikit-learn jobs in a comparison', () => {
  const engineJob = {
    engine: 'gpredomics',
    feature_names: ['a', 'b', 'c', 'd'],
    best_individual: { features: { 0: 1, 2: -1 } },
  }
  const forest = {
    engine: 'scikit-learn',
    feature_names: ['a', 'b', 'c', 'd'],
    best_individual: { features: { 0: 1, 1: 1 } },
  }

  it('recognises scikit-learn results, including those saved without an engine name', () => {
    expect(isSklearnResult(forest)).toBe(true)
    expect(isSklearnResult({ algo_label: 'Random Forest' })).toBe(true)
    expect(isSklearnResult(engineJob)).toBe(false)
    expect(isSklearnResult({ best_individual: {} })).toBe(false)
  })

  it('says whether the metrics are training figures or cross-validation means', () => {
    expect(metricsSource(engineJob)).toBe('train')
    expect(metricsSource(forest)).toBe('train')
    expect(metricsSource({ ...forest, cv_fold_metrics: [{ auc: 0.8 }, { auc: 0.7 }] })).toBe('cv')
    // an engine job is never read as a scikit-learn cross-validation
    expect(metricsSource({ ...engineJob, cv_fold_metrics: [{ auc: 0.8 }] })).toBe('train')
  })

  it('gives no sign to the features of a scikit-learn job', () => {
    const { features, z, unsigned } = coefficientOverlap([engineJob, forest])
    expect(features).toEqual(['a', 'b', 'c'])
    // columns: engine job, forest
    expect(z).toEqual([[1, 0], [0, 0], [-1, 0]])
    // the forest uses a and b: marked, not coloured as +1
    expect(unsigned).toEqual([{ job: 1, feature: 0 }, { job: 1, feature: 1 }])
  })

  it('keeps the coefficients of engine jobs and nothing to mark', () => {
    const other = { feature_names: ['x', 'a'], best_individual: { features: { 1: '-1', 0: 2 } } }
    const { features, z, unsigned } = coefficientOverlap([engineJob, other])
    expect(features).toEqual(['a', 'c', 'x'])
    expect(z).toEqual([[1, -1], [-1, 0], [0, 2]])
    expect(unsigned).toEqual([])
  })
})

describe('pheromone timeline', () => {
  const f = (feature, tau_pos, tau_neg = 0) => ({ feature, tau_pos, tau_neg })
  const timeline = [
    { iteration: 0, top_features: [f('early1', 1.0), f('early2', 0.9), f('steady', 0.5, 0.2)] },
    { iteration: 5, top_features: [f('steady', 0.6, 0.3), f('late', 0.4), f('early1', 0.3)] },
    { iteration: 10, top_features: [f('late', 2.0, 0.5), f('steady', 1.0, 0.2)] },
  ]

  it('rows are the strongest features of the last snapshot, strongest first', () => {
    const { features, iterations } = pheromoneTimelineMatrix(timeline, 2)
    expect(iterations).toEqual([0, 5, 10])
    // "late" enters at iteration 5 and dominates at the end: it must have a row
    expect(features).toEqual(['late', 'steady'])
  })

  it('a feature a snapshot does not list is empty there, not zero', () => {
    const { features, z } = pheromoneTimelineMatrix(timeline, 2)
    expect(z[features.indexOf('late')]).toEqual([null, 0.4, 2.5])
    expect(z[features.indexOf('steady')][0]).toBeCloseTo(0.7)
  })

  it('spare rows go to the features with the highest pheromone at any time', () => {
    const { features, z } = pheromoneTimelineMatrix(timeline, 4)
    expect(features).toEqual(['late', 'steady', 'early1', 'early2'])
    expect(z[3]).toEqual([0.9, null, null])
  })

  it('an empty timeline gives an empty chart', () => {
    expect(pheromoneTimelineMatrix([], 30)).toEqual({ features: [], iterations: [], z: [] })
    expect(pheromoneTimelineMatrix(undefined).features).toEqual([])
  })
})

describe('sign colours', () => {
  beforeEach(() => { setActivePinia(createPinia()) })

  it.each(['light', 'dark'])('positive is the same colour in heatmaps and in bars (%s theme)', (mode) => {
    useThemeStore().setMode(mode)
    const { chartColors, signMarker } = useChartTheme()
    const c = chartColors()
    expect(c.positive).not.toBe(c.negative)
    // top of a signed scale = positive bars, bottom = negative bars
    expect(c.diverging[c.diverging.length - 1][1]).toBe(signMarker(1).color)
    expect(c.diverging[0][1]).toBe(signMarker(-1).color)
    expect(c.divergingSoft[c.divergingSoft.length - 1][1]).toBe(withAlpha(c.positive, 0.55))
    expect(c.divergingSoft[0][1]).toBe(withAlpha(c.negative, 0.55))
    // zero sits on the neutral middle stop
    expect(c.diverging[1][0]).toBe(0.5)
    expect(c.divergingSoft[1]).toEqual([0.5, c.paper])
  })
})
