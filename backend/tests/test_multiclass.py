"""Multiclass runs in the web app.

A multiclass job is split by the engine into binary sub-problems (one-vs-one or
one-vs-all) whose best models are combined into one classifier. These tests
cover the run configuration, the parameter file, the launch checks, the results
format and a real run; the method itself is tested in gpredomics.
"""

from __future__ import annotations

import json
import random
import subprocess
import sys
from pathlib import Path

import pytest
import yaml
from pydantic import ValidationError

from app.models.schemas import RunConfig
from app.services import engine as ml_engine
from app.services import results_io, worker
# Shared API fixtures live in test_api.py (importing them registers them here).
from tests.test_api import auth_client, clean_data, client, db_session  # noqa: F401

CLASSES = ["adenoma", "cancer", "control"]


def _write_labels(path: Path, labels: list[str]) -> str:
    path.write_text("sample\tclass\n" + "".join(f"s{i}\t{c}\n" for i, c in enumerate(labels)))
    return str(path)


def _write_split(folder: Path, name: str, n_per_class: int, rng: random.Random) -> tuple[str, str]:
    """Three classes, each marked by two features that are high only in that class."""
    samples, labels = [], []
    for c, label in enumerate(CLASSES):
        for i in range(n_per_class):
            samples.append(f"{name}_{label}_{i}")
            labels.append(c)
    lines = ["feature\t" + "\t".join(samples)]
    for f in range(12):
        marker_of = f // 2 if f < 6 else None
        lines.append(f"feature_{f}\t" + "\t".join(
            f"{(5.0 if marker_of == c else 1.0) + rng.random():.4f}" for c in labels
        ))
    x_path, y_path = folder / f"X{name}.tsv", folder / f"Y{name}.tsv"
    x_path.write_text("\n".join(lines) + "\n")
    y_path.write_text("sample\tclass\n" + "".join(f"{s}\t{CLASSES[c]}\n" for s, c in zip(samples, labels)))
    return str(x_path), str(y_path)


# ---------------------------------------------------------------------------
# Run configuration
# ---------------------------------------------------------------------------

class TestRunConfig:
    def test_defaults_are_a_two_class_run(self):
        cfg = RunConfig()
        assert cfg.general.task is None
        assert cfg.multiclass.strategy == "ovo"
        assert cfg.multiclass.aggregation == "vote_tie_break"

    def test_multiclass_settings_are_accepted(self):
        cfg = RunConfig.model_validate({
            "general": {"task": "multiclass", "algo": "beam"},
            "multiclass": {"strategy": "ova", "aggregation": "maximization"},
        })
        assert cfg.general.task == "multiclass" and cfg.multiclass.strategy == "ova"
        assert cfg.multiclass.sharing == "unconstrained"
        # cross-validation wraps the whole multiclass procedure
        RunConfig.model_validate({"general": {"task": "multiclass", "cv": True},
                                  "multiclass": {"sharing": "semi_constrained"}})

    @pytest.mark.parametrize("section,value", [
        ({"general": {"task": "ordinal"}}, "task"),
        ({"multiclass": {"strategy": "pairs"}}, "strategy"),
        ({"multiclass": {"aggregation": "mean"}}, "aggregation"),
    ])
    def test_unknown_values_are_refused(self, section, value):
        with pytest.raises(ValidationError, match=value):
            RunConfig.model_validate(section)

    @pytest.mark.parametrize("extra,message", [
        ({"general": {"task": "multiclass", "algo": "rf"}}, "gpredomics algorithm"),
        ({"general": {"task": "multiclass", "fit": "spearman"}}, "continuous target"),
        ({"general": {"task": "multiclass"}, "clinical": {"enabled": True}}, "Clinical"),
    ])
    def test_what_multiclass_cannot_be_combined_with(self, extra, message):
        with pytest.raises(ValidationError, match=message):
            RunConfig.model_validate(extra)

    def test_the_same_options_stay_allowed_for_two_classes(self):
        RunConfig.model_validate({"general": {"cv": True, "algo": "rf"}})
        RunConfig.model_validate({"general": {"task": "binary", "cv": True}})


# ---------------------------------------------------------------------------
# Parameter file
# ---------------------------------------------------------------------------

