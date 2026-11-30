/**
 * Parameter definitions for gpredomics — single source of truth.
 *
 * Descriptions from gpredomics/param.yaml, defaults from gpredomics/src/param.rs.
 * Used by:
 *  - stores/config.js  → builds reactive form defaults
 *  - ParametersTab.vue  → data-driven rendering + help popovers
 *
 * Feature pre-filtering (method, prevalence, p-value, minimum value) is NOT
 * defined here: it lives in the config store's `data` section and is edited in
 * the Data tab, where its effect is visible. Defining it twice made the copy
 * shown to the user differ from the copy the engine used.
 *
 * `level` is assigned at the bottom of this file from ESSENTIAL_PARAMS: the few
 * settings a first run needs are 'basic', everything else is 'advanced'.
 * Labels and descriptions here are the English source; translations live in the
 * locale files under `params.<category>.<key>` (see utils/paramI18n.js).
 */

export const CATEGORIES = [
  { id: 'general', label: 'General', colorVar: '--cat-general' },
  { id: 'ga', label: 'Genetic Algorithm', colorVar: '--cat-ga', algoFilter: 'ga' },
  { id: 'beam', label: 'Beam Search', colorVar: '--cat-beam', algoFilter: 'beam' },
  { id: 'mcmc', label: 'MCMC', colorVar: '--cat-mcmc', algoFilter: 'mcmc' },
  { id: 'sa', label: 'Simulated Annealing', colorVar: '--cat-sa', algoFilter: 'sa' },
  { id: 'lasso', label: 'LASSO/Elastic Net', colorVar: '--cat-lasso', algoFilter: 'lasso' },
  { id: 'ils', label: 'Iterated Local Search', colorVar: '--cat-ils', algoFilter: 'ils' },
  { id: 'aco', label: 'Ant Colony Optimization', colorVar: '--cat-aco', algoFilter: 'aco' },
  { id: 'rf', label: 'Random Forest', colorVar: '--cat-rf', algoFilter: 'rf' },
  { id: 'svm', label: 'SVM', colorVar: '--cat-svm', algoFilter: 'svm' },
  { id: 'logistic', label: 'Logistic Regression', colorVar: '--cat-logistic', algoFilter: 'logistic' },
  { id: 'xgboost', label: 'XGBoost', colorVar: '--cat-xgboost', algoFilter: 'xgboost' },
  { id: 'lightgbm', label: 'LightGBM', colorVar: '--cat-lightgbm', algoFilter: 'lightgbm' },
  { id: 'extra_trees', label: 'Extra Trees', colorVar: '--cat-extra_trees', algoFilter: 'extra_trees' },
  { id: 'adaboost', label: 'AdaBoost', colorVar: '--cat-adaboost', algoFilter: 'adaboost' },
  { id: 'knn', label: 'KNN', colorVar: '--cat-knn', algoFilter: 'knn' },
  { id: 'multiclass', label: 'Multiclass', colorVar: '--cat-multiclass', enabledWhen: { key: 'general.task', value: 'multiclass' } },
  { id: 'cv', label: 'Cross-Validation', colorVar: '--cat-cv', enabledBy: 'general.cv' },
  { id: 'clinical', label: 'Clinical Integration', colorVar: '--cat-clinical', enabledBy: 'clinical.enabled' },
  { id: 'importance', label: 'Feature Importance', colorVar: '--cat-importance', gpredomicsOnly: true },
  { id: 'voting', label: 'Voting Ensemble', colorVar: '--cat-voting', gpredomicsOnly: true },
  { id: 'gpu', label: 'GPU Settings', colorVar: '--cat-gpu', enabledBy: 'general.gpu', gpredomicsOnly: true },
]

