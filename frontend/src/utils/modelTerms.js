/**
 * Terms of a BTR model, for display.
 *
 * A classic model has one term per feature (`named_features`: name -> coefficient).
 * A model of an OR (clause) language (binary-or, ternary-or, ratio-or) has one
 * term per clause (`named_clauses`: [{ coef, features: [names] }]); the clause is
 * true when any of its features is, and is written "A ∨ B".
 *
 * Each term is { key, names: [string], coef: number }.
 */

export const OR_SIGN = '∨' // ∨

function isOrLanguage(language) {
  const l = String(language || '').toLowerCase()
  return l.endsWith('-or') || l.endsWith('_or')
}

/** Negative terms first, then alphabetical: the order the population view always used. */
function classicOrder(a, b) {
  if (a.coef !== b.coef) return a.coef - b.coef
  return a.names[0].localeCompare(b.names[0])
}

/**
 * Terms of a model from the results JSON (population entry, basket item or
 * best_individual with `named_features`).
 */
export function modelTerms(model) {
  if (!model) return []
  const clauses = Array.isArray(model.named_clauses) ? model.named_clauses : null
  if (clauses && clauses.length) {
    // keep the engine's canonical clause order
    return clauses
      .filter(c => c && Array.isArray(c.features) && c.features.length)
      .map(c => ({ key: c.features.join('|'), names: c.features.map(String), coef: Number(c.coef) || 0 }))
  }
  const named = model.named_features || {}
  return Object.entries(named)
    .map(([name, coef]) => ({ key: name, names: [name], coef: Number(coef) || 0 }))
    .sort(classicOrder)
}

/**
 * Terms from index-based data (`best_individual.features`: index -> coefficient,
 * optional `clauses`: [[index]]) and the job's feature names.
 */
export function termsFromIndices(features, clauses, featureNames) {
  const feats = features || {}
  const names = featureNames || []
  const nameOf = idx => names[Number(idx)] ?? `feature_${idx}`
  if (Array.isArray(clauses) && clauses.length) {
    return clauses
      .filter(c => Array.isArray(c) && c.length)
      .map(c => ({
        key: c.join('|'),
        names: c.map(nameOf),
        coef: Number(feats[c[0]] ?? feats[String(c[0])]) || 0,
      }))
  }
  return Object.entries(feats)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([idx, coef]) => ({ key: String(idx), names: [nameOf(idx)], coef: Number(coef) || 0 }))
}

/**
 * Rows of a features x samples matrix regrouped by term of the model.
 *
 * A clause takes, in each sample, the largest value among its features, so its
 * rows are merged into one row holding that maximum; a single feature keeps its
 * row. Terms come out in the order of their first row in the matrix; rows that
 * belong to no term are dropped, and so are terms with no row.
 *
 * @param {string[]} rowNames - feature name of each row of `matrix`
 * @param {number[][]} matrix - values, features in rows
 * @param {Array} terms - from `termsFromIndices` or `modelTerms`
 * @returns {Array} [{ name, names, coef, values }], `name` being "A ∨ B" for a clause
 */
export function termRows(rowNames, matrix, terms) {
  const termOf = new Map()
  for (const term of terms || []) for (const n of term.names) termOf.set(n, term)
  const out = []
  const done = new Map()
  ;(rowNames || []).forEach((rowName, i) => {
    const term = termOf.get(rowName)
    if (!term) return
    const row = matrix?.[i] || []
    const entry = done.get(term)
    if (!entry) {
      const created = { name: rowName, names: [rowName], coef: term.coef, values: [...row] }
      done.set(term, created)
      out.push(created)
      return
    }
    entry.names.push(rowName)
    entry.name = entry.names.join(` ${OR_SIGN} `)
    row.forEach((v, j) => { if (!(entry.values[j] >= v)) entry.values[j] = v })
  })
  return out
}

/** 'raw', 'prevalence', 'log' or 'zscore' for a data type name or alias. */
export function dataTypeFamily(dataType) {
  const key = String(dataType || 'raw').trim().toLowerCase()
  if (key === 'prev' || key === 'prevalence') return 'prevalence'
  if (key === 'log') return 'log'
  if (key === 'zscore' || key === 'z-score') return 'zscore'
  return 'raw'
}

/**
 * Values of a features x samples matrix as the model reads them.
 *
 * The engine scores a model on transformed values, by data type:
 *   raw         the value itself
 *   prevalence  1 when the value is above epsilon, else 0
 *   log         ln(value / epsilon), 0 for an absent (zero) value
 *   zscore      (value - mean) / std, with the training-set statistics of the feature
 * A contribution computed on untransformed values is the model's only for `raw`.
 * A z-score row whose statistics are not available is left untransformed.
 *
 * @param {string[]} rowNames - feature name of each row of `matrix`
 * @param {number[][]} matrix - untransformed values, features in rows
 * @param {Object} [scoring] - { dataType, epsilon, zscoreStats: { name: [mean, std] } }
 */