class TestParamYaml:
    def _yaml(self, cfg, y_path, tmp_path):
        path = ml_engine.write_param_yaml(cfg, "X.tsv", y_path, "", "", output_dir=str(tmp_path))
        with open(path) as f:
            return yaml.safe_load(f)

    @pytest.mark.parametrize("general", [{}, {"task": "binary"}, {"task": None}])
    def test_two_class_runs_carry_no_multiclass_keys(self, tmp_path, general):
        # An engine without multiclass refuses the unknown keys.
        param = self._yaml({"general": general, "multiclass": {"strategy": "ova"}}, "y.tsv", tmp_path)
        assert "task" not in param["general"]
        assert "multiclass" not in param

    def test_multiclass_run_names_task_strategy_and_classes(self, tmp_path):
        y_path = _write_labels(tmp_path / "y.tsv", ["control", "cancer", "adenoma", "cancer", "control"])
        param = self._yaml({"general": {"task": "multiclass"}, "multiclass": {"strategy": "ova"}},
                           y_path, tmp_path)
        assert param["general"]["task"] == "multiclass"
        assert param["multiclass"] == {"strategy": "ova", "aggregation": "vote_tie_break",
                                       "sharing": "unconstrained"}
        assert param["data"]["classes"] == CLASSES          # sorted labels of the file

    def test_numeric_labels_keep_the_text_of_the_file(self, tmp_path):
        y_path = _write_labels(tmp_path / "y.tsv", ["0", "1", "2", "1", ""])
        param = self._yaml({"general": {"task": "multiclass"}}, y_path, tmp_path)
        assert param["data"]["classes"] == ["0", "1", "2"]

    def test_declared_classes_set_the_order(self, tmp_path):
        y_path = _write_labels(tmp_path / "y.tsv", CLASSES)
        cfg = {"general": {"task": "multiclass"}, "data": {"classes": ["control", "adenoma", "cancer"]}}
        assert self._yaml(cfg, y_path, tmp_path)["data"]["classes"] == ["control", "adenoma", "cancer"]

    def test_display_names_are_not_taken_for_labels(self, tmp_path):
        # The Data tab stores renamed classes in data.classes; the engine needs the file's labels.
        y_path = _write_labels(tmp_path / "y.tsv", ["0", "1", "2", "2"])
        cfg = {"general": {"task": "multiclass"}, "data": {"classes": ["Healthy", "Adenoma", "Cancer"]}}
        assert self._yaml(cfg, y_path, tmp_path)["data"]["classes"] == ["0", "1", "2"]

    def test_fewer_than_three_classes_is_refused(self, tmp_path, monkeypatch):
        monkeypatch.setattr(ml_engine, "supports_multiclass", lambda: True)
        y_path = _write_labels(tmp_path / "y.tsv", ["0", "1", "1", "0"])
        with pytest.raises(ValueError, match="at least three classes"):
            ml_engine.check_multiclass({"general": {"task": "multiclass"}}, y_path)
        ml_engine.check_multiclass({"general": {}}, y_path)   # a two-class run is not concerned

    def test_a_measurement_picked_as_class_is_refused(self, tmp_path):
        y_path = _write_labels(tmp_path / "y.tsv", [f"{i / 7:.3f}" for i in range(40)])
        with pytest.raises(ValueError, match="distinct values"):
            ml_engine.multiclass_classes({"general": {"task": "multiclass"}}, y_path)

    def test_engine_without_multiclass_is_reported(self, tmp_path, monkeypatch):
        y_path = _write_labels(tmp_path / "y.tsv", CLASSES)
        monkeypatch.setattr(ml_engine, "HAS_ENGINE", True)
        monkeypatch.setattr(ml_engine, "supports_multiclass", lambda: False)
        with pytest.raises(ValueError, match="does not support multiclass"):
            ml_engine.check_multiclass({"general": {"task": "multiclass"}}, y_path)
        assert ml_engine.capabilities()["multiclass"] is False


# ---------------------------------------------------------------------------
# Launch checks
# ---------------------------------------------------------------------------

class TestRunEndpoint:
    @pytest.mark.asyncio
    async def test_multiclass_on_two_class_labels_is_refused(self, auth_client, monkeypatch):  # noqa: F811
        from tests.test_api import _create_project_with_datasets

        monkeypatch.setattr(ml_engine, "supports_multiclass", lambda: True)
        pid, x_id, y_id = await _create_project_with_datasets(auth_client)
        resp = await auth_client.post(f"/api/analysis/{pid}/run", json={"general": {"task": "multiclass"}},
                                      params={"x_file_id": x_id, "y_file_id": y_id})
        assert resp.status_code == 422
        assert "at least three classes" in resp.text

    @pytest.mark.asyncio
    async def test_unknown_sharing_regime_is_refused(self, auth_client):  # noqa: F811
        from tests.test_api import _create_project_with_datasets

        pid, x_id, y_id = await _create_project_with_datasets(auth_client)
        resp = await auth_client.post(f"/api/analysis/{pid}/run",
                                      json={"general": {"task": "multiclass"}, "multiclass": {"sharing": "partly"}},
                                      params={"x_file_id": x_id, "y_file_id": y_id})
        assert resp.status_code == 422
        assert "sharing" in resp.text


# ---------------------------------------------------------------------------
# Results format
# ---------------------------------------------------------------------------

class TestResults:
    def test_class_predictions_keep_unlabelled_samples_unscored(self):
        rows = worker._class_predictions(["a", "b", "c"], [0.0, 2.0, -1.0], [0, 1, 1], CLASSES)
        assert rows[0] == {"name": "a", "real": 0, "real_label": "adenoma", "predicted": 0,
                           "predicted_label": "adenoma", "correct": True}
        assert rows[1]["correct"] is False and rows[1]["real_label"] == "control"
        assert rows[2]["real"] is None and rows[2]["correct"] is None
        assert rows[2]["predicted_label"] == "cancer"

    def test_non_finite_numbers_become_null(self):
        out = worker._finite({"a": float("nan"), "b": [1.0, float("inf")], "c": {"d": 0.5}, "e": "x"})
        assert out == {"a": None, "b": [1.0, None], "c": {"d": 0.5}, "e": "x"}

    def test_summary_headline_of_a_multiclass_job(self):
        results = {"task": "multiclass", "feature_names": ["a", "b"], "sample_names": ["s"],
                   "multiclass": {"k": 7, "train": {"accuracy": 0.9, "mean_submodel_auc": 0.95},
                                  "test": {"accuracy": 0.8, "mean_submodel_auc": 0.85}}}
        summary = results_io.build_summary(results)
        assert summary["multiclass"] is True
        assert summary["best_k"] == 7
        assert summary["best_auc"] == 0.95          # mean training AUC of the sub-models
        assert summary["best_fit"] == 0.8           # accuracy on the test samples
        assert results_io.build_summary({"best_individual": {"auc": 0.7}})["multiclass"] is False


