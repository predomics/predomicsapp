/**
 * Reading the engine's per-feature `significance`, and the FBM cut used by the
 * ordination's feature filter.
 *
 * `significance` has two meanings depending on the selection method:
 *   - wilcoxon / studentt: the RAW p-value (smaller is stronger). The engine
 *     applies Benjamini-Hochberg to decide what to keep but returns the
 *     unadjusted value, and only for the features it kept.
 *   - bayesian_fisher: |log10 Bayes factor| (larger is stronger).
 * It is null for every feature the filter did not keep.
 */

/** Engine default of `data.feature_minimal_log_abs_bayes_factor`; the feature-stats request has no parameter for it. */
export const DEFAULT_MIN_ABS_LOG_BF = 2

export function isBayesFactor(method) {
  return String(method || '').toLowerCase() === 'bayesian_fisher'
}

/** A p-value of exactly 0 is a value, not a missing one. */
export function hasSignificance(f) {
  return f?.significance != null && Number.isFinite(f.significance)
}

/** Strongest first for the method; features without a value last. */
export function compareSignificance(method) {
  const dir = isBayesFactor(method) ? -1 : 1
  return (a, b) => {
    const ha = hasSignificance(a), hb = hasSignificance(b)
    if (!ha || !hb) return (ha ? 0 : 1) - (hb ? 0 : 1)
    return (a.significance - b.significance) * dir
  }
}

export function topSelectedFeatures(features, method, n) {
  return (features || [])
    .filter(f => f.selected)
    .sort(compareSignificance(method))
    .slice(0, n)
}

/**
 * Stars beside a feature. p-values: the usual 0.05 / 0.01 / 0.001 (on the raw
 * p). Bayes factors: Jeffreys' scale on |log10 BF| (1 strong, 1.5 very
 * strong, 2 decisive).
 */
export function significanceStars(value, method) {
  if (value == null || !Number.isFinite(value)) return ''
  if (isBayesFactor(method)) {
    return value >= 2 ? '***' : value >= 1.5 ? '**' : value >= 1 ? '*' : ''
  }
  return value < 0.001 ? '***' : value < 0.01 ? '**' : value < 0.05 ? '*' : ''
}

/** Table cell: p-values span many decades, |log10 BF| does not. */
export function formatSignificance(value, method) {
  if (value == null || !Number.isFinite(value)) return '—'
  return isBayesFactor(method) ? value.toFixed(2) : value.toExponential(2)
}

/**
 * Points of the volcano. Only features that carry a value are returned: the
 * others were never given one by the engine, and drawing them at y = 0 would
 * claim p = 1 for them.
 *
 * y is |log10 BF| or -log10(raw p). p = 0 has no finite -log10: it is placed
 * one unit above the highest finite point and flagged `capped` so the hover
 * can say "≥".
 */
export function volcanoPoints(features, method) {
  const all = features || []
  const bf = isBayesFactor(method)
  const valued = all.filter(hasSignificance)
  const raw = valued.map(f => (bf ? f.significance : (f.significance > 0 ? -Math.log10(f.significance) : Infinity)))
  const finite = raw.filter(Number.isFinite)
  const ceiling = Math.ceil(finite.length ? Math.max(...finite) : 0) + 1
  const points = valued.map((f, i) => {
    const capped = !Number.isFinite(raw[i])
    return {
      name: f.name,
      cls: f.class,
      selected: !!f.selected,
      x: (f.mean_1 ?? 0) - (f.mean_0 ?? 0),
      y: capped ? ceiling : raw[i],
      capped,
    }
  })
  return { points, notShown: all.length - valued.length, total: all.length }
}

/**
 * Horizontal line of the volcano, on the same scale as the points.
 *   - Bayes factor: the engine's cut, applied as is.
 *   - p-values: the engine cuts on the BH-adjusted p (and relaxes alpha when
 *     fewer than 10 features pass), neither of which is returned. What is
 *     known is that it keeps a prefix of the features ranked by raw p, so the
 *     largest raw p among the kept features is the cut actually applied.
 * Returns { y, kind } or null when nothing was kept.
 */
export function volcanoCutLine(features, method, minAbsLogBF = DEFAULT_MIN_ABS_LOG_BF) {
  if (isBayesFactor(method)) return { y: minAbsLogBF, kind: 'bayes' }
  const kept = (features || []).filter(f => f.selected && hasSignificance(f)).map(f => f.significance)
  if (kept.length === 0) return null
  const maxP = Math.max(...kept)
  if (!(maxP > 0)) return null
  return { y: -Math.log10(maxP), kind: 'largestKeptRawP', p: maxP }
}

/** Number of samples a job was fitted on, from its raw results; null when unknown. */
export function resultsSampleCount(results) {
  const n = results?.sample_names?.length || results?.sample_count
  return n > 0 ? n : null
}

/**
 * Lower bound of the 95% binomial interval of the best fit, over the SAMPLES.
 * Same formulas as the FBM of the result tabs (Wilson by default there and in
 * the backend); Clopper-Pearson is not offered here.
 */
export function fbmLowerBound(bestFit, nSamples, method = 'wilson') {
  const p = bestFit, n = nSamples, z = 1.96
  const se = Math.sqrt(p * (1 - p) / n)
  let lower
  switch (method) {
    case 'wald_continuity':
      lower = p - (0.5 / n + z * se)
      break
    case 'wilson':
      lower = (p + z * z / (2 * n) - z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / (1 + z * z / n)
      break
    case 'agresti_coull': {
      const nt = n + z * z
      const pt = (p * n + z * z / 2) / nt
      lower = pt - z * Math.sqrt(pt * (1 - pt) / nt)
      break
    }
    default:
      lower = p - z * se
  }
  return Math.max(0, lower)
}

/** Feature names used by the FBM of a population (best model first). */
export function fbmFeatureNames(population, nSamples, method = 'wilson') {
  const pop = population || []
  const bestFit = pop[0]?.metrics?.fit
  if (bestFit == null || !(nSamples > 0)) return []
  const threshold = fbmLowerBound(bestFit, nSamples, method)
  const names = new Set()
  for (const ind of pop) {
    if (!(ind.metrics?.fit >= threshold)) continue
    for (const name of Object.keys(ind.named_features || {})) names.add(name)
  }
  return [...names]
}
