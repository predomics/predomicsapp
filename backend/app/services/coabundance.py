"""Co-abundance ecosystem network service.

Computes species co-abundance networks from the abundance matrix using
Spearman correlation, with community detection and taxonomic
coloring inspired by the Interpred approach and SCAPIS ecosystem code.
"""

from __future__ import annotations

import logging
import os
import threading
import time
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats

from . import matrix_io
from . import msp_annotations
from .taxonomy_colors import assign_taxonomy_colors, MODULE_COLORS

logger = logging.getLogger(__name__)

# TTL cache for network computation results
_cache: dict[tuple, tuple[float, dict]] = {}
_cache_lock = threading.Lock()
_CACHE_TTL = 600  # 10 minutes
_CACHE_MAX = 10


def _file_state(path: str) -> tuple:
    try:
        st = os.stat(path)
        return (st.st_mtime_ns, st.st_size)
    except OSError:
        return (0, 0)


def _cache_key(
    x_path: str, y_path: str, min_prevalence_pct: float,
    correlation_threshold: float, class_filter: str,
    features_csv: str, community_method: str = "louvain",
    features_in_rows: bool = True, job_key: str = "",
) -> tuple:
    return (
        x_path, y_path, min_prevalence_pct, correlation_threshold, class_filter,
        features_csv, community_method, bool(features_in_rows), job_key,
        _file_state(x_path), _file_state(y_path),
    )


def _get_cached(key: tuple) -> dict | None:
    with _cache_lock:
        hit = _cache.get(key)
        if hit is None:
            return None
        ts, result = hit
        if time.time() - ts < _CACHE_TTL:
            return result
        del _cache[key]
    return None


def _set_cached(key: tuple, result: dict) -> None:
    now = time.time()
    with _cache_lock:
        _cache[key] = (now, result)
        for k in [k for k, (ts, _) in _cache.items() if now - ts > _CACHE_TTL]:
            del _cache[k]
        while len(_cache) > _CACHE_MAX:
            del _cache[min(_cache, key=lambda k: _cache[k][0])]