# ---------------------------------------------------------------------------
# Real engine, real worker (skipped where the engine has no multiclass)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("strategy", ["ovo", "ova"])
def test_real_multiclass_job(tmp_path, strategy):
    gpredomicspy = pytest.importorskip("gpredomicspy")
    if not hasattr(gpredomicspy, "fit_multiclass"):
        pytest.skip("installed engine has no multiclass support")

    rng = random.Random(7)
    x_train, y_train = _write_split(tmp_path, "train", 20, rng)
    x_test, y_test = _write_split(tmp_path, "test", 8, rng)
    cfg = RunConfig.model_validate({
        "general": {"task": "multiclass", "algo": "beam", "language": "bin,ter", "data_type": "raw",
                    "thread_number": 2},
        "multiclass": {"strategy": strategy},
        "beam": {"k_start": 1, "k_stop": 2, "max_nb_of_models": 500},
        "data": {"feature_minimal_prevalence_pct": 0, "holdout_ratio": 0.0},
    }).model_dump()
    param_path = ml_engine.write_param_yaml(cfg, x_train, y_train, x_test, y_test, output_dir=str(tmp_path))
    results_path = tmp_path / "results.json"
    done = subprocess.run(
        [sys.executable, "-m", "app.services.worker", param_path, str(results_path)],
        capture_output=True, text=True, timeout=300, cwd=str(Path(__file__).resolve().parents[1]),
    )
    assert done.returncode == 0, done.stdout[-2000:] + done.stderr[-2000:]

    results = json.loads(results_path.read_text())
    mc = results["multiclass"]
    assert results["task"] == "multiclass" and results["engine"] == "gpredomics"
    assert mc["classes"] == CLASSES and mc["strategy"] == strategy
    assert len(mc["submodels"]) == 3
    for sub in mc["submodels"]:
        assert sub["positive_label"] == CLASSES[sub["positive"]]
        assert (sub["negative_label"] is None) == (strategy == "ova")
        assert sub["named_features"] and sub["metrics"]["language"] in ("binary", "ternary")
        assert sub["train_auc"] == 1.0 and sub["test_auc"] == 1.0
        # the other models the search found for this two-class problem, best first
        assert 1 <= len(sub["alternatives"]) <= 20 <= max(20, sub["population_size"])
        assert sub["alternatives"][0]["named_features"] == sub["named_features"]
        assert all(a["metrics"]["auc"] <= sub["alternatives"][0]["metrics"]["auc"] + 1e-12
                   for a in sub["alternatives"])
    # Training is perfect on these well separated classes. A threshold sits at the edge of
    # its class on the training samples, so a few test samples may fall on the wrong side.
    assert mc["train"]["accuracy"] == 1.0 and mc["test"]["accuracy"] >= 0.8
    confusion = mc["test"]["confusion"]
    assert [sum(row) for row in confusion] == [8, 8, 8]
    assert sum(confusion[i][i] for i in range(3)) == round(mc["test"]["accuracy"] * 24)
    assert mc["test_source"] == "test"
    assert len(mc["predictions"]["train"]) == 60 and len(mc["predictions"]["test"]) == 24
    assert all(p["correct"] for p in mc["predictions"]["train"])
    assert sum(p["correct"] for p in mc["predictions"]["test"]) == round(mc["test"]["accuracy"] * 24)
    assert mc["k"] == len(mc["features"]) >= 3

    summary = json.loads((tmp_path / "summary.json").read_text())
    assert summary["multiclass"] is True and summary["best_fit"] == mc["test"]["accuracy"] and summary["best_k"] == mc["k"]


# ---------------------------------------------------------------------------
# Applying a multiclass model outside the engine
# ---------------------------------------------------------------------------

OVO = [(1, 0), (2, 0), (2, 1)]
OVA = [(0, None), (1, None), (2, None)]


