/**
 * Data tab charts: what `significance` means per selection method, what the
 * volcano may draw, and the FBM cut of the ordination's feature filter.
 */
import { describe, it, expect } from 'vitest'
import {
  compareSignificance, topSelectedFeatures, significanceStars, formatSignificance,
  volcanoPoints, volcanoCutLine, resultsSampleCount, fbmLowerBound, fbmFeatureNames,
} from '../utils/featureStats'

const feat = (name, significance, extra = {}) => ({
  name, significance, selected: significance != null, class: 1, mean_0: 0, mean_1: 1, ...extra,
})

describe('significance ordering', () => {
  it('p-values: smallest first, and p = 0 is the strongest, not a missing value', () => {
    const fs = [feat('a', 0.03), feat('zero', 0), feat('b', 1e-6), feat('none', null, { selected: true })]
    expect(topSelectedFeatures(fs, 'wilcoxon', 10).map(f => f.name)).toEqual(['zero', 'b', 'a', 'none'])
  })

  it('bayesian_fisher: largest |log10 BF| first, so top-N keeps the strongest', () => {
    const fs = [feat('weak', 2.1), feat('strong', 9.4), feat('mid', 4)]
    expect(topSelectedFeatures(fs, 'bayesian_fisher', 2).map(f => f.name)).toEqual(['strong', 'mid'])
    expect(topSelectedFeatures(fs, 'wilcoxon', 2).map(f => f.name)).toEqual(['weak', 'mid'])
  })

  it('leaves unselected features out and tolerates a missing entry', () => {
    const fs = [feat('kept', 0.01), feat('dropped', null)]
    expect(topSelectedFeatures(fs, 'studentt', 5).map(f => f.name)).toEqual(['kept'])
    expect([undefined, feat('x', 0.2)].sort(compareSignificance('wilcoxon'))[0].name).toBe('x')
  })
})

describe('stars and table cell', () => {
  it('p-values use 0.05 / 0.01 / 0.001 and star p = 0', () => {
    expect([0.2, 0.04, 0.004, 0.0004, 0].map(p => significanceStars(p, 'wilcoxon')))
      .toEqual(['', '*', '**', '***', '***'])
  })

  it('a Bayes factor is never read as a p-value', () => {
    // 0.01 would be "**" as a p-value; as |log10 BF| it is no evidence at all.
    expect(significanceStars(0.01, 'bayesian_fisher')).toBe('')
    // 3 would be unstarred as a p-value; as |log10 BF| it is decisive.
    expect(significanceStars(3, 'bayesian_fisher')).toBe('***')
    expect(significanceStars(1.6, 'bayesian_fisher')).toBe('**')
  })

  it('no value gives no star and a dash', () => {
    expect(significanceStars(null, 'wilcoxon')).toBe('')
    expect(formatSignificance(undefined, 'wilcoxon')).toBe('—')
    expect(formatSignificance(0, 'wilcoxon')).toBe('0.00e+0')
    expect(formatSignificance(3.456, 'bayesian_fisher')).toBe('3.46')
  })
})

describe('volcano', () => {
  const fs = [
    feat('a', 0.001, { class: 0, mean_0: 3, mean_1: 1 }),
    feat('b', 0.04),
    feat('untested1', null, { class: 2 }),
    feat('untested2', null, { class: 2 }),
  ]

  it('does not draw features without a p-value, and counts them', () => {
    const v = volcanoPoints(fs, 'wilcoxon')
    expect(v.points.map(p => p.name)).toEqual(['a', 'b'])
    expect(v.notShown).toBe(2)
    expect(v.total).toBe(4)
    expect(v.points[0].x).toBe(-2)
    expect(v.points[0].y).toBeCloseTo(3)
  })

  it('p = 0 sits above every finite point and is flagged', () => {
    const v = volcanoPoints([feat('tiny', 1e-12), feat('zero', 0)], 'wilcoxon')
    const zero = v.points.find(p => p.name === 'zero')
    expect(zero.capped).toBe(true)
    expect(Number.isFinite(zero.y)).toBe(true)
    expect(zero.y).toBeGreaterThan(v.points.find(p => p.name === 'tiny').y)
    expect(v.points.find(p => p.name === 'tiny').capped).toBe(false)
  })

  it('bayesian_fisher plots the value itself', () => {
    const v = volcanoPoints([feat('x', 4.2)], 'bayesian_fisher')
    expect(v.points[0].y).toBe(4.2)
  })

  it('the p-value line is the largest raw p kept, so no kept point lies below it', () => {
    const cut = volcanoCutLine(fs, 'wilcoxon')
    expect(cut.kind).toBe('largestKeptRawP')
    expect(cut.p).toBe(0.04)
    const ys = volcanoPoints(fs, 'wilcoxon').points.filter(p => p.selected).map(p => p.y)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(cut.y)
  })

  it('the Bayes line is the threshold on the plotted scale; no line when nothing is kept', () => {
    expect(volcanoCutLine([feat('x', 4.2)], 'bayesian_fisher')).toEqual({ y: 2, kind: 'bayes' })
    expect(volcanoCutLine([feat('x', 4.2)], 'bayesian_fisher', 3).y).toBe(3)
    expect(volcanoCutLine([feat('u', null)], 'wilcoxon')).toBeNull()
    expect(volcanoCutLine([feat('z', 0)], 'wilcoxon')).toBeNull()
  })
})

describe('FBM of the ordination filter', () => {
  it('reads the sample count from the results, never from the population', () => {
    expect(resultsSampleCount({ sample_names: ['s1', 's2', 's3'], population: new Array(50) })).toBe(3)
    expect(resultsSampleCount({ sample_count: 80 })).toBe(80)
    expect(resultsSampleCount({ population: new Array(50) })).toBeNull()
  })

  it('audit scenario: 100 samples, best fit 0.9', () => {
    expect(fbmLowerBound(0.9, 100, 'wald')).toBeCloseTo(0.8412, 4)
    // Wilson, the default of the result tabs: (0.9 + 0.019208 − 1.96·0.031513) / 1.038416
    expect(fbmLowerBound(0.9, 100)).toBeCloseTo(0.8257, 3)
    // With the 5,000 models as n the cut was 0.892: far fewer models.
    expect(fbmLowerBound(0.9, 100)).toBeLessThan(fbmLowerBound(0.9, 5000))
  })

  it('collects the features of the models inside the interval only', () => {
    const pop = [
      { metrics: { fit: 0.9 }, named_features: { f1: 1 } },
      { metrics: { fit: 0.85 }, named_features: { f1: 1, f2: -1 } },
      { metrics: { fit: 0.7 }, named_features: { f3: 1 } },
      { metrics: {}, named_features: { f4: 1 } },
    ]
    expect(fbmFeatureNames(pop, 100)).toEqual(['f1', 'f2'])
    // Counting the models as samples keeps only the best model at this size.
    expect(fbmFeatureNames(pop, 5000)).toEqual(['f1'])
    expect(fbmFeatureNames(pop, null)).toEqual([])
    expect(fbmFeatureNames([], 100)).toEqual([])
  })

  it('bounds stay inside [0, 1]', () => {
    for (const m of ['wald', 'wald_continuity', 'wilson', 'agresti_coull']) {
      expect(fbmLowerBound(0.02, 5, m)).toBeGreaterThanOrEqual(0)
      expect(fbmLowerBound(1, 50, m)).toBeLessThanOrEqual(1)
    }
  })
})