export function modelValues(rowNames, matrix, { dataType, epsilon, zscoreStats } = {}) {
  const family = dataTypeFamily(dataType)
  const eps = Number(epsilon) > 0 ? Number(epsilon) : 1e-5
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0)
  return (matrix || []).map((row, i) => {
    const values = (row || []).map(num)
    if (family === 'prevalence') return values.map(v => (v > eps ? 1 : 0))
    if (family === 'log') return values.map(v => (v !== 0 ? Math.log(v / eps) : 0))
    if (family === 'zscore') {
      const stats = zscoreStats?.[rowNames?.[i]]
      const mean = Number(stats?.[0]), std = Number(stats?.[1])
      if (!Number.isFinite(mean) || !Number.isFinite(std) || std === 0) return values
      return values.map(v => (v - mean) / std)
    }
    return values
  })
}

/**
 * Why the contributions of a model cannot be computed from a features x samples
 * matrix, or null when they can:
 *   { reason: 'features', got, expected }  some features of the model are not in the matrix
 *   { reason: 'zscore', missing }          a z-score model without the training statistics
 * Drawing anyway would show scores that are not the model's.
 */
export function contributionBlocker(rowNames, terms, { dataType, zscoreStats } = {}) {
  const expected = new Set((terms || []).flatMap(t => t.names))
  const got = (rowNames || []).filter(n => expected.has(n))
  if (got.length < expected.size) return { reason: 'features', got: got.length, expected: expected.size }
  if (dataTypeFamily(dataType) === 'zscore') {
    const ok = n => Number.isFinite(Number(zscoreStats?.[n]?.[0])) && Number(zscoreStats?.[n]?.[1]) > 0
    const missing = got.filter(n => !ok(n)).length
    if (missing) return { reason: 'zscore', missing }
  }
  return null
}

/** "A ∨ B" for a clause, "A" for a single feature. */
export function termLabel(term, labelOf = n => n) {
  return term.names.map(labelOf).join(` ${OR_SIGN} `)
}

/** "+1", "-1", "+2"... */
export function coefLabel(coef) {
  const c = Number(coef) || 0
  return c > 0 ? `+${c}` : String(c)
}

/** 'binary', 'ternary', 'pow2' or 'ratio' for a language name or alias, OR variants included. */
export function languageFamily(language) {
  const key = String(language || '').trim().toLowerCase().replace(/[-_]or$/, '')
  return {
    bin: 'binary', binary: 'binary', '0': 'binary',
    ter: 'ternary', ternary: 'ternary', '1': 'ternary',
    pow2: 'pow2', '2': 'pow2',
    ratio: 'ratio', '3': 'ratio',
  }[key] || 'ternary'
}

/**
 * Readable formula from a list of terms, e.g. "((A ∨ B) + C) - (D)" or
 * "(A + B) / (C + ε)". A prevalence model marks its features with ⁰, a log
 * model wraps them in ln(), Pow2 coefficients are written "2*A".
 */
export function formatFormulaFromTerms(terms, { language, dataType, labelOf } = {}) {
  if (!terms || !terms.length) return ''
  const dt = String(dataType || 'raw').toLowerCase()
  const label = labelOf || (n => n)
  const family = languageFamily(language)
  const mark = n => (dt === 'prev' || dt === 'prevalence') ? `${label(n)}⁰` : dt === 'log' ? `ln(${label(n)})` : label(n)
  const text = t => {
    const names = t.names.map(mark)
    const body = names.length > 1 ? `(${names.join(` ${OR_SIGN} `)})` : names[0]
    return family === 'pow2' && Math.abs(t.coef) !== 1 ? `${Math.abs(t.coef)}*${body}` : body
  }
  // a side with several terms is parenthesised; a lone term is not
  const side = parts => (parts.length === 1 ? parts[0] : `(${parts.join(' + ')})`)
  const pos = terms.filter(t => t.coef > 0).map(text)
  const neg = terms.filter(t => t.coef < 0).map(text)
  const posStr = pos.length ? side(pos) : '0'
  if (family === 'ratio') return `${posStr} / ${side([...neg, 'ε'])}`
  if (neg.length) return `${posStr} - ${side(neg)}`
  return pos.length ? pos.join(' + ') : '0'
}

/**
 * Readable formula of a model from the results JSON (see `modelTerms`).
 * `language` and `dataType` default to the model's metrics.
 */
export function formatModelFormula(model, { language, dataType, labelOf } = {}) {
  const terms = modelTerms(model)
  if (!terms.length) return ''
  return formatFormulaFromTerms(terms, {
    language: language ?? model.metrics?.language ?? model.language ?? '',
    dataType: dataType ?? model.metrics?.data_type ?? model.data_type ?? 'raw',
    labelOf,
  })
}

// ---------------------------------------------------------------------------
// Reading a job's results: which measure it reports, where it comes from
// ---------------------------------------------------------------------------

export const CLASSIFICATION_METRICS = ['auc', 'accuracy', 'sensitivity', 'specificity']

/**
 * Fit function of a regression job ('spearman', 'pearson', 'rmse',
 * 'mutual_information'), or null for a classification job. The worker stores
 * `regression: { fit_function, best_fit }`; a model taken out of its job (basket)
 * carries `metrics.fit_function` instead.
 */