class TestAggregation:
    def _one(self, margins, pairs, aggregation, priors=(1 / 3, 1 / 3, 1 / 3)):
        from app.services.prediction import aggregate_margins
        return aggregate_margins([[m] for m in margins], pairs, 3, aggregation, list(priors))[0]

    def test_the_class_with_most_votes_wins(self):
        # 1 beats 0, 2 beats 0, 1 beats 2: class 1 has two votes
        assert self._one([1.0, 1.0, -1.0], OVO, "vote") == 1
        assert self._one([1.0, 1.0, -1.0], OVO, "vote_tie_break") == 1

    def test_a_three_way_tie_goes_to_the_most_confident_votes(self):
        # 1 beats 0 (0.2), 0 beats 2 (3.0), 2 beats 1 (0.5): one vote each
        margins = [0.2, -3.0, 0.5]
        assert self._one(margins, OVO, "vote_tie_break") == 0
        # plain vote: the most frequent training class, then the lowest index
        assert self._one(margins, OVO, "vote", priors=(0.2, 0.5, 0.3)) == 1
        assert self._one(margins, OVO, "vote") == 0

    def test_maximization_sums_signed_margins_without_counting_votes(self):
        # class 1 wins both of its duels narrowly; class 2 loses one narrowly, wins one widely
        margins = [0.1, 5.0, -0.1]
        assert self._one(margins, OVO, "vote") == 1
        assert self._one(margins, OVO, "maximization") == 2

    def test_one_vs_all(self):
        assert self._one([-1.0, 2.0, -0.5], OVA, "vote_tie_break") == 1
        # two classes claim the sample: the more confident one
        assert self._one([0.4, 2.0, -0.5], OVA, "vote_tie_break") == 1
        # no class claims it: the least rejected one
        assert self._one([-1.0, -2.0, -0.2], OVA, "vote_tie_break") == 2
        assert self._one([-1.0, -2.0, -0.2], OVA, "vote", priors=(0.5, 0.3, 0.2)) == 0

    def test_metrics_ignore_unlabelled_samples(self):
        from app.services.prediction import multiclass_metrics
        m = multiclass_metrics([0, 1, 1, 2, 0], [0, 1, 2, 2, -1], 3)
        assert m["n"] == 4 and m["accuracy"] == 0.75
        assert m["confusion"] == [[1, 0, 0], [0, 1, 0], [0, 1, 1]]
        assert m["recall"] == [1.0, 1.0, 0.5] and m["precision"] == [1.0, 0.5, 1.0]
        assert m["balanced_accuracy"] == pytest.approx(2.5 / 3)
        assert m["macro_f1"] == pytest.approx((1 + 2 / 3 + 2 / 3) / 3)


def _write_noisy_split(folder: Path, name: str, n_per_class: int, rng: random.Random) -> tuple[str, str]:
    """Three overlapping classes on sparse data, so that the sub-models disagree."""
    samples, labels = [], []
    for c, label in enumerate(CLASSES):
        for i in range(n_per_class):
            samples.append(f"{name}_{label}_{i}")
            labels.append(c)
    lines = ["feature\t" + "\t".join(samples)]
    for f in range(40):
        marker_of = f % 3 if f < 18 else None
        row = []
        for c in labels:
            value = rng.lognormvariate(0.0, 1.0) * (2.2 if marker_of == c else 1.0)
            row.append("0" if rng.random() < 0.3 else f"{value:.5f}")
        lines.append(f"feature_{f}\t" + "\t".join(row))
    x_path, y_path = folder / f"X{name}.tsv", folder / f"Y{name}.tsv"
    x_path.write_text("\n".join(lines) + "\n")
    y_path.write_text("sample\tclass\n" + "".join(f"{s}\t{CLASSES[c]}\n" for s, c in zip(samples, labels)))
    return str(x_path), str(y_path)


def _run_real(tmp_path, general, multiclass, noisy=True, seed=11):
    rng = random.Random(seed)
    write = _write_noisy_split if noisy else _write_split
    x_train, y_train = write(tmp_path, "train", 30, rng)
    x_test, y_test = write(tmp_path, "test", 15, rng)
    cfg = RunConfig.model_validate({
        "general": {"task": "multiclass", "algo": "beam", "thread_number": 2, **general},
        "multiclass": multiclass,
        "beam": {"k_start": 1, "k_stop": 4, "max_nb_of_models": 300},
        "data": {"feature_minimal_prevalence_pct": 0, "feature_maximal_adj_pvalue": 1.0, "holdout_ratio": 0.0},
    }).model_dump()
    param_path = ml_engine.write_param_yaml(cfg, x_train, y_train, x_test, y_test, output_dir=str(tmp_path))
    results_path = tmp_path / "results.json"
    done = subprocess.run(
        [sys.executable, "-m", "app.services.worker", param_path, str(results_path)],
        capture_output=True, text=True, timeout=300, cwd=str(Path(__file__).resolve().parents[1]),
    )
    assert done.returncode == 0, done.stdout[-2000:] + done.stderr[-2000:]
    return json.loads(results_path.read_text()), x_test, y_test


@pytest.mark.parametrize("strategy", ["ovo", "ova"])
@pytest.mark.parametrize("aggregation", ["vote", "vote_tie_break", "maximization"])
@pytest.mark.parametrize("language,data_type", [
    ("bin,ter", "raw"), ("ter", "prev"), ("ter", "log"), ("ter", "zscore"), ("ratio", "raw"),
])
def test_python_predictions_equal_engine_predictions(tmp_path, strategy, aggregation, language, data_type):
    """The stored model, applied by the app, classifies every sample as the engine did."""
    gpredomicspy = pytest.importorskip("gpredomicspy")
    if not hasattr(gpredomicspy, "fit_multiclass"):
        pytest.skip("installed engine has no multiclass support")
    import pandas as pd
    from app.services.prediction import predict_multiclass

    results, x_test, y_test = _run_real(
        tmp_path, {"language": language, "data_type": data_type},
        {"strategy": strategy, "aggregation": aggregation},
    )
    mc = results["multiclass"]
    assert {s["metrics"]["data_type"] for s in mc["submodels"]} <= {"raw", "prevalence", "log", "zscore"}
    for name, x_path, y_path in (("test", x_test, y_test),
                                 ("train", x_test.replace("Xtest", "Xtrain"), y_test.replace("Ytest", "Ytrain"))):
        x = pd.read_csv(x_path, sep="\t", index_col=0)
        y = pd.read_csv(y_path, sep="\t", index_col=0).iloc[:, 0]
        out = predict_multiclass(results, x, y_labels=y, features_in_rows=True)
        engine = {p["name"]: p["predicted"] for p in mc["predictions"][name]}
        assert dict(zip(out["sample_names"], out["predicted_classes"])) == engine, name
        for key in ("accuracy", "balanced_accuracy", "macro_precision", "macro_recall", "macro_f1"):
            assert out["evaluation"][key] == pytest.approx(mc[name][key], abs=1e-6), (name, key)
        assert out["evaluation"]["confusion"] == mc[name]["confusion"]
    # The classes overlap: a test that only saw perfect predictions, or a single
    # predicted class, would prove little.
    assert mc["test"]["accuracy"] < 1.0
    assert len({p["predicted"] for p in mc["predictions"]["test"]}) > 1