def spearman_matrix(mat: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Spearman correlation and two-sided p-value matrices for the columns of ``mat``.

    Vectorised (average ranks, then Pearson on the ranks; p-values from the
    t distribution with n-2 degrees of freedom) — the same statistic as
    ``scipy.stats.spearmanr`` without a Python loop over feature pairs.
    Constant columns give NaN correlations.
    """
    n = mat.shape[0]
    ranks = stats.rankdata(mat, axis=0)
    with np.errstate(divide="ignore", invalid="ignore"):
        rho = np.corrcoef(ranks, rowvar=False)
        rho = np.atleast_2d(rho)
        dof = n - 2
        if dof > 0:
            r = np.clip(rho, -1.0, 1.0)
            t = r * np.sqrt(dof / ((1.0 - r) * (1.0 + r)))
            pval = 2.0 * stats.t.sf(np.abs(t), dof)
        else:
            pval = np.full_like(rho, np.nan)
    return rho, pval


def _detect_communities(G, method: str = "louvain", seed: int = 42) -> list:
    """Dispatch community detection to the chosen algorithm.

    Supported methods:
      - "louvain": Louvain modularity optimization (default)
      - "greedy": Greedy modularity maximization
      - "label_propagation": Asynchronous label propagation

    Falls back to one-community-per-node on any error.
    """
    import networkx as nx

    try:
        if method == "louvain":
            communities = nx.community.louvain_communities(G, seed=seed)
        elif method == "greedy":
            communities = nx.community.greedy_modularity_communities(G)
        elif method == "label_propagation":
            communities = list(nx.community.label_propagation_communities(G))
        else:
            # Unknown method — fall back to Louvain
            logger.warning("Unknown community method '%s', falling back to louvain", method)
            communities = nx.community.louvain_communities(G, seed=seed)
    except Exception:
        logger.warning("Community detection '%s' failed, falling back to singletons", method)
        communities = [{n} for n in G.nodes()]

    return communities


def compute_coabundance_network(
    x_path: str,
    y_path: str,
    features_in_rows: bool = True,
    min_prevalence_pct: float = 30.0,
    correlation_threshold: float = 0.3,
    class_filter: str = "all",
    feature_names: list[str] | None = None,
    job_results: dict | None = None,
    community_method: str = "louvain",
) -> dict[str, Any]:
    """Compute a co-abundance network from the abundance matrix.

    Args:
        x_path: Path to Xtrain TSV file.
        y_path: Path to Ytrain TSV file.
        features_in_rows: Whether features are in rows (transposed to samples×features).
        min_prevalence_pct: Minimum prevalence (%) to include a feature.
        correlation_threshold: Minimum |Spearman rho| for an edge.
        class_filter: "all", "0", or "1" — which class samples to use.
        feature_names: Optional feature subset (e.g., FBM features from a job).
        job_results: Optional job results dict for FBM annotation.

    Returns:
        Dict with nodes, edges, modules, taxonomy_legend, stats.
    """
    features_csv = ",".join(sorted(feature_names)) if feature_names else ""
    # The result embeds FBM annotations from `job_results`, so they are part of the key.
    job_key = ""
    if job_results:
        pop = job_results.get("population", [])
        first = sorted((pop[0].get("named_features") or {}).items()) if pop else []
        job_key = f"{job_results.get('execution_time')}:{len(pop)}:{hash(str(first))}"
    key = _cache_key(
        x_path, y_path, min_prevalence_pct, correlation_threshold, class_filter,
        features_csv, community_method, features_in_rows, job_key,
    )
    cached = _get_cached(key)
    if cached is not None:
        return cached

    t0 = time.time()

    # --- Load data once (cached, aligned by sample name) ---
    X_full, y_full = matrix_io.load_xy(x_path, y_path, features_in_rows)
    y_full = pd.to_numeric(y_full, errors="coerce")
    keep = y_full.notna().to_numpy()
    X_full, y_full = X_full.loc[keep], y_full.loc[keep]
    matrix_io.class_codes(y_full)  # clear error for non-class labels

    X, y_series = X_full, y_full
    n_features_total = X.shape[1]

    # --- Filter to specific features if provided ---
    if feature_names:
        valid = [f for f in feature_names if f in X.columns]
        if valid:
            X = X[valid]

    # --- Filter by class ---
    if class_filter in ("0", "1"):
        cls_val = int(class_filter)
        mask = (y_series == cls_val).to_numpy()
        X = X.loc[mask]
        y_series = y_series.loc[mask]

    # --- Filter features by prevalence ---
    n_samples = X.shape[0]
    if n_samples == 0:
        return _empty_result(n_features_total)
    prevalence = (X > 0).sum(axis=0) / n_samples * 100
    kept_features = prevalence[prevalence >= min_prevalence_pct].index.tolist()

    if len(kept_features) < 2:
        return _empty_result(n_features_total)

    X_filtered = X[kept_features]
    n_features_filtered = len(kept_features)

    # --- Per-class prevalence over all samples ---
    class_labels = sorted([str(int(c)) for c in y_full.unique()])
    prevalence_by_class: dict[str, dict[str, float]] = {}
    for cls_label in class_labels:
        cls_mask = (y_full == int(cls_label)).to_numpy()
        n_cls = int(cls_mask.sum())
        if n_cls > 0:
            prev = (X_full.loc[cls_mask, kept_features] > 0).sum(axis=0) / n_cls
            prevalence_by_class[cls_label] = prev.to_dict()
        else:
            prevalence_by_class[cls_label] = {f: 0.0 for f in kept_features}

    # --- Compute pairwise Spearman correlations (vectorised) ---
    mat = np.nan_to_num(X_filtered.to_numpy(dtype=float), nan=0.0)
    n_feat = mat.shape[1]
    if mat.shape[0] < 3:
        return _empty_result(n_features_total, n_features_filtered)
    corr_matrix, pval_matrix = spearman_matrix(mat)

    # --- Build edge list ---
    iu, ju = np.triu_indices(n_feat, k=1)
    rho_u = corr_matrix[iu, ju]
    sel = ~np.isnan(rho_u) & (np.abs(rho_u) >= correlation_threshold)
    edges = [
        {
            "source": kept_features[i],
            "target": kept_features[j],
            "correlation": round(float(r), 4),
            "pvalue": round(float(p), 6) if not np.isnan(p) else 1.0,
        }
        for i, j, r, p in zip(iu[sel], ju[sel], rho_u[sel], pval_matrix[iu, ju][sel])
    ]

    if not edges:
        return _empty_result(n_features_total, n_features_filtered)

    # --- Build networkx graph + community detection ---
    import networkx as nx

    G = nx.Graph()
    # Add all filtered features as nodes (even isolated ones after edge filtering)
    edge_nodes = set()
    for e in edges:
        edge_nodes.add(e["source"])
        edge_nodes.add(e["target"])
        G.add_edge(e["source"], e["target"], weight=abs(e["correlation"]))

    # Only include nodes that have at least one edge
    node_ids = sorted(edge_nodes)

    # Community detection (configurable method)
    communities = _detect_communities(G, method=community_method, seed=42)
    try:
        modularity = nx.community.modularity(G, communities)
    except Exception:
        modularity = 0.0

    node_module: dict[str, int] = {}
    for mod_idx, comm in enumerate(communities):
        for n in comm:
            node_module[n] = mod_idx

    # Node metrics
    degrees = dict(G.degree())
    try:
        betweenness = nx.betweenness_centrality(G)
    except Exception:
        betweenness = {n: 0.0 for n in node_ids}

    # Mean abundance per feature
    mean_abundance = X_filtered.mean(axis=0).to_dict()

    # --- Fetch taxonomy annotations ---
    annotations = msp_annotations.get_annotations(node_ids)

    # --- Build node list ---
    nodes_for_coloring = []
    for nid in node_ids:
        ann = annotations.get(nid, {})
        nodes_for_coloring.append({
            "id": nid,
            "phylum": ann.get("phylum", None),
            "family": ann.get("family", None),
        })

    family_colors, legend_entries = assign_taxonomy_colors(nodes_for_coloring)

    # --- FBM annotation (if job results provided) ---
    fbm_data = _compute_fbm_annotation(job_results, node_ids) if job_results else {}

    # --- Assemble nodes ---
    nodes = []
    for nid in node_ids:
        ann = annotations.get(nid, {})
        phy = ann.get("phylum", "Unknown")
        fam = ann.get("family", "Unknown")

        prev_0 = prevalence_by_class.get("0", {}).get(nid, 0.0)
        prev_1 = prevalence_by_class.get("1", {}).get(nid, 0.0)
        enriched = 1 if prev_1 > prev_0 else 0

        fbm = fbm_data.get(nid, {})

        nodes.append({
            "id": nid,
            "species": ann.get("species", nid),
            "phylum": phy,
            "family": fam,
            "genus": ann.get("genus", None),
            "color": family_colors.get(fam, "#999999"),
            "module": node_module.get(nid, 0),
            "degree": degrees.get(nid, 0),
            "betweenness": round(betweenness.get(nid, 0.0), 4),
            "mean_abundance": round(mean_abundance.get(nid, 0.0), 6),
            "prevalence_0": round(prev_0, 4),
            "prevalence_1": round(prev_1, 4),
            "enriched_class": enriched,
            "fbm_prevalence": fbm.get("prevalence"),
            "fbm_coefficient": fbm.get("coefficient"),
        })

    # --- Assemble modules ---
    modules = []
    for mod_idx, comm in enumerate(communities):
        # Only include modules that have nodes in our final node set
        comm_in_nodes = comm.intersection(edge_nodes)
        if not comm_in_nodes:
            continue
        # Dominant phylum
        phyla = [annotations.get(n, {}).get("phylum", "Unknown") for n in comm_in_nodes]
        if phyla:
            from collections import Counter
            dominant = Counter(phyla).most_common(1)[0][0]
        else:
            dominant = "Unknown"

        modules.append({
            "id": mod_idx,
            "size": len(comm_in_nodes),
            "color": MODULE_COLORS[mod_idx % len(MODULE_COLORS)],
            "dominant_phylum": dominant,
        })

    elapsed = time.time() - t0
    logger.info(
        "Co-abundance network: %d nodes, %d edges, %d modules (%.1fs)",
        len(nodes), len(edges), len(modules), elapsed,
    )

    result = {
        "nodes": nodes,
        "edges": edges,
        "modules": modules,
        "taxonomy_legend": legend_entries,
        "stats": {
            "n_features_total": n_features_total,
            "n_features_filtered": n_features_filtered,
            "n_nodes": len(nodes),
            "n_edges": len(edges),
            "n_modules": len(modules),
            "modularity": round(modularity, 4),
        },
    }

    _set_cached(key, result)
    return result


def _compute_fbm_annotation(
    job_results: dict, feature_ids: list[str],
) -> dict[str, dict]:
    """Extract FBM prevalence and dominant coefficient for each feature."""
    population = job_results.get("population", [])
    if not population:
        return {}

    n_models = len(population)
    feature_counts: dict[str, int] = {}
    coeff_sums: dict[str, int] = {}

    for ind in population:
        named = ind.get("named_features", {})
        for feat, coeff in named.items():
            if feat in feature_ids:
                feature_counts[feat] = feature_counts.get(feat, 0) + 1
                coeff_sums[feat] = coeff_sums.get(feat, 0) + int(coeff)

    result = {}
    for feat in feature_ids:
        count = feature_counts.get(feat, 0)
        if count > 0:
            result[feat] = {
                "prevalence": round(count / n_models, 4),
                "coefficient": 1 if coeff_sums.get(feat, 0) > 0 else (-1 if coeff_sums.get(feat, 0) < 0 else 0),
            }
    return result


def network_with_modules(network: dict, community_method: str = "louvain") -> dict[str, Any]:
    """Nodes and modules of an uploaded or reference network, in the shape of a computed one.

    Such files (the graph.json of xscalenet / ScaleNet, or the app's own format) carry
    nodes and edges; a module per node is optional, under ``module`` or ``community``.
    When every node has one it is kept. Otherwise modules are detected on the edges,
    weighted by the absolute correlation when the file gives one.

    Returns ``nodes`` (id, species, module), ``modules`` (id, size, color) and
    ``modules_source``: "file" or the community method used.
    """
    import networkx as nx

    raw_nodes = [n for n in network.get("nodes") or [] if isinstance(n, dict) and n.get("id") is not None]
    ids = [str(n["id"]) for n in raw_nodes]

    def own_module(node: dict):
        for key in ("module", "community"):
            value = node.get(key)
            if isinstance(value, (int, float, str)) and not isinstance(value, bool) and value != "":
                return value
        return None

    own = [own_module(n) for n in raw_nodes]
    if ids and all(m is not None for m in own):
        order = sorted(set(own), key=lambda m: (-own.count(m), str(m)))
        index = {m: i for i, m in enumerate(order)}
        node_module = {nid: index[m] for nid, m in zip(ids, own)}
        source = "file"
    else:
        G = nx.Graph()
        G.add_nodes_from(ids)
        known = set(ids)
        for e in network.get("edges") or []:
            if not isinstance(e, dict):
                continue
            a, b = str(e.get("source")), str(e.get("target"))
            if a not in known or b not in known or a == b:
                continue
            weight = next(
                (abs(float(e[k])) for k in ("correlation", "ecorr", "weight", "score")
                 if isinstance(e.get(k), (int, float)) and not isinstance(e.get(k), bool)),
                1.0,
            )
            G.add_edge(a, b, weight=weight or 1e-6)
        communities = sorted(
            _detect_communities(G, method=community_method), key=lambda c: (-len(c), min(c)),
        )
        node_module = {nid: i for i, comm in enumerate(communities) for nid in comm}
        source = community_method

    nodes = [
        {"id": nid, "species": n.get("species") or n.get("label") or nid, "module": node_module.get(nid, 0)}
        for nid, n in zip(ids, raw_nodes)
    ]
    sizes: dict[int, int] = {}
    for m in node_module.values():
        sizes[m] = sizes.get(m, 0) + 1
    modules = [
        {"id": m, "size": sizes[m], "color": MODULE_COLORS[m % len(MODULE_COLORS)]}
        for m in sorted(sizes)
    ]
    return {"nodes": nodes, "modules": modules, "modules_source": source}


def compute_fbm_coverage(
    network: dict, population: list, n_draws: int = 2000, seed: int = 42,
) -> dict[str, Any]:
    """How the features of the best models are spread over the network modules (guilds).

    For each module: its size, how many of its features the models use, how many of
    those count toward class 1 or class 0, and a hypergeometric p-value for the module
    holding more model features than its size predicts. The spread over modules is
    compared with random feature sets of the same size drawn from the network.
    Features the models use that are not in the network are listed separately: they
    were filtered out by prevalence or have no edge.

    Args:
        network: Result of ``compute_coabundance_network`` (nodes and modules).
        population: The models, each with a ``named_features`` mapping feature → coefficient.
        n_draws: Number of random feature sets for the spread comparison.
        seed: Seed of those draws, so the same network and models give the same numbers.
    """
    nodes = network.get("nodes") or []
    node_module = {n["id"]: n.get("module", 0) for n in nodes}
    species = {n["id"]: n.get("species") or n["id"] for n in nodes}

    counts: dict[str, int] = {}
    coeff_sums: dict[str, int] = {}
    n_models = 0
    for ind in population or []:
        named = ind.get("named_features") or {}
        if not named:
            continue
        n_models += 1
        for feat, coeff in named.items():
            counts[feat] = counts.get(feat, 0) + 1
            coeff_sums[feat] = coeff_sums.get(feat, 0) + int(coeff)

    def describe(feat: str) -> dict:
        total = coeff_sums.get(feat, 0)
        return {
            "id": feat,
            "species": species.get(feat, feat),
            "prevalence": round(counts[feat] / n_models, 4),
            "coefficient": 1 if total > 0 else (-1 if total < 0 else 0),
        }

    used = sorted(counts, key=lambda f: (-counts[f], f))
    in_network = [f for f in used if f in node_module]
    outside = [f for f in used if f not in node_module]
    n_nodes, n_in = len(nodes), len(in_network)

    modules = []
    for mod in network.get("modules") or []:
        members = {nid for nid, m in node_module.items() if m == mod["id"]}
        hits = [f for f in in_network if f in members]
        # P(at least this many model features in a module of this size, drawn at random)
        p_value = (
            float(stats.hypergeom.sf(len(hits) - 1, n_nodes, n_in, len(members))) if hits else None
        )
        modules.append({
            "id": mod["id"],
            "color": mod.get("color"),
            "dominant_phylum": mod.get("dominant_phylum"),
            "size": len(members),
            "hits": len(hits),
            "n_class1": sum(1 for f in hits if coeff_sums[f] > 0),
            "n_class0": sum(1 for f in hits if coeff_sums[f] < 0),
            "p_enrichment": p_value,
            "top_features": [describe(f) for f in hits[:5]],
        })

    modules_hit = sum(1 for m in modules if m["hits"] > 0)
    top_share = max((m["hits"] for m in modules), default=0) / n_in if n_in else None
    expected_hit = expected_top = p_concentrated = None
    if 0 < n_in < n_nodes and len(modules) > 1:
        ids = sorted({m["id"] for m in modules})
        index = {m: i for i, m in enumerate(ids)}
        labels = np.array([index.get(m, -1) for m in node_module.values()])
        rng = np.random.default_rng(seed)
        null_hit = np.empty(n_draws)
        null_top = np.empty(n_draws)
        for i in range(n_draws):
            drawn = labels[rng.choice(n_nodes, n_in, replace=False)]
            per_module = np.bincount(drawn[drawn >= 0], minlength=len(ids))
            null_hit[i] = np.count_nonzero(per_module)
            null_top[i] = per_module.max() / n_in
        expected_hit = round(float(null_hit.mean()), 2)
        expected_top = round(float(null_top.mean()), 4)
        p_concentrated = round(float((np.sum(null_top >= top_share) + 1) / (n_draws + 1)), 4)

    return {
        "n_models": n_models,
        "n_features": len(used),
        "n_in_network": n_in,
        "n_outside": len(outside),
        "n_nodes": n_nodes,
        "modules": modules,
        "modules_hit": modules_hit,
        "modules_total": len(modules),
        "expected_modules_hit": expected_hit,
        "top_share": round(top_share, 4) if top_share is not None else None,
        "expected_top_share": expected_top,
        "p_concentrated": p_concentrated,
        "outside": [describe(f) for f in outside[:30]],
    }


def _empty_result(n_total: int = 0, n_filtered: int = 0) -> dict:
    return {
        "nodes": [],
        "edges": [],
        "modules": [],
        "taxonomy_legend": [],
        "stats": {
            "n_features_total": n_total,
            "n_features_filtered": n_filtered,
            "n_nodes": 0,
            "n_edges": 0,
            "n_modules": 0,
            "modularity": 0.0,
        },
    }