export function regressionFit(results) {
  const r = results?.regression
  if (r) return typeof r === 'object' && r.fit_function ? String(r.fit_function) : 'fit'
  const stamped = results?.metrics?.fit_function
  return stamped ? String(stamped) : null
}

/**
 * Metric fields worth drawing for a job. The engine fills only `fit` for a
 * regression job: `auc`, accuracy, sensitivity and specificity stay at 0 there.
 */
export function performanceMetrics(results) {
  return regressionFit(results) ? ['fit'] : CLASSIFICATION_METRICS
}

/** Field of a generation-tracking entry that holds the performance of the best model. */
export function trackingKey(results) {
  return regressionFit(results) ? 'best_fit' : 'best_auc'
}

/**
 * Axis range of a convergence curve. AUC is kept inside [0, 1]; a regression
 * fit is not bounded that way (a correlation can be negative, -RMSE always is),
 * so its range only follows the data.
 */
export function convergenceRange(values, bounded) {
  const finite = (values || []).filter(v => typeof v === 'number' && Number.isFinite(v))
  if (!finite.length) return null
  const lo = Math.min(...finite), hi = Math.max(...finite)
  if (bounded) return [Math.max(0, lo - 0.05), Math.min(1, hi + 0.02)]
  const pad = (hi - lo) * 0.05 || Math.abs(hi) * 0.05 || 0.05
  return [lo - pad, hi + pad]
}

/**
 * Class a binary model predicts for a score, in the labels of the y file.
 * The engine predicts its class 1 at or above the threshold; with the job
 * option `inverse_classes` it was trained on swapped labels, so its class 1 is
 * the file's class 0.
 */
export function predictedClass(score, threshold, inverseClasses = false) {
  const engineClass = Number(score) >= Number(threshold) ? 1 : 0
  return inverseClasses ? 1 - engineClass : engineClass
}

/** True for the results of a scikit-learn job (random forest, SVM...). */
export function isSklearnResult(results) {
  if (!results) return false
  return results.engine === 'scikit-learn' || (!results.engine && !!results.algo_label)
}

/**
 * Where the metrics of `best_individual` were measured: 'cv' (mean over the
 * folds, scikit-learn job run with cross-validation) or 'train' (training data).
 */
export function metricsSource(results) {
  const folds = results?.cv_fold_metrics
  return isSklearnResult(results) && Array.isArray(folds) && folds.length ? 'cv' : 'train'
}

/**
 * Features x jobs matrix of the coefficients of each job's best model.
 *
 * A scikit-learn job has no coefficients: its `features` are its most important
 * features, written with a placeholder 1. Its cells stay at 0 in `z` (no sign
 * colour) and are listed in `unsigned` as { job, feature } indices, to be drawn
 * with a neutral mark.
 *
 * @param {Array} jobs - results of each job ({ best_individual, feature_names, engine })
 * @returns {{ features: string[], z: number[][], unsigned: Array }}
 */
export function coefficientOverlap(jobs) {
  const perJob = (jobs || []).map(job => {
    const names = job?.feature_names || []
    const feats = {}
    for (const [idx, coef] of Object.entries(job?.best_individual?.features || {})) {
      feats[names[Number(idx)] ?? `f_${idx}`] = Number(coef) || 0
    }
    return { feats, signed: !isSklearnResult(job) }
  })
  const features = [...new Set(perJob.flatMap(j => Object.keys(j.feats)))].sort()
  const unsigned = []
  const z = features.map((name, fi) => perJob.map((job, ji) => {
    if (!(name in job.feats)) return 0
    if (job.signed) return job.feats[name]
    unsigned.push({ job: ji, feature: fi })
    return 0
  }))
  return { features, z, unsigned }
}

/**
 * Features x iterations matrix of total pheromone (tau+ plus tau-) from the ACO
 * snapshots, each of which lists only its own strongest features.
 *
 * Rows are the `limit` strongest features of the LAST snapshot, strongest first
 * (completed, when it lists fewer, by the features with the highest pheromone
 * at any time). A feature a snapshot does not list has no known value there:
 * the cell is null, not 0.
 */
export function pheromoneTimelineMatrix(timeline, limit = 30) {
  const snaps = (timeline || []).map(s => {
    const tau = new Map()
    for (const f of s?.top_features || []) tau.set(f.feature, (Number(f.tau_pos) || 0) + (Number(f.tau_neg) || 0))
    return tau
  })
  const byTau = map => [...map.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name)
  const peak = new Map()
  for (const tau of snaps) for (const [name, v] of tau) if (!(peak.get(name) >= v)) peak.set(name, v)
  const last = snaps.length ? snaps[snaps.length - 1] : new Map()
  const features = [...new Set([...byTau(last), ...byTau(peak)])].slice(0, limit)
  return {
    features,
    iterations: (timeline || []).map(s => s.iteration),
    z: features.map(name => snaps.map(tau => (tau.has(name) ? tau.get(name) : null))),
  }
}

export { isOrLanguage }
