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

export { isOrLanguage }
