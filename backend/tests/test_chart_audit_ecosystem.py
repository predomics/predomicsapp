"""Ecosystem and stability charts (chart audit A9, A11, A12).

A9  an imported network's edge sign comes from its declared type
A11 the "FBM" overlay of the co-abundance network counts the FBM only
A12 a sparsity level with a single model has no stability index
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.routers import data_explore
from app.services import coabundance, stability
from app.services.enrichment import filter_fbm_python

# The reference network is not versioned: present in a deployed data directory only.
SCAPIS = Path(__file__).resolve().parents[2] / "data" / "scapis_network.json"


# ---------------------------------------------------------------------------
# A9 — sign of the edges of an imported network
# ---------------------------------------------------------------------------

class TestEdgeSign:
    def test_declared_type_wins_over_an_absolute_weight(self):
        # The SCAPIS file stores |correlation| in both fields next to the type.
        edge = {"source": "a", "target": "b", "weight": 0.41, "correlation": 0.41, "type": "negative"}
        assert coabundance.edge_sign(edge) == "negative"
        assert coabundance.edge_sign({**edge, "type": "positive"}) == "positive"
        assert coabundance.edge_sign({**edge, "type": "Negative "}) == "negative"

    def test_without_a_type_the_sign_of_the_value_decides(self):
        assert coabundance.edge_sign({"correlation": -0.5, "weight": 0.5}) == "negative"
        assert coabundance.edge_sign({"weight": -0.3}) == "negative"
        assert coabundance.edge_sign({"weight": 0.3}) == "positive"
        assert coabundance.edge_sign({"type": "co-occurrence", "weight": -0.2}) == "negative"
        assert coabundance.edge_sign({}) == "positive"

    def test_network_is_copied_not_modified(self):
        net = {"nodes": [{"id": "a"}, {"id": "b"}], "edges": [{"source": "a", "target": "b", "weight": -0.6}]}
        signed = coabundance.with_edge_signs(net)
        assert signed["edges"][0]["type"] == "negative"
        assert "type" not in net["edges"][0]
        assert signed["nodes"] is net["nodes"]

    @pytest.mark.skipif(not SCAPIS.exists(), reason="reference network not installed")
    def test_scapis_negative_edges_stay_negative(self):
        net = json.loads(SCAPIS.read_text())
        declared_negative = [e for e in net["edges"] if e.get("type") == "negative"]
        # The premise of the defect: negative edges carry a positive weight.
        assert declared_negative and all(e["weight"] > 0 for e in declared_negative)
        signed = coabundance.with_edge_signs(net)
        n_negative = sum(e["type"] == "negative" for e in signed["edges"])
        assert n_negative == len(declared_negative) == 180
        assert len(signed["edges"]) == 1229

    @pytest.mark.asyncio
    async def test_reference_network_route_returns_signed_edges(self, tmp_path, monkeypatch):
        (tmp_path / "scapis_network.json").write_text(json.dumps({
            "metadata": {"name": "ref"},
            "nodes": [{"id": "a"}, {"id": "b"}, {"id": "c"}],
            "edges": [
                {"source": "a", "target": "b", "weight": 0.4, "type": "negative"},
                {"source": "b", "target": "c", "weight": -0.5},
                {"source": "a", "target": "c", "weight": 0.6},
            ],
        }))
        monkeypatch.setattr(data_explore, "_REFERENCE_NETWORKS_DIR", tmp_path)
        net = await data_explore.get_reference_network("scapis")
        assert [e["type"] for e in net["edges"]] == ["negative", "negative", "positive"]


# ---------------------------------------------------------------------------
# A11 — FBM overlay
# ---------------------------------------------------------------------------

def _individual(fit: float, named: dict) -> dict:
    return {"metrics": {"fit": fit, "k": len(named)}, "named_features": named}


def _job_results() -> dict:
    """100 samples, best fit 0.9: the Wilson lower bound is about 0.826."""
    population = [
        _individual(0.90, {"in_fbm": 1, "shared": 1}),
        _individual(0.88, {"in_fbm": 1, "shared": -1}),
        _individual(0.85, {"in_fbm": -1}),
        # Outside the FBM, and many: they dominate a whole-population count.
        *[_individual(0.60, {"outside": 1, "shared": -1}) for _ in range(20)],
    ]
    return {"population": population, "sample_names": [f"s{i}" for i in range(100)]}


class TestFbmOverlay:
    def test_feature_held_only_outside_the_fbm_is_not_annotated(self):
        results = _job_results()
        assert len(filter_fbm_python(results["population"], 100)) == 3
        ann = coabundance._compute_fbm_annotation(results, ["in_fbm", "shared", "outside", "absent"])
        assert "outside" not in ann
        assert "absent" not in ann
        assert set(ann) == {"in_fbm", "shared"}

    def test_prevalence_and_coefficient_are_those_of_the_fbm(self):
        ann = coabundance._compute_fbm_annotation(_job_results(), ["in_fbm", "shared"])
        assert ann["in_fbm"] == {"prevalence": 1.0, "coefficient": 1}
        # 2 of the 3 FBM models; +1 and -1 cancel there, whatever the 20 others hold.
        assert ann["shared"] == {"prevalence": round(2 / 3, 4), "coefficient": 0}

    def test_same_family_as_the_enrichment_route(self):
        results = _job_results()
        fbm = filter_fbm_python(results["population"], len(results["sample_names"]))
        expected = {f for ind in fbm for f in ind["named_features"]}
        ann = coabundance._compute_fbm_annotation(results, ["in_fbm", "shared", "outside"])
        assert set(ann) == expected

    def test_sample_count_drives_the_family(self):
        # With 10 samples the interval is wide enough to take the 0.60 models in.
        results = {**_job_results(), "sample_names": [], "sample_count": 10}
        ann = coabundance._compute_fbm_annotation(results, ["outside"])
        assert "outside" in ann

    def test_empty_population(self):
        assert coabundance._compute_fbm_annotation({"population": []}, ["a"]) == {}


# ---------------------------------------------------------------------------
# A12 — stability of a level with a single model
# ---------------------------------------------------------------------------

def _model(named: dict, auc: float = 0.8) -> dict:
    return {"metrics": {"k": len(named), "auc": auc, "accuracy": 0.8}, "named_features": named, "features": {}}


FEATURES = [f"f{i}" for i in range(12)]


class TestSingleModelLevel:
    def test_single_model_level_has_no_index_and_is_not_the_peak(self):
        population = [
            _model({"f0": 1, "f1": 1}),
            _model({"f0": 1, "f2": 1}),
            _model({"f0": 1, "f1": 1, "f3": 1, "f4": 1}),  # alone at k=4
        ]
        out = stability.compute_stability_analysis(population, FEATURES)
        by_k = {e["k"]: e for e in out["stability_by_k"]}
        assert by_k[4]["n_models"] == 1
        assert by_k[4]["tanimoto"] is None
        assert by_k[4]["kuncheva"] is None
        assert by_k[4]["cw_rel"] is None
        assert by_k[4]["mean_auc"] == pytest.approx(0.8)
        # k=2: two models sharing 1 of 3 features, far below the old 1.0 of k=4.
        assert by_k[2]["tanimoto"] == pytest.approx(1 / 3, abs=1e-6)
        assert out["stats"]["peak_stability_k"] == 2

    def test_no_level_with_two_models_has_no_peak(self):
        population = [_model({"f0": 1}), _model({"f0": 1, "f1": 1}), _model({"f0": 1, "f1": 1, "f2": 1})]
        out = stability.compute_stability_analysis(population, FEATURES)
        assert all(e["tanimoto"] is None for e in out["stability_by_k"])
        assert out["stats"]["peak_stability_k"] is None

    def test_result_is_json_serialisable(self):
        out = stability.compute_stability_analysis([_model({"f0": 1})], FEATURES)
        assert json.loads(json.dumps(out))["stability_by_k"][0]["tanimoto"] is None

    def test_stored_results_are_corrected_when_served(self):
        # As written by earlier versions: 1.0 for the lone model, which then won the peak.
        stored = {
            "stability_by_k": [
                {"k": 2, "n_models": 5, "kuncheva": 0.4, "tanimoto": 0.5, "cw_rel": 0.45, "mean_auc": 0.8, "mean_accuracy": 0.8},
                {"k": 7, "n_models": 1, "kuncheva": 1.0, "tanimoto": 1.0, "cw_rel": 1.0, "mean_auc": 0.9, "mean_accuracy": 0.8},
            ],
            "dendrogram": {"labels": []},
            "stats": {"n_models": 6, "peak_stability_k": 7},
        }
        served = stability.normalize_stability(stored)
        assert served["stability_by_k"][1]["tanimoto"] is None
        assert served["stability_by_k"][1]["kuncheva"] is None
        assert served["stability_by_k"][1]["cw_rel"] is None
        assert served["stability_by_k"][0]["tanimoto"] == 0.5
        assert served["stats"]["peak_stability_k"] == 2
        assert served["stats"]["n_models"] == 6
        assert served["dendrogram"] is stored["dendrogram"]
        # The stored results are cached: untouched.
        assert stored["stability_by_k"][1]["tanimoto"] == 1.0
        assert stored["stats"]["peak_stability_k"] == 7

    def test_empty_analysis_has_no_peak(self):
        assert stability.compute_stability_analysis([], [])["stats"]["peak_stability_k"] is None