def _stored_results():
    """A small multiclass results file, as the worker writes it."""
    def sub(index, positive, negative, features):
        return {
            "index": index, "positive": positive, "negative": negative,
            "positive_label": CLASSES[positive], "negative_label": CLASSES[negative],
            "margin_sd": 2.0, "metrics": {"language": "ternary", "data_type": "raw", "threshold": 0.0,
                                         "k": len(features)},
            "features": {str(i): c for i, c in features.items()},
            "named_features": {f"f{i}": c for i, c in features.items()},
            "train_auc": 0.9, "train_accuracy": 0.8, "test_auc": 0.7, "test_accuracy": 0.6,
        }
    confusion = [[2, 0, 0], [0, 1, 1], [0, 0, 2]]
    metrics = {"n": 6, "accuracy": 5 / 6, "balanced_accuracy": 0.8, "macro_precision": 0.8, "macro_recall": 0.8,
               "macro_f1": 0.8, "mean_submodel_auc": 0.9, "recall": [1.0, 0.5, 1.0],
               "precision": [1.0, 1.0, 2 / 3], "confusion": confusion}
    return {
        "task": "multiclass", "engine": "gpredomics", "feature_names": ["f0", "f1", "f2"],
        "sample_names": ["a"], "epsilon": 1e-5, "population": [], "generation_tracking": [],
        "multiclass": {
            "classes": CLASSES, "class_priors": [0.3, 0.3, 0.4], "strategy": "ovo",
            "aggregation": "vote_tie_break", "k": 3, "features": ["f0", "f1", "f2"],
            "train": metrics, "test": metrics, "test_source": "test",
            # class c is the one whose feature f<c> is the largest
            "submodels": [sub(0, 1, 0, {1: 1, 0: -1}), sub(1, 2, 0, {2: 1, 0: -1}), sub(2, 2, 1, {2: 1, 1: -1})],
            "predictions": {
                "train": [{"name": "a", "real": 0, "real_label": "adenoma", "predicted": 0,
                           "predicted_label": "adenoma", "correct": True}],
                "test": [{"name": "b", "real": 1, "real_label": "cancer", "predicted": 2,
                          "predicted_label": "control", "correct": False},
                         {"name": "c", "real": None, "real_label": None, "predicted": 1,
                          "predicted_label": "cancer", "correct": None}],
            },
        },
    }


class TestStoredModel:
    def test_predicts_names_and_scores_labels_given_as_names(self):
        import pandas as pd
        from app.services.prediction import predict_multiclass

        x = pd.DataFrame({"f0": [5, 1, 1, 1], "f1": [1, 5, 1, 1], "f2": [1, 1, 5, 9]},
                         index=["s0", "s1", "s2", "s3"])
        y = pd.Series({"s0": "adenoma", "s1": "cancer", "s2": "cancer", "s3": "other", "zz": "control"})
        out = predict_multiclass(_stored_results(), x, y_labels=y, features_in_rows=False)
        assert out["task"] == "multiclass" and out["classes"] == CLASSES
        assert out["predicted_labels"] == ["adenoma", "cancer", "control", "control"]
        assert out["predicted_classes"] == [0, 1, 2, 2]
        ev = out["evaluation"]
        assert ev["n_evaluated"] == 3 and ev["accuracy"] == pytest.approx(2 / 3, abs=1e-6)
        assert ev["n_labels_unmatched"] == 1         # zz is not in the data
        assert ev["n_labels_unknown"] == 1           # "other" is not a class of the model
        assert ev["confusion"] == [[1, 0, 0], [0, 1, 1], [0, 0, 0]]
        assert out["real_labels"] == ["adenoma", "cancer", "cancer", "other"]

    def test_numeric_class_names_survive_a_numeric_label_column(self):
        import pandas as pd
        from app.services.prediction import predict_multiclass

        results = _stored_results()
        results["multiclass"]["classes"] = ["0", "1", "2"]
        x = pd.DataFrame({"f0": [5, 1], "f1": [1, 5], "f2": [1, 1]}, index=["s0", "s1"])
        out = predict_multiclass(results, x, y_labels=pd.Series({"s0": 0.0, "s1": 1.0}), features_in_rows=False)
        assert out["evaluation"]["n_evaluated"] == 2 and out["evaluation"]["accuracy"] == 1.0

    def test_missing_features_are_reported_and_data_without_any_is_refused(self):
        import pandas as pd
        from app.services.prediction import UnsupportedModelError, predict_multiclass

        out = predict_multiclass(_stored_results(), pd.DataFrame({"f0": [5.0], "f1": [1.0]}, index=["s"]),
                                 features_in_rows=False)
        assert out["missing_features"] == ["f2"] and set(out["matched_features"]) == {"f0", "f1"}
        with pytest.raises(UnsupportedModelError, match="None of the model's features"):
            predict_multiclass(_stored_results(), pd.DataFrame({"zz": [1.0]}, index=["s"]), features_in_rows=False)
        with pytest.raises(UnsupportedModelError, match="no multiclass model"):
            predict_multiclass({"multiclass": {}}, pd.DataFrame({"f0": [1.0]}), features_in_rows=False)