export const PARAM_DEFS = [
  // ===================== GENERAL (18) =====================
  {
    key: 'algo', label: 'Algorithm', category: 'general', level: 'basic', inputType: 'select', defaultValue: 'ga',
    description: 'Search or learning method. The first seven (GA, Beam, MCMC, ACO, SA, LASSO, ILS) are gpredomics methods that produce small interpretable models; the others (Random Forest, SVM, Logistic Regression, XGBoost, LightGBM, Extra Trees, AdaBoost, KNN) are standard machine-learning baselines for comparison.',
    options: [
      { value: 'ga', label: 'Genetic Algorithm' }, { value: 'beam', label: 'Beam Search' }, { value: 'mcmc', label: 'MCMC' }, { value: 'aco', label: 'Ant Colony Optimization' }, { value: 'sa', label: 'Simulated Annealing' }, { value: 'lasso', label: 'LASSO/Elastic Net' }, { value: 'ils', label: 'Iterated Local Search' },
      { value: 'rf', label: 'Random Forest' }, { value: 'svm', label: 'SVM' }, { value: 'logistic', label: 'Logistic Regression' },
      { value: 'xgboost', label: 'XGBoost' }, { value: 'lightgbm', label: 'LightGBM' }, { value: 'extra_trees', label: 'Extra Trees' },
      { value: 'adaboost', label: 'AdaBoost' }, { value: 'knn', label: 'KNN' },
    ],
  },
  {
    key: 'task', label: 'Classes', category: 'general', level: 'basic', inputType: 'select', defaultValue: 'binary',
    description: 'How many classes the labels hold. With three or more, the problem is split into two-class problems; one small model is learned for each and their answers are combined into one class.',
    options: [
      { value: 'binary', label: 'Two classes' }, { value: 'multiclass', label: 'Three or more (multiclass)' },
    ],
  },
  {
    key: 'fit', label: 'Fit function', category: 'general', level: 'basic', inputType: 'select', defaultValue: 'auc',
    description: 'Objective metric for model evaluation. AUC is recommended for balanced classification.',
    options: [
      { value: 'auc', label: 'AUC' }, { value: 'mcc', label: 'MCC' }, { value: 'f1_score', label: 'F1 Score' },
      { value: 'sensitivity', label: 'Sensitivity' }, { value: 'specificity', label: 'Specificity' },
      { value: 'g_mean', label: 'Geometric Mean' }, { value: 'npv', label: 'NPV' }, { value: 'ppv', label: 'PPV' },
      { value: 'spearman', label: 'Spearman correlation' }, { value: 'pearson', label: 'Pearson correlation' },
      { value: 'rmse', label: 'RMSE' }, { value: 'mutual_information', label: 'Mutual Information' },
    ],
  },
  {
    key: 'language', label: 'Language', category: 'general', level: 'basic', inputType: 'checkboxGroup', defaultValue: 'bin,ter,ratio',
    description: 'Model languages to explore. Initial population is split among selected languages. The OR variants (Beam Search only) replace each variable by a clause of variables combined with OR, e.g. (A ∨ B) + C - D.',
    options: [
      { value: 'bin', label: 'Binary' },
      { value: 'ter', label: 'Ternary' },
      { value: 'ratio', label: 'Ratio' },
      { value: 'pow2', label: 'Power of 2' },
      // OR (clause) languages: the engine grows them with Beam Search only
      { value: 'bin-or', label: 'Binary-OR', onlyWith: { key: 'algo', values: ['beam'], hint: 'parameters.beamOnly' } },
      { value: 'ter-or', label: 'Ternary-OR', onlyWith: { key: 'algo', values: ['beam'], hint: 'parameters.beamOnly' } },
      { value: 'ratio-or', label: 'Ratio-OR', onlyWith: { key: 'algo', values: ['beam'], hint: 'parameters.beamOnly' } },
    ],
  },
  {
    key: 'data_type', label: 'Data type', category: 'general', level: 'basic', inputType: 'checkboxGroup', defaultValue: 'raw,prev,zscore',
    description: 'Data transformations to apply. Multiple selections create separate model populations. Raw uses feature values directly. Prevalence binarizes features at threshold epsilon (presence/absence). Log applies natural log after epsilon flooring. Z-score standardizes each feature to mean=0, std=1 using training statistics (propagated to test to avoid data leakage).',
    options: [
      { value: 'raw', label: 'Raw' },
      { value: 'prev', label: 'Prevalence' },
      { value: 'log', label: 'Log' },
      { value: 'zscore', label: 'Z-score (standardized)' },
    ],
  },
  {
    key: 'seed', label: 'Random seed', category: 'general', level: 'basic', inputType: 'number', defaultValue: 42,
    description: 'Seed for reproducibility. Used in parent selection, crossover and mutation.', min: 0, step: 1,
  },
  {
    key: 'thread_number', label: 'Threads', category: 'general', level: 'basic', inputType: 'number', defaultValue: 4,
    description: 'Number of CPU threads for feature selection and fit computation.', min: 1, max: 64, step: 1,
  },
  {
    key: 'cv', label: 'Cross-validation', category: 'general', level: 'basic', inputType: 'checkbox', defaultValue: false,
    description: 'Enable k-fold cross-validation. The dataset is split into outer folds; the algorithm trains on k-1 folds and validates on the held-out fold. This is a primary defense against overfitting and provides honest performance estimates. Combine with overfit_penalty for inner-fold regularization.',
  },
  {
    key: 'gpu', label: 'GPU acceleration', category: 'general', level: 'basic', inputType: 'checkbox', defaultValue: false,
    description: 'Use GPU for fitness computation (GA and Beam only). Uses f32 precision.',
  },
  // General advanced
  {
    key: 'epsilon', label: 'Epsilon', category: 'general', level: 'advanced', inputType: 'number', defaultValue: 1e-5,
    description: 'Threshold for prevalence data type, or replacement value below threshold for log data type.', min: 0, step: 1e-6,
  },
  {
    key: 'k_penalty', label: 'k penalty', category: 'general', level: 'advanced', inputType: 'number', defaultValue: 0.0001,
    description: 'Penalty multiplied by k (number of variables). Encourages parsimonious models.', min: 0, step: 0.0001,
  },
  {
    key: 'fr_penalty', label: 'FR penalty', category: 'general', level: 'advanced', inputType: 'number', defaultValue: 0.0,
    description: 'Used when fit is specificity or sensitivity. Subtracts (1 - symmetrical_metric) * fr_penalty.', min: 0, step: 0.01,
  },
  {
    key: 'bias_penalty', label: 'Bias penalty', category: 'general', level: 'advanced', inputType: 'number', defaultValue: 0.0,
    description: 'Penalizes model fit when specificity or sensitivity falls below 0.5.', min: 0, step: 0.01,
  },
  {
    key: 'threshold_ci_n_bootstrap', label: 'Bootstrap samples (CI)', category: 'general', level: 'advanced', inputType: 'number', defaultValue: 0,
    description: 'Number of bootstrap resamples for threshold confidence interval estimation. Since microbiome features are compositional (relative abundances), thresholds can be fragile and may not generalize across cohorts. Bootstrap CI quantifies this uncertainty by computing lower/upper bounds; samples falling in the uncertainty zone are rejected. Recommended: 200-1000. 0 = disabled.', min: 0, step: 100,
  },
  {
    key: 'threshold_ci_penalty', label: 'CI penalty', category: 'general', level: 'advanced', inputType: 'number', defaultValue: 0.5,
    description: 'During evolution, models with wide threshold CI (many rejected samples) are penalized: fitness -= rejection_rate × penalty. This steers evolution toward models with stable, generalizable thresholds. Higher values (e.g. 0.8) strongly favor narrow CI; lower values (e.g. 0.2) allow more tolerance. Default 0.5 provides a balanced trade-off.', min: 0, max: 1, step: 0.05,
  },
  {
    key: 'threshold_ci_alpha', label: 'CI alpha', category: 'general', level: 'advanced', inputType: 'number', defaultValue: 0.05,
    description: 'Significance level for the bootstrap threshold confidence interval. Alpha=0.05 gives a 95% CI; alpha=0.10 gives a 90% CI (narrower, fewer rejections but less conservative). Smaller alpha = wider CI = more samples rejected in the uncertainty zone.', min: 0.001, max: 0.5, step: 0.01,
  },
  {
    key: 'threshold_ci_frac_bootstrap', label: 'Bootstrap fraction', category: 'general', level: 'advanced', inputType: 'number', defaultValue: 1.0,
    description: 'Fraction of samples drawn per bootstrap replicate. 1.0 = classical Efron bootstrap (n samples drawn with replacement). Values < 1.0 use the Politis & Romano subsampling method (drawn without replacement), which can provide better coverage for dependent or heavy-tailed data. Try 0.632 for a common alternative.', min: 0.01, max: 1.0, step: 0.1,
  },
  {
    key: 'user_feature_penalties_weight', label: 'User penalty weight', category: 'general', level: 'advanced', inputType: 'number', defaultValue: 1.0,
    description: 'Weight applied to user-defined feature penalties from feature_annotations file.', min: 0, step: 0.1,
  },
  {
    key: 'n_model_to_display', label: 'Models to display', category: 'general', level: 'advanced', inputType: 'number', defaultValue: 30,
    description: 'Number of models shown in the last generation. 0 = show all models.', min: 0, step: 5,
  },
  {
    key: 'display_colorful', label: 'Colorful output', category: 'general', level: 'advanced', inputType: 'checkbox', defaultValue: true,
    description: 'Enable ANSI color codes in the console output for easier reading.',
  },

  // ===================== GA (17) =====================
  {
    key: 'population_size', label: 'Population size', category: 'ga', level: 'basic', inputType: 'number', defaultValue: 500,
    description: 'Target number of models per generation. Actual count may be lower due to clone removal.', min: 10, step: 100,
  },
  {
    key: 'max_epochs', label: 'Max epochs', category: 'ga', level: 'basic', inputType: 'number', defaultValue: 200,
    description: 'Maximum number of generations before the algorithm stops.', min: 1, step: 10,
  },
  {
    key: 'min_epochs', label: 'Min epochs', category: 'ga', level: 'basic', inputType: 'number', defaultValue: 10,
    description: 'Minimum number of generations before early stopping is allowed.', min: 1, step: 1,
  },
  {
    key: 'max_age_best_model', label: 'Max age best model', category: 'ga', level: 'basic', inputType: 'number', defaultValue: 10,
    description: 'Early stop (after min_epochs) if the best model reaches this age without improvement.', min: 1, step: 5,
  },
  {
    key: 'k_min', label: 'k min', category: 'ga', level: 'basic', inputType: 'number', defaultValue: 1,
    description: 'Minimum number of variables (features) in initial population models.', min: 1, step: 1,
  },
  {
    key: 'k_max', label: 'k max', category: 'ga', level: 'basic', inputType: 'number', defaultValue: 200,
    description: 'Maximum number of variables in initial population. 0 = no maximum.', min: 0, step: 10,
  },
  // GA advanced
  {
    key: 'select_elite_pct', label: 'Elite %', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 2,
    description: 'Percentage of best models from previous generation retained. Lower = more elitist.', min: 0, max: 100, step: 1, unit: '%',
  },
  {
    key: 'select_niche_pct', label: 'Niche %', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 0,
    description: 'Percentage of best models retained per language/data type to maintain diversity.', min: 0, max: 100, step: 1, unit: '%',
  },
  {
    key: 'select_random_pct', label: 'Random %', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 2,
    description: 'Percentage of opportunistic models retained from previous generation.', min: 0, max: 100, step: 1, unit: '%',
  },
  {
    key: 'mutated_children_pct', label: 'Mutated children %', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 80,
    description: 'Percentage of children subjected to mutation.', min: 0, max: 100, step: 5, unit: '%',
  },
  {
    key: 'mutated_features_pct', label: 'Mutated features %', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 20,
    description: 'Percentage of mutation per gene (potential variable). Most mutations are nonsensical.', min: 0, max: 100, step: 5, unit: '%',
  },
  {
    key: 'mutation_non_null_chance_pct', label: 'Non-null mutation %', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 20,
    description: 'Likelihood that a mutation adds a new variable rather than just removing one.', min: 0, max: 100, step: 5, unit: '%',
  },
  {
    key: 'forced_diversity_pct', label: 'Forced diversity %', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 0,
    description: 'If > 0%, population is filtered every N epochs to enforce diversity.', min: 0, max: 100, step: 5, unit: '%',
  },
  {
    key: 'forced_diversity_epochs', label: 'Diversity epoch gap', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 10,
    description: 'Epochs between two diversity filters (when forced_diversity_pct > 0).', min: 1, step: 5, unit: 'epochs',
  },
  {
    key: 'random_sampling_pct', label: 'Random sampling %', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 0,
    description: 'Stochastic subsampling: each generation is evaluated on a random subset of this percentage of training samples. Acts as implicit regularization by preventing models from overfitting to the full training set. Recommended: 70-90% for datasets with > 100 samples. 0 = use all samples (no subsampling).', min: 0, max: 100, step: 5, unit: '%',
  },
  {
    key: 'random_sampling_epochs', label: 'Sampling epoch gap', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 1,
    description: 'Number of consecutive epochs using the same random subsample before redrawing. 1 = fresh subsample every generation (maximum stochasticity). Higher values (e.g. 5) give more stable fitness estimates per epoch but less regularization effect.', min: 1, step: 1, unit: 'epochs',
  },
  {
    key: 'n_epochs_before_global', label: 'Epochs before global', category: 'ga', level: 'advanced', inputType: 'number', defaultValue: 0,
    description: 'Epochs of per-language competition before merging into a global population.', min: 0, step: 5, unit: 'epochs',
  },

  // ===================== BEAM (6) =====================
  {
    key: 'method', label: 'Method', category: 'beam', level: 'basic', inputType: 'select', defaultValue: 'LimitedExhaustive',
    description: 'LimitedExhaustive: all k-combinations. ParallelForward: extend each model by one feature.',
    options: [{ value: 'LimitedExhaustive', label: 'Limited Exhaustive' }, { value: 'ParallelForward', label: 'Parallel Forward' }],
  },
  {
    key: 'k_start', label: 'k start', category: 'beam', level: 'basic', inputType: 'number', defaultValue: 1,
    description: 'Number of variables in the initial population for beam search.', min: 1, step: 1,
  },
  {
    key: 'k_stop', label: 'k stop', category: 'beam', level: 'basic', inputType: 'number', defaultValue: 100,
    description: 'Maximum number of variables in a single model.', min: 1, step: 10,
  },
  {
    key: 'best_models_criterion', label: 'Best models criterion', category: 'beam', level: 'basic', inputType: 'number', defaultValue: 10,
    description: 'If <= 1: alpha for FBM CI (smaller = larger range). If > 1: top X% of best models to keep.', min: 0, step: 1,
  },
  {
    key: 'max_nb_of_models', label: 'Max models', category: 'beam', level: 'basic', inputType: 'number', defaultValue: 1000,
    description: 'Limits features to keep at each epoch based on model count possibilities.', min: 100, step: 1000,
  },
  {
    key: 'max_clause_size', label: 'Max clause size', category: 'beam', level: 'basic', inputType: 'number', defaultValue: 3,
    description: 'OR languages only (Binary-OR, Ternary-OR, Ratio-OR): maximum number of variables in one clause (A ∨ B ∨ C). 0 = no limit.', min: 0, step: 1,
  },

  // ===================== MCMC (4) =====================
  {
    key: 'n_iter', label: 'Iterations', category: 'mcmc', level: 'basic', inputType: 'number', defaultValue: 1000,
    description: 'Total number of MCMC iterations.', min: 100, step: 1000,
  },
  {
    key: 'n_burn', label: 'Burn-in', category: 'mcmc', level: 'basic', inputType: 'number', defaultValue: 500,
    description: 'Number of initial MCMC iterations to discard (typically the first half).', min: 0, step: 500,
  },
  {
    key: 'lambda', label: 'Lambda', category: 'mcmc', level: 'basic', inputType: 'number', defaultValue: 0.001,
    description: 'Bayesian prior parameter for coefficients a, b, c.', min: 0, step: 0.001,
  },
  {
    key: 'nmin', label: 'nmin', category: 'mcmc', level: 'basic', inputType: 'number', defaultValue: 10,
    description: 'Minimum features in a model after feature elimination. 0 = keep all features (disable SBS).', min: 0, step: 1,
  },

  // ===================== LASSO (3) =====================
  {
    key: 'alpha_min', label: 'Alpha min', category: 'lasso', level: 'basic', inputType: 'number', defaultValue: 0.001,
    description: 'Minimum regularization (least regularization = most features).', min: 0.0001, max: 1, step: 0.001,
  },
  {
    key: 'alpha_max', label: 'Alpha max', category: 'lasso', level: 'basic', inputType: 'number', defaultValue: 1.0,
    description: 'Maximum regularization (most regularization = fewest features).', min: 0.01, max: 10, step: 0.1,
  },
  {
    key: 'n_alphas', label: 'Number of alphas', category: 'lasso', level: 'basic', inputType: 'number', defaultValue: 100,
    description: 'Steps along the regularization path.', min: 10, max: 500, step: 10,
  },

  // ===================== ILS (4) =====================
  {
    key: 'max_iterations', label: 'Max iterations', category: 'ils', level: 'basic', inputType: 'number', defaultValue: 100,
    description: 'Number of perturbate-and-local-search cycles.', min: 10, step: 50,
  },
  {
    key: 'perturbation_size', label: 'Perturbation size', category: 'ils', level: 'basic', inputType: 'number', defaultValue: 3,
    description: 'Number of random moves per perturbation (larger = more exploration).', min: 1, max: 10, step: 1,
  },
  {
    key: 'k_min', label: 'k min', category: 'ils', level: 'basic', inputType: 'number', defaultValue: 1,
    description: 'Minimum features per model.', min: 1, step: 1,
  },
  {
    key: 'k_max', label: 'k max', category: 'ils', level: 'basic', inputType: 'number', defaultValue: 50,
    description: 'Maximum features per model.', min: 1, step: 10,
  },

  // ===================== SA (5) =====================
  {
    key: 'initial_temperature', label: 'Initial temperature', category: 'sa', level: 'basic', inputType: 'number', defaultValue: 1.0,
    description: 'Starting temperature. Higher = more initial exploration (accepts worse solutions more freely).', min: 0.01, max: 10, step: 0.1,
  },
  {
    key: 'cooling_rate', label: 'Cooling rate', category: 'sa', level: 'basic', inputType: 'number', defaultValue: 0.999,
    description: 'Temperature multiplier per iteration. Closer to 1.0 = slower cooling, more thorough search. 0.999 ≈ 7000 iterations to reach 0.001.', min: 0.9, max: 0.9999, step: 0.001,
  },
  {
    key: 'max_iterations', label: 'Max iterations', category: 'sa', level: 'basic', inputType: 'number', defaultValue: 1000,
    description: 'Maximum number of propose-accept/reject iterations.', min: 100, step: 1000,
  },
  {
    key: 'k_min', label: 'k min', category: 'sa', level: 'basic', inputType: 'number', defaultValue: 1,
    description: 'Minimum number of features per model.', min: 1, step: 1,
  },
  {
    key: 'k_max', label: 'k max', category: 'sa', level: 'basic', inputType: 'number', defaultValue: 50,
    description: 'Maximum number of features per model.', min: 1, step: 10,
  },

  // ===================== ACO (10) =====================
  {
    key: 'n_ants', label: 'Number of ants', category: 'aco', level: 'basic', inputType: 'number', defaultValue: 100,
    description: 'Number of models constructed per iteration. More ants = better exploration but slower.', min: 10, step: 50,
  },
  {
    key: 'max_iterations', label: 'Max iterations', category: 'aco', level: 'basic', inputType: 'number', defaultValue: 200,
    description: 'Maximum number of ACO iterations.', min: 1, step: 10,
  },
  {
    key: 'min_iterations', label: 'Min iterations', category: 'aco', level: 'basic', inputType: 'number', defaultValue: 10,
    description: 'Minimum iterations before early stopping is allowed.', min: 1, step: 5,
  },
  {
    key: 'max_age_best_model', label: 'Max age best model', category: 'aco', level: 'basic', inputType: 'number', defaultValue: 10,
    description: 'Early stop if best model hasn\'t improved for this many iterations.', min: 1, step: 5,
  },
  {
    key: 'k_min', label: 'k min', category: 'aco', level: 'basic', inputType: 'number', defaultValue: 1,
    description: 'Minimum number of features per model.', min: 1, step: 1,
  },
  {
    key: 'k_max', label: 'k max', category: 'aco', level: 'basic', inputType: 'number', defaultValue: 200,
    description: 'Maximum number of features per model.', min: 1, step: 10,
  },
  {
    key: 'alpha', label: 'Alpha (pheromone weight)', category: 'aco', level: 'advanced', inputType: 'number', defaultValue: 1.0,
    description: 'Pheromone importance exponent. Higher = more exploitation (follow collective memory).', min: 0, max: 5, step: 0.1,
  },
  {
    key: 'beta', label: 'Beta (heuristic weight)', category: 'aco', level: 'advanced', inputType: 'number', defaultValue: 2.0,
    description: 'Heuristic (feature significance) importance exponent. Higher = more bias toward statistically significant features.', min: 0, max: 10, step: 0.5,
  },
  {
    key: 'rho', label: 'Evaporation rate (ρ)', category: 'aco', level: 'advanced', inputType: 'number', defaultValue: 0.1,
    description: 'Pheromone evaporation rate. Higher = faster forgetting, more exploration. Lower = longer memory, more exploitation.', min: 0.01, max: 0.5, step: 0.05,
  },
  {
    key: 'elite_weight', label: 'Elite weight', category: 'aco', level: 'advanced', inputType: 'number', defaultValue: 2.0,
    description: 'Extra pheromone deposit weight for the global-best ant. Controls how strongly the best-ever solution guides future ants.', min: 0, max: 10, step: 0.5,
  },

  // ===================== RF (3) =====================
  {
    key: 'n_estimators', label: 'Number of trees', category: 'rf', level: 'basic', inputType: 'number', defaultValue: 100,
    description: 'Number of decision trees in the forest. More trees = better performance but slower.', min: 10, step: 50,
  },
  {
    key: 'max_depth', label: 'Max depth', category: 'rf', level: 'basic', inputType: 'number', defaultValue: null,
    description: 'Maximum tree depth. null = unlimited (trees grow until pure leaves).', min: 1, step: 1,
  },
  {
    key: 'min_samples_split', label: 'Min samples split', category: 'rf', level: 'advanced', inputType: 'number', defaultValue: 2,
    description: 'Minimum samples required to split an internal node.', min: 2, step: 1,
  },

  // ===================== SVM (2) =====================
  {
    key: 'kernel', label: 'Kernel', category: 'svm', level: 'basic', inputType: 'select', defaultValue: 'linear',
    description: 'Kernel function. Linear is interpretable; RBF captures non-linearities.',
    options: [{ value: 'linear', label: 'Linear' }, { value: 'rbf', label: 'RBF' }, { value: 'poly', label: 'Polynomial' }],
  },
  {
    key: 'C', label: 'Regularization (C)', category: 'svm', level: 'basic', inputType: 'number', defaultValue: 1.0,
    description: 'Inverse regularization strength. Smaller = more regularization.', min: 0.001, step: 0.1,
  },

  // ===================== LOGISTIC (3) =====================
  {
    key: 'penalty', label: 'Penalty', category: 'logistic', level: 'basic', inputType: 'select', defaultValue: 'l1',
    description: 'Regularization type. L1 produces sparse models (feature selection), L2 shrinks coefficients.',
    options: [{ value: 'l1', label: 'L1 (Lasso)' }, { value: 'l2', label: 'L2 (Ridge)' }, { value: 'elasticnet', label: 'Elastic Net' }],
  },
  {
    key: 'C', label: 'Regularization (C)', category: 'logistic', level: 'basic', inputType: 'number', defaultValue: 1.0,
    description: 'Inverse regularization strength. Smaller = more regularization.', min: 0.001, step: 0.1,
  },
  {
    key: 'l1_ratio', label: 'L1 ratio', category: 'logistic', level: 'advanced', inputType: 'number', defaultValue: 0.5,
    description: 'Elastic Net mixing (0=L2, 1=L1). Only used with Elastic Net penalty.', min: 0, max: 1, step: 0.1,
  },

  // ===================== XGBOOST (3) =====================
  {
    key: 'n_estimators', label: 'Number of trees', category: 'xgboost', level: 'basic', inputType: 'number', defaultValue: 100,
    description: 'Number of boosting rounds.', min: 10, step: 50,
  },
  {
    key: 'max_depth', label: 'Max depth', category: 'xgboost', level: 'basic', inputType: 'number', defaultValue: 6,
    description: 'Maximum tree depth. Controls model complexity.', min: 1, max: 20, step: 1,
  },
  {
    key: 'learning_rate', label: 'Learning rate', category: 'xgboost', level: 'basic', inputType: 'number', defaultValue: 0.1,
    description: 'Step size shrinkage to prevent overfitting.', min: 0.001, max: 1, step: 0.01,
  },

  // ===================== LIGHTGBM (3) =====================
  {
    key: 'n_estimators', label: 'Number of trees', category: 'lightgbm', level: 'basic', inputType: 'number', defaultValue: 100,
    description: 'Number of boosting iterations.', min: 10, step: 50,
  },
  {
    key: 'max_depth', label: 'Max depth', category: 'lightgbm', level: 'basic', inputType: 'number', defaultValue: -1,
    description: 'Maximum tree depth. -1 = no limit.', min: -1, step: 1,
  },
  {
    key: 'learning_rate', label: 'Learning rate', category: 'lightgbm', level: 'basic', inputType: 'number', defaultValue: 0.1,
    description: 'Shrinkage rate.', min: 0.001, max: 1, step: 0.01,
  },

  // ===================== EXTRA TREES (2) =====================
  {
    key: 'n_estimators', label: 'Number of trees', category: 'extra_trees', level: 'basic', inputType: 'number', defaultValue: 100,
    description: 'Number of extremely randomized trees.', min: 10, step: 50,
  },
  {
    key: 'max_depth', label: 'Max depth', category: 'extra_trees', level: 'basic', inputType: 'number', defaultValue: null,
    description: 'Maximum tree depth. null = unlimited.', min: 1, step: 1,
  },

  // ===================== ADABOOST (2) =====================
  {
    key: 'n_estimators', label: 'Number of estimators', category: 'adaboost', level: 'basic', inputType: 'number', defaultValue: 50,
    description: 'Number of weak learners (decision stumps).', min: 10, step: 10,
  },
  {
    key: 'learning_rate', label: 'Learning rate', category: 'adaboost', level: 'basic', inputType: 'number', defaultValue: 1.0,
    description: 'Weight applied to each classifier at each boosting iteration.', min: 0.01, max: 2, step: 0.1,
  },

  // ===================== KNN (2) =====================
  {
    key: 'n_neighbors', label: 'Number of neighbors', category: 'knn', level: 'basic', inputType: 'number', defaultValue: 5,
    description: 'Number of nearest neighbors for classification.', min: 1, max: 50, step: 2,
  },
  {
    key: 'weights', label: 'Weight function', category: 'knn', level: 'basic', inputType: 'select', defaultValue: 'uniform',
    description: 'How to weight neighbor votes.',
    options: [{ value: 'uniform', label: 'Uniform' }, { value: 'distance', label: 'Distance-weighted' }],
  },

  // ===================== MULTICLASS (3) =====================
  {
    key: 'strategy', label: 'Decomposition', category: 'multiclass', level: 'basic', inputType: 'select', defaultValue: 'ovo',
    description: 'How the classes are split into two-class problems. One-vs-one learns a model for each pair of classes, on the samples of that pair only: K(K-1)/2 models. One-vs-all learns a model for each class against all the others pooled: K models.',
    options: [
      { value: 'ovo', label: 'One-vs-one (each pair of classes)' }, { value: 'ova', label: 'One-vs-all (each class against the rest)' },
    ],
  },
  {
    key: 'aggregation', label: 'Aggregation', category: 'multiclass', level: 'basic', inputType: 'select', defaultValue: 'vote_tie_break',
    description: 'How the answers of the two-class models are combined into one class. Vote: each model votes for a class and ties go to the most frequent class. Vote with tie-break: ties go to the class voted for with the largest confidence. Maximization: the class with the largest summed confidence wins, without counting votes.',
    options: [
      { value: 'vote_tie_break', label: 'Vote, ties by confidence' }, { value: 'vote', label: 'Vote' }, { value: 'maximization', label: 'Largest summed confidence' },
    ],
  },
  {
    key: 'sharing', label: 'Variable sharing', category: 'multiclass', level: 'advanced', inputType: 'select', defaultValue: 'unconstrained',
    description: 'How far the two-class models must use the same variables. Unconstrained: each model keeps the variables its own search selected. Semi-constrained: the variables selected by at least two models form a core that every model uses, completed by a few of its own. Fully constrained: every model uses all the variables selected by any of them. Sharing gives one readable panel of variables; it usually costs some accuracy.',
    options: [
      { value: 'unconstrained', label: 'Unconstrained' }, { value: 'semi_constrained', label: 'Semi-constrained (shared core)' }, { value: 'fully_constrained', label: 'Fully constrained (one panel)' },
    ],
  },
  // ===================== CV (7) =====================
  {
    key: 'outer_folds', label: 'Outer folds', category: 'cv', level: 'basic', inputType: 'number', defaultValue: 5,
    description: 'Number of outer cross-validation folds. The algorithm trains independently on each combination of k-1 folds, producing separate FBMs that are then merged. More folds = better variance estimate but longer runtime. 5 or 10 folds are standard choices.', min: 2, max: 20, step: 1,
  },
  {
    key: 'inner_folds', label: 'Inner folds', category: 'cv', level: 'basic', inputType: 'number', defaultValue: 5,
    description: 'Number of inner folds for overfitting penalty estimation. Within each outer fold, the training set is further split into inner folds. The penalty is computed as the gap between training and held-out inner fold performance. Only active when overfit_penalty > 0.', min: 2, max: 20, step: 1,
  },
  {
    key: 'overfit_penalty', label: 'Overfit penalty', category: 'cv', level: 'basic', inputType: 'number', defaultValue: 0,
    description: 'Inner-fold overfitting penalty. During evolution, each model is evaluated on inner folds; the gap between training and validation performance is penalized: fitness -= mean_gap × penalty. This discourages models that memorize training data. Recommended: 0.1-0.5 for moderate regularization. 0 = disabled (no inner-fold penalty).', min: 0, max: 1, step: 0.01,
  },
  {
    key: 'resampling_inner_folds_epochs', label: 'Resample inner folds', category: 'cv', level: 'advanced', inputType: 'number', defaultValue: 0,
    description: 'Reshuffle inner fold assignments every N epochs. Prevents the evolutionary algorithm from implicitly learning which samples are in which fold (a subtle form of information leakage). Recommended: 5-20 epochs when using overfit_penalty. 0 = never reshuffle (static folds).', min: 0, step: 5, unit: 'epochs',
  },
  {
    key: 'fit_on_valid', label: 'Fit on validation', category: 'cv', level: 'advanced', inputType: 'checkbox', defaultValue: true,
    description: 'FBM based on validation fold fit (favoring generalization). Requires external test data.',
  },
  {
    key: 'cv_best_models_ci_alpha', label: 'FBM CI alpha', category: 'cv', level: 'advanced', inputType: 'number', defaultValue: 0.05,
    description: 'Alpha for Family of Best Models CI on best validation fit. Smaller = larger range.', min: 0.001, max: 0.5, step: 0.01,
  },
  {
    key: 'stratify_by', label: 'Stratify by', category: 'cv', level: 'advanced', inputType: 'text', defaultValue: '',
    description: 'Stratify folds by classes AND this annotation column (from sample annotations file).',
  },

  // ===================== IMPORTANCE (4) =====================
  {
    key: 'compute_importance', label: 'Compute importance', category: 'importance', level: 'basic', inputType: 'checkbox', defaultValue: false,
    description: 'Compute feature importance via Mean Decrease Accuracy (MDA).',
  },
  {
    key: 'n_permutations_mda', label: 'MDA permutations', category: 'importance', level: 'basic', inputType: 'number', defaultValue: 100,
    description: 'Number of permutations per feature for MDA importance calculation.', min: 10, step: 50,
  },
  {
    key: 'scaled_importance', label: 'Scaled importance', category: 'importance', level: 'basic', inputType: 'checkbox', defaultValue: true,
    description: 'Scale importance values by feature prevalence within folds.',
  },
  {
    key: 'importance_aggregation', label: 'Aggregation', category: 'importance', level: 'basic', inputType: 'select', defaultValue: 'mean',
    description: 'Method to aggregate importance scores across folds.',
    options: [{ value: 'mean', label: 'Mean' }, { value: 'median', label: 'Median' }],
  },

  // ===================== VOTING (9) =====================
  {
    key: 'vote', label: 'Enable voting', category: 'voting', level: 'basic', inputType: 'checkbox', defaultValue: false,
    description: 'Activate voting ensemble where multiple models vote on sample classification.',
  },
  {
    key: 'fbm_ci_alpha', label: 'FBM CI alpha', category: 'voting', level: 'basic', inputType: 'number', defaultValue: 0.05,
    description: 'Alpha for Family of Best Models confidence interval. Smaller = larger best_model range.', min: 0.001, max: 0.5, step: 0.01,
  },
  {
    key: 'fbm_ci_method', label: 'FBM CI method', category: 'voting', level: 'basic', inputType: 'select', defaultValue: 'wilson',
    description: 'Binomial CI method for Family of Best Models (FBM) selection. Wilson (recommended) provides near-nominal coverage for all sample sizes. Clopper-Pearson is conservative (widest CI, more models). Wald is simplest but has poor coverage near p=0 or p=1.',
    options: [
      { value: 'wald', label: 'Wald (standard)' },
      { value: 'wald_continuity', label: 'Wald + continuity (Blaise)' },
      { value: 'wilson', label: 'Wilson score' },
      { value: 'agresti_coull', label: 'Agresti-Coull' },
      { value: 'clopper_pearson', label: 'Clopper-Pearson (exact)' },
    ],
  },
  {
    key: 'prune_before_voting', label: 'Prune before voting', category: 'voting', level: 'basic', inputType: 'checkbox', defaultValue: false,
    description: 'Prune models based on feature importances (remove models with MDA < 0).',
  },
  {
    key: 'min_experts', label: 'Min experts', category: 'voting', level: 'basic', inputType: 'number', defaultValue: 0,
    description: 'Minimum number of jury experts. 0 = no minimum (use all that pass filters). Warns if fewer experts remain.', min: 0, step: 1,
  },
  {
    key: 'max_experts', label: 'Max experts', category: 'voting', level: 'basic', inputType: 'number', defaultValue: 0,
    description: 'Maximum number of jury experts. 0 = no limit. Top models by fitness are kept when the limit is reached.', min: 0, step: 1,
  },
  {
    key: 'min_perf', label: 'Min performance', category: 'voting', level: 'advanced', inputType: 'number', defaultValue: 0.5,
    description: 'Required sensitivity AND specificity for a judge model. >= 0.5 avoids single-choice bias.', min: 0, max: 1, step: 0.05,
  },
  {
    key: 'min_diversity', label: 'Min diversity', category: 'voting', level: 'advanced', inputType: 'number', defaultValue: 5,
    description: 'Required diversity (feature difference count) between judge models.', min: 0, step: 1,
  },
  {
    key: 'method', label: 'Voting method', category: 'voting', level: 'advanced', inputType: 'select', defaultValue: 'Majority',
    description: 'Majority: class 1 if votes > threshold. Consensus: no classification if threshold not reached.',
    options: [{ value: 'Majority', label: 'Majority' }, { value: 'Consensus', label: 'Consensus' }],
  },
  {
    key: 'method_threshold', label: 'Voting threshold', category: 'voting', level: 'advanced', inputType: 'number', defaultValue: 0.5,
    description: 'Typically 0.5 for Majority, 1 for Consensus. If 0, optimize via Youden maximum.', min: 0, max: 1, step: 0.05,
  },
  {
    key: 'threshold_windows_pct', label: 'Threshold window %', category: 'voting', level: 'advanced', inputType: 'number', defaultValue: 5,
    description: 'Samples with votes within threshold +/- this percentage are not classified.', min: 0, max: 50, step: 1, unit: '%',
  },
  {
    key: 'complete_display', label: 'Complete display', category: 'voting', level: 'advanced', inputType: 'checkbox', defaultValue: false,
    description: 'Display full voting results including all individual judge contributions.',
  },

  // ===================== GPU (4) =====================
  {
    key: 'fallback_to_cpu', label: 'Fallback to CPU', category: 'gpu', level: 'basic', inputType: 'checkbox', defaultValue: true,
    description: 'Execute on CPU (integrated graphics) if no discrete GPU available. Recommended.',
  },
  {
    key: 'memory_policy', label: 'Memory policy', category: 'gpu', level: 'basic', inputType: 'select', defaultValue: 'Strict',
    description: 'Strict: panic on limit exceeded. Adaptive: adjust if unavailable. Performance: use all GPU memory.',
    options: [{ value: 'Strict', label: 'Strict' }, { value: 'Adaptive', label: 'Adaptive' }, { value: 'Performance', label: 'Performance' }],
  },
  {
    key: 'max_total_memory_mb', label: 'Max GPU memory', category: 'gpu', level: 'basic', inputType: 'number', defaultValue: 256,
    description: 'Maximum total GPU memory in MB for all buffers.', min: 32, step: 64, unit: 'MB',
  },
  {
    key: 'max_buffer_size_mb', label: 'Max buffer size', category: 'gpu', level: 'basic', inputType: 'number', defaultValue: 128,
    description: 'Maximum GPU memory in MB for a single buffer.', min: 16, step: 32, unit: 'MB',
  },

  // ===================== CLINICAL INTEGRATION (4) =====================
  {
    key: 'enabled', label: 'Enable clinical integration', category: 'clinical', level: 'basic', inputType: 'checkbox', defaultValue: false,
    description: 'Combine gpredomics omics scores with clinical variables (age, BMI, lab values, etc.) to improve predictions. Requires a clinical metadata file uploaded in the Data tab.',
  },
  {
    key: 'method', label: 'Integration method', category: 'clinical', level: 'basic', inputType: 'select', defaultValue: 'stacking',
    description: 'How to combine omics and clinical data.',
    options: [
      { value: 'stacking', label: 'Stacking (logistic regression)' },
      { value: 'stacking_l1', label: 'Stacking (L1 sparse)' },
      { value: 'calibrated', label: 'Calibrated combination' },
    ],
  },
  {
    key: 'interactions', label: 'Interaction terms', category: 'clinical', level: 'basic', inputType: 'checkbox', defaultValue: false,
    description: 'Add interaction terms (omics_score × each clinical variable). Captures effect modification, e.g., omics score is more predictive in younger patients.',
  },
  {
    key: 'columns', label: 'Clinical columns', category: 'clinical', level: 'basic', inputType: 'text', defaultValue: '',
    description: 'Comma-separated column names to use from the clinical file. Leave empty to use all numeric columns.',
  },
]

