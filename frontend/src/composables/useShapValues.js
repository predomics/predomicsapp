/**
 * Contribution of each term of a model to the score of each sample.
 * (Called "SHAP" in the code for historical reasons: these are plain
 * coefficient x value products, not Shapley values.)
 *
 * SHAP value for feature i, sample j = x_value[i][j] * coefficient[i], where
 * x_value is the value as the model reads it (see `modelValues`: presence for a
 * prevalence model, ln for a log model, z-score for a z-score model).
 * For a model of an OR language the unit is the clause: its value is the largest
 * value among its features, and the clause is named "A ∨ B".
 * This gives per-sample, per-feature contribution to the prediction score.
 */
import { languageFamily, modelValues, termRows, termsFromIndices } from '../utils/modelTerms'

export function useShapValues() {
  /**
   * Compute the SHAP matrix from barcode data and model coefficients.
   *
   * @param {Object} barcodeData - from /api/data-explore/{pid}/barcode-data
   *   { matrix: number[][], feature_names: string[], sample_names: string[], sample_classes: number[] }
   * @param {Object} bestIndividual - from results.best_individual
   *   { features: { indexStr: coefficient }, ... }
   * @param {string[]} allFeatureNames - from results.feature_names (maps indices to names)
   * @param {Object} [scoring] - { dataType, epsilon, zscoreStats, language } of the model; untransformed values without it
   * @returns {Object} { shapMatrix, featureNames, sampleNames, sampleClasses, featureValues, featureImportance, scores }
   */
  function computeShapMatrix(barcodeData, bestIndividual, allFeatureNames, scoring) {
    const { matrix, feature_names: barcodeFeatures, sample_names: sampleNames, sample_classes: sampleClasses } = barcodeData

    // One row per term of the model: a feature, or for the OR languages a clause,
    // whose value in a sample is the largest value among its features.
    const terms = termsFromIndices(bestIndividual.features, bestIndividual.clauses, allFeatureNames)
    const rows = termRows(barcodeFeatures, modelValues(barcodeFeatures, matrix, scoring), terms)

    // shapMatrix[i][j] = value of term i for sample j * coefficient of term i
    const featureNames = rows.map(r => r.name)
    const coefficients = rows.map(r => r.coef)
    const featureValues = rows.map(r => r.values)
    const shapMatrix = rows.map(r => r.values.map(val => val * r.coef))

    // Compute feature importance = mean |SHAP| per feature
    const featureImportance = featureNames.map((name, fi) => {
      const row = shapMatrix[fi]
      const meanAbsShap = row.reduce((sum, v) => sum + Math.abs(v), 0) / (row.length || 1)
      return { name, index: fi, meanAbsShap, coefficient: coefficients[fi] }
    })
    featureImportance.sort((a, b) => b.meanAbsShap - a.meanAbsShap)

    // Score of each sample, as the engine computes it: terms are split by the sign
    // of their COEFFICIENT (not of their contribution: a z-score or a log value can
    // be negative). The score is positive part minus negative part, or for a ratio
    // model positive part over negative part plus epsilon.
    const ratio = languageFamily(scoring?.language) === 'ratio'
    const eps = Number(scoring?.epsilon) > 0 ? Number(scoring.epsilon) : 1e-5
    const scores = (sampleNames || []).map((_, j) => {
      let positive = 0, negative = 0
      for (const row of rows) {
        const v = (row.values[j] || 0) * Math.abs(row.coef)
        if (row.coef > 0) positive += v
        else if (row.coef < 0) negative += v
      }
      return ratio ? positive / (negative + eps) : positive - negative
    })

    return {
      shapMatrix,
      scores,
      ratio,
      featureNames,
      sampleNames: sampleNames || [],
      sampleClasses: sampleClasses || [],
      featureValues,
      featureImportance,
      coefficients,
    }
  }

  return { computeShapMatrix }
}