class TestEndpointsOnAMulticlassJob:
    async def _job(self, auth_client, db_session):
        from sqlalchemy import text
        from app.services import storage
        from tests.test_api import _create_project_with_datasets, _run_mock_analysis

        pid, x_id, y_id = await _create_project_with_datasets(auth_client)
        job_id = await _run_mock_analysis(auth_client, pid, x_id, y_id)
        storage.save_job_result(pid, job_id, _stored_results())
        await db_session.execute(text("UPDATE jobs SET status = 'completed' WHERE id = :jid"), {"jid": job_id})
        await db_session.commit()
        return pid, job_id

    @pytest.mark.asyncio
    async def test_validate_on_new_data(self, auth_client, db_session):  # noqa: F811
        pid, job_id = await self._job(auth_client, db_session)
        x = b"feature\ts0\ts1\ts2\nf0\t5\t1\t1\nf1\t1\t5\t1\nf2\t1\t1\t5\n"
        y = b"sample\tclass\ns0\tadenoma\ns1\tcancer\ns2\tcancer\n"
        resp = await auth_client.post(
            f"/api/analysis/{pid}/jobs/{job_id}/validate",
            files={"x_file": ("X.tsv", x, "text/plain"), "y_file": ("y.tsv", y, "text/plain")},
            data={"features_in_rows": "true"},
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["task"] == "multiclass"
        assert body["predicted_labels"] == ["adenoma", "cancer", "control"]
        assert body["evaluation"]["n_evaluated"] == 3
        assert body["evaluation"]["confusion"] == [[1, 0, 0], [0, 1, 1], [0, 0, 0]]

    @pytest.mark.asyncio
    async def test_predict_api_returns_class_names(self, auth_client, db_session):  # noqa: F811
        pid, job_id = await self._job(auth_client, db_session)
        resp = await auth_client.post(f"/api/predict/{job_id}", json={
            "features": {"f0": [5, 1], "f1": [1, 1], "f2": [1, 5]}, "sample_names": ["a", "b"],
        })
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["predicted_labels"] == ["adenoma", "control"] and body["predicted_classes"] == [0, 2]
        assert body["classes"] == CLASSES
        assert "scores" not in body and "threshold" not in body

    @pytest.mark.asyncio
    async def test_csv_exports(self, auth_client, db_session):  # noqa: F811
        import csv
        import io

        pid, job_id = await self._job(auth_client, db_session)

        async def rows(section):
            resp = await auth_client.get(f"/api/export/{pid}/jobs/{job_id}/csv", params={"section": section})
            assert resp.status_code == 200, resp.text
            return list(csv.reader(io.StringIO(resp.text)))

        summary = await rows("multiclass_summary")
        assert ["Strategy", "ovo"] in summary and ["Metric", "train", "test"] in summary
        assert ["True class", *CLASSES, "Recall"] in summary
        assert ["cancer", "0", "1", "1", "0.5"] in summary

        models = await rows("multiclass_models")
        assert models[0][:2] == ["Positive class", "Negative class"] and len(models) == 4
        assert models[1][:2] == ["cancer", "adenoma"] and models[1][-1] == "f1 - f0"

        predictions = await rows("multiclass_predictions")
        assert predictions[0] == ["Sample", "Set", "Real Class", "Predicted Class", "Correct"]
        assert ["b", "test", "cancer", "control", "False"] in predictions
        assert ["c", "test", "", "cancer", ""] in predictions      # unlabelled sample

        # sections of a two-class job do not exist here, and the other way round
        resp = await auth_client.get(f"/api/export/{pid}/jobs/{job_id}/csv", params={"section": "best_model"})
        assert resp.status_code == 404


def test_real_job_with_cross_validation_and_sharing(tmp_path):
    gpredomicspy = pytest.importorskip("gpredomicspy")
    if not hasattr(gpredomicspy, "fit_multiclass"):
        pytest.skip("installed engine has no multiclass support")
    import pandas as pd
    from app.services.prediction import predict_multiclass

    results, x_test, y_test = _run_real(
        tmp_path, {"language": "bin,ter", "data_type": "raw", "cv": True},
        {"strategy": "ovo", "sharing": "fully_constrained"},
    )
    mc = results["multiclass"]
    assert mc["sharing"] == "fully_constrained"
    # every two-class model uses the same variables, the ones listed as shared
    assert mc["core_features"] and mc["core_features"] == mc["features"]
    for sub in mc["submodels"]:
        assert sorted(sub["named_features"]) == sorted(mc["core_features"])

    cv = mc["cv"]
    assert results["fold_count"] == len(cv["folds"]) == 5
    assert sum(f["valid"]["n"] for f in cv["folds"]) == 90
    assert all(f["k"] == len(f["features"]) > 0 for f in cv["folds"])
    mean = sum(f["valid"]["accuracy"] for f in cv["folds"]) / 5
    assert cv["accuracy"]["mean"] == pytest.approx(mean)

    # a model rebuilt under a sharing regime is applied by the app as by the engine
    x = pd.read_csv(x_test, sep="\t", index_col=0)
    out = predict_multiclass(results, x, features_in_rows=True)
    assert dict(zip(out["sample_names"], out["predicted_classes"])) == {
        p["name"]: p["predicted"] for p in mc["predictions"]["test"]
    }


class TestReports:
    def _results(self, cv=True):
        results = _stored_results()
        mc = results["multiclass"]
        mc["sharing"], mc["core_features"] = "semi_constrained", ["f0"]
        if cv:
            fold = {"train": {"n": 4, "accuracy": 1.0},
                    "valid": {"n": 2, "accuracy": 0.5, "balanced_accuracy": 0.5, "macro_f1": 0.4},
                    "k": 2, "features": ["f0", "f1"]}
            mc["cv"] = {"folds": [fold, fold, fold],
                        **{k: {"mean": 0.5, "sd": 0.0} for k in
                           ("accuracy", "balanced_accuracy", "macro_f1", "train_accuracy")}}
        return results

    def test_html_report_is_self_contained_and_complete(self):
        from app.services import multiclass_report

        text = multiclass_report.report_html("job123456789abc", "CRC <stages>", self._results(), {"general": {"algo": "ga"}})
        assert text.startswith("<!DOCTYPE html>") and "<script" not in text and "http" not in text
        assert "CRC &lt;stages&gt;" in text                      # names are escaped
        for expected in ("3 classes (adenoma, cancer, control)", "one-vs-one", "semi-constrained",
                         "Cross-validation (3 folds)", "Confusion matrix — test samples",
                         "Confusion matrix — training samples", "Shared variables (1)",
                         "cancer from adenoma", "f1 - f0 ≥ 0", "Misclassified samples (1 of 1, test samples)"):
            assert expected in text, expected

    def test_html_report_without_test_data_says_the_numbers_are_optimistic(self):
        from app.services import multiclass_report

        results = self._results(cv=False)
        results["multiclass"]["test"] = None
        results["multiclass"]["predictions"].pop("test")
        text = multiclass_report.report_html("j", "job", results)
        assert "optimistic" in text and "Cross-validation" not in text
        assert "Confusion matrix — test samples" not in text
        assert "Every sample is classified correctly." in text

    def test_pdf_report(self):
        from app.services import multiclass_report

        pdf = multiclass_report.report_pdf("job123456789abc", "CRC stages", self._results())
        assert pdf[:5] == b"%PDF-" and len(pdf) > 2000

    def test_notebook_parameters_are_valid_and_point_to_the_readers_files(self):
        from app.services import multiclass_report

        param = {"general": {"task": "multiclass", "algo": "beam", "save_exp": "/srv/job/experiment.bin"},
                 "data": {"X": "/srv/secret/X.tsv", "y": "/srv/secret/y.tsv", "Xtest": "", "ytest": "",
                          "classes": CLASSES},
                 "multiclass": {"strategy": "ovo"}, "voting": {}}
        nb = multiclass_report.python_notebook("job123456789abc", "CRC stages", self._results(), param)
        code = ["".join(c["source"]) for c in nb["cells"] if c["cell_type"] == "code"]
        assert nb["nbformat"] == 4 and any("fit_multiclass" in c for c in code)
        assert "/srv/" not in json.dumps(nb)                    # no server path leaks into the notebook
        scope = {"X_PATH": "my X.tsv", "Y_PATH": "my y.tsv", "X_TEST_PATH": "", "Y_TEST_PATH": ""}
        parameters = next(c for c in code if c.startswith("PARAMETERS"))
        exec(parameters.split("param_path")[0], scope)        # noqa: S102 - the notebook's own cell
        written = yaml.safe_load(scope["PARAMETERS"])
        assert written["data"]["X"] == "my X.tsv" and written["data"]["Xtest"] == ""
        assert written["data"]["classes"] == CLASSES and written["voting"] == {}
        assert "save_exp" not in written["general"]


class TestReportEndpoints(TestEndpointsOnAMulticlassJob):
    @pytest.mark.asyncio
    async def test_report_pdf_and_notebook(self, auth_client, db_session):  # noqa: F811
        pid, job_id = await self._job(auth_client, db_session)
        base = f"/api/export/{pid}/jobs/{job_id}"

        resp = await auth_client.get(f"{base}/report")
        assert resp.status_code == 200 and "Two-class models" in resp.text

        resp = await auth_client.get(f"{base}/pdf")
        assert resp.status_code == 200 and resp.content[:5] == b"%PDF-"

        resp = await auth_client.get(f"{base}/notebook", params={"lang": "python"})
        assert resp.status_code == 200, resp.text
        assert any("fit_multiclass" in "".join(c["source"]) for c in resp.json()["cells"])

        resp = await auth_client.get(f"{base}/notebook", params={"lang": "r"})
        assert resp.status_code == 400 and "Python notebook only" in resp.text


def test_the_notebook_of_a_real_job_runs(tmp_path):
    gpredomicspy = pytest.importorskip("gpredomicspy")
    if not hasattr(gpredomicspy, "fit_multiclass"):
        pytest.skip("installed engine has no multiclass support")
    from app.services import multiclass_report

    results, x_test, y_test = _run_real(tmp_path, {"language": "bin,ter", "data_type": "raw"},
                                        {"strategy": "ovo"}, noisy=False)
    param = yaml.safe_load((tmp_path / "param.yaml").read_text())
    nb = multiclass_report.python_notebook("job123456789abc", "real", results, param)
    scope: dict = {}
    for cell in nb["cells"]:
        source = "".join(cell["source"])
        if cell["cell_type"] != "code" or source.startswith("#"):
            continue
        if source.startswith("X_PATH"):
            source = (f'X_PATH = {x_test.replace("Xtest", "Xtrain")!r}\nY_PATH = {y_test.replace("Ytest", "Ytrain")!r}\n'
                      f'X_TEST_PATH = {x_test!r}\nY_TEST_PATH = {y_test!r}')
        exec(source, scope)                                     # noqa: S102 - the notebook's own cells
    again = scope["experiment"]
    assert again.classes() == results["multiclass"]["classes"]
    assert dict(again.test_metrics())["confusion"] == results["multiclass"]["test"]["confusion"]


class TestAutomaticTask:
    """``general.task = "auto"`` (Simple mode): the label file decides."""

    def _resolved(self, tmp_path, labels, monkeypatch, general=None, supported=True):
        monkeypatch.setattr(ml_engine, "supports_multiclass", lambda: supported)
        cfg = {"general": {"task": "auto", **(general or {})}}
        ml_engine.resolve_task(cfg, _write_labels(tmp_path / "y.tsv", labels))
        return cfg["general"]["task"]

    def test_three_named_classes_make_a_multiclass_run(self, tmp_path, monkeypatch):
        assert self._resolved(tmp_path, ["control", "cancer", "adenoma", "cancer"], monkeypatch) == "multiclass"
        assert self._resolved(tmp_path, ["1", "2", "3", "4"], monkeypatch) == "multiclass"

    def test_two_classes_stay_a_two_class_run(self, tmp_path, monkeypatch):
        assert self._resolved(tmp_path, ["0", "1", "1"], monkeypatch) is None
        assert self._resolved(tmp_path, ["sick", "healthy"], monkeypatch) is None

    def test_labels_0_1_2_stay_two_classes_with_unknown_samples(self, tmp_path, monkeypatch):
        assert self._resolved(tmp_path, ["0", "1", "2", "1"], monkeypatch) is None

    def test_a_continuous_target_or_an_old_engine_is_never_multiclass(self, tmp_path, monkeypatch):
        labels = ["a", "b", "c"]
        assert self._resolved(tmp_path, labels, monkeypatch, general={"fit": "spearman"}) is None
        assert self._resolved(tmp_path, labels, monkeypatch, supported=False) is None
        assert self._resolved(tmp_path, [f"{i / 7:.3f}" for i in range(40)], monkeypatch) is None

    def test_an_explicit_choice_is_left_alone(self, tmp_path):
        cfg = {"general": {"task": "binary"}}
        ml_engine.resolve_task(cfg, _write_labels(tmp_path / "y.tsv", ["a", "b", "c"]))
        assert cfg["general"]["task"] == "binary"

    def test_auto_never_reaches_the_parameter_file(self, tmp_path):
        y_path = _write_labels(tmp_path / "y.tsv", ["0", "1"])
        path = ml_engine.write_param_yaml({"general": {"task": "auto"}}, "X.tsv", y_path, output_dir=str(tmp_path))
        with open(path) as f:
            assert "task" not in yaml.safe_load(f)["general"]

    @pytest.mark.asyncio
    async def test_run_endpoint_stores_the_resolved_task(self, auth_client, monkeypatch):  # noqa: F811
        from unittest.mock import patch

        monkeypatch.setattr(ml_engine, "supports_multiclass", lambda: True)
        create = await auth_client.post("/api/projects/", params={"name": "auto_task"})
        pid = create.json()["project_id"]
        await auth_client.post(f"/api/projects/{pid}/datasets", files={
            "file": ("X.tsv", b"id\ts1\ts2\ts3\nf1\t0.1\t0.2\t0.3\nf2\t0.3\t0.4\t0.1\n", "text/plain")})
        await auth_client.post(f"/api/projects/{pid}/datasets", files={
            "file": ("y.tsv", b"id\tclass\ns1\ta\ns2\tb\ns3\tc\n", "text/plain")})
        files = [d["files"][0]["id"] for d in (await auth_client.get(f"/api/projects/{pid}")).json()["datasets"]]
        with patch("app.services.engine.HAS_ENGINE", False):
            resp = await auth_client.post(f"/api/analysis/{pid}/run", json={"general": {"task": "auto"}},
                                          params={"x_file_id": files[0], "y_file_id": files[1]})
        assert resp.status_code == 200, resp.text
        config = (await auth_client.get(f"/api/analysis/{pid}/jobs/{resp.json()['job_id']}/config")).json()
        assert json.dumps(config).count('"task": "multiclass"') == 1


def test_a_sub_problem_without_model_fails_with_advice_not_a_trace(tmp_path, monkeypatch, capsys):
    import types

    class _Param:
        def load(self, path):
            pass

    def _fit(param):
        raise BaseException("No model was produced for the sub-problem adenoma vs cancer")

    fake = types.SimpleNamespace(fit_multiclass=_fit, Param=_Param, init_logger=lambda level: None)
    monkeypatch.setitem(sys.modules, "gpredomicspy", fake)
    with pytest.raises(SystemExit) as exit_info:
        worker._run_multiclass_worker("param.yaml", {"general": {"task": "multiclass"}}, str(tmp_path / "r.json"))
    assert exit_info.value.code == 1
    out = capsys.readouterr().out
    assert "[error] No model was produced for the sub-problem adenoma vs cancer" in out
    assert "relax the feature selection" in out
    assert not (tmp_path / "r.json").exists()