/**
 * The settings shown without opening "Advanced": what a first run needs to
 * choose, per algorithm. Everything else keeps a sensible default.
 */
export const ESSENTIAL_PARAMS = new Set([
  'general.algo', 'general.task', 'general.fit', 'general.language', 'general.data_type', 'general.seed', 'general.cv',
  'ga.population_size', 'ga.max_epochs', 'ga.k_min', 'ga.k_max',
  'beam.k_start', 'beam.k_stop',
  'mcmc.n_iter', 'mcmc.n_burn',
  'lasso.n_alphas',
  'ils.max_iterations', 'ils.k_max',
  'sa.max_iterations', 'sa.k_max',
  'aco.n_ants', 'aco.max_iterations', 'aco.k_max',
  'rf.n_estimators', 'rf.max_depth',
  'svm.kernel', 'svm.C',
  'logistic.penalty', 'logistic.C',
  'xgboost.n_estimators', 'xgboost.max_depth', 'xgboost.learning_rate',
  'lightgbm.n_estimators', 'lightgbm.max_depth', 'lightgbm.learning_rate',
  'extra_trees.n_estimators', 'extra_trees.max_depth',
  'adaboost.n_estimators', 'adaboost.learning_rate',
  'knn.n_neighbors', 'knn.weights',
  'multiclass.strategy', 'multiclass.aggregation',
  'cv.outer_folds',
  'importance.compute_importance',
  'voting.vote',
  'gpu.fallback_to_cpu',
  'clinical.enabled', 'clinical.method', 'clinical.columns',
])

for (const p of PARAM_DEFS) {
  p.level = ESSENTIAL_PARAMS.has(`${p.category}.${p.key}`) ? 'basic' : 'advanced'
}

/** Lookup: PARAM_INDEX['ga.k_max'] → definition. */
export const PARAM_INDEX = Object.fromEntries(PARAM_DEFS.map(p => [`${p.category}.${p.key}`, p]))

/** Default value of a parameter, e.g. paramDefault('ga', 'population_size'). */
export function paramDefault(category, key) {
  return PARAM_INDEX[`${category}.${key}`]?.defaultValue
}
