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

    @pytest.mark.parametrize("section,value", [
        ({"general": {"task": "ordinal"}}, "task"),
        ({"multiclass": {"strategy": "pairs"}}, "strategy"),
        ({"multiclass": {"aggregation": "mean"}}, "aggregation"),
    ])
    def test_unknown_values_are_refused(self, section, value):
        with pytest.raises(ValidationError, match=value):
            RunConfig.model_validate(section)

    @pytest.mark.parametrize("extra,message", [
        ({"general": {"task": "multiclass", "cv": True}}, "Cross-validation"),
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
        assert param["multiclass"] == {"strategy": "ova", "aggregation": "vote_tie_break"}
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
    async def test_multiclass_with_cv_is_refused(self, auth_client):  # noqa: F811
        from tests.test_api import _create_project_with_datasets

        pid, x_id, y_id = await _create_project_with_datasets(auth_client)
        resp = await auth_client.post(f"/api/analysis/{pid}/run",
                                      json={"general": {"task": "multiclass", "cv": True}},
                                      params={"x_file_id": x_id, "y_file_id": y_id})
        assert resp.status_code == 422
        assert "Cross-validation" in resp.text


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
