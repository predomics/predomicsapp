"""Reports of a multiclass job: self-contained HTML, PDF and a Python notebook.

A multiclass job has no single best model: the reports describe the combined
classifier (metrics, confusion matrices), its cross-validation when there is one,
the two-class models it is made of and the samples it gets wrong.
"""

from __future__ import annotations

import html
import io
from datetime import datetime

import yaml

from .model_format import format_model_formula

METRICS = [
    ("n", "Samples", 0),
    ("accuracy", "Accuracy", 3),
    ("balanced_accuracy", "Balanced accuracy", 3),
    ("macro_precision", "Macro precision", 3),
    ("macro_recall", "Macro recall", 3),
    ("macro_f1", "Macro F1", 3),
    ("mean_submodel_auc", "Mean AUC of the two-class models", 3),
]
STRATEGY = {"ovo": "one-vs-one (one model per pair of classes)",
            "ova": "one-vs-all (one model per class against the others)"}
AGGREGATION = {"vote": "vote, ties to the most frequent class",
               "vote_tie_break": "vote, ties to the most confident votes",
               "maximization": "largest summed confidence"}
SHARING = {"unconstrained": "unconstrained", "semi_constrained": "semi-constrained (shared core)",
           "fully_constrained": "fully constrained (one panel)"}
MAX_ERRORS = 60


def _num(value, decimals=3) -> str:
    if value is None:
        return "—"
    if isinstance(value, bool):
        return str(value)
    if isinstance(value, int) or decimals == 0:
        return str(int(value))
    if isinstance(value, float):
        return f"{value:.{decimals}f}"
    return str(value)


def _sets(mc: dict) -> list[tuple[str, dict]]:
    """The sample sets the model was scored on, with their display name."""
    out = [("Training", mc["train"])] if mc.get("train") else []
    if mc.get("test"):
        out.append(("Holdout" if mc.get("test_source") == "holdout" else "Test", mc["test"]))
    return out


def _problem(sub: dict) -> str:
    negative = sub.get("negative_label")
    return f"{sub.get('positive_label')} from {negative if negative is not None else 'the other classes'}"


def _errors(mc: dict) -> tuple[str, list[dict], int]:
    """(set name, misclassified samples, scored samples) on the test samples if any."""
    predictions = mc.get("predictions") or {}
    name = "test" if predictions.get("test") else "train"
    scored = [p for p in predictions.get(name, []) if p.get("correct") is not None]
    return name, [p for p in scored if p.get("correct") is False], len(scored)


def _general(config: dict | None) -> dict:
    general = (config or {}).get("general") or {}
    return {k: (v.value if hasattr(v, "value") else v) for k, v in general.items()}


# ---------------------------------------------------------------------------
# HTML
# ---------------------------------------------------------------------------

_CSS = """
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#1a1a2e;
     max-width:1000px;margin:2rem auto;padding:0 1.5rem;line-height:1.45}
h1{font-size:1.5rem;margin-bottom:.2rem} h2{font-size:1.1rem;margin-top:2rem;border-bottom:1px solid #ddd;padding-bottom:.3rem}
p.meta,p.note{color:#666;font-size:.85rem} table{border-collapse:collapse;font-size:.85rem;margin:.5rem 0 1rem}
th,td{padding:.35rem .7rem;border-bottom:1px solid #e5e5e5;text-align:left;vertical-align:top}
thead th{background:#f5f5f7;color:#555} td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
td.diag{font-weight:700} code{font-size:.8rem;overflow-wrap:anywhere}
.facts{display:flex;flex-wrap:wrap;gap:.75rem 2.5rem;margin:1rem 0}
.fact strong{display:block;font-size:1.5rem} .fact span{color:#666;font-size:.82rem}
"""


def _confusion_html(classes: list[str], metrics: dict) -> str:
    e = html.escape
    rows = []
    for t, row in enumerate(metrics.get("confusion", [])):
        total = sum(row) or 1
        cells = "".join(
            f'<td class="num{" diag" if t == p else ""}" '
            f'style="background:rgba(31,111,235,{0.08 + 0.42 * count / total if count else 0:.3f})">{count}</td>'
            for p, count in enumerate(row)
        )
        rows.append(f"<tr><th>{e(classes[t])}</th>{cells}<td class=\"num\">{_num(metrics['recall'][t])}</td></tr>")
    precision = "".join(f'<td class="num">{_num(v)}</td>' for v in metrics.get("precision", []))
    head = "".join(f'<th class="num">{e(c)}</th>' for c in classes)
    return (
        f"<table><thead><tr><th>True class</th>{head}<th class=\"num\">Recall</th></tr></thead>"
        f"<tbody>{''.join(rows)}<tr><th>Precision</th>{precision}<td></td></tr></tbody></table>"
    )


def report_html(job_id: str, job_name: str, results: dict, config: dict | None = None) -> str:
    """A self-contained HTML report of a multiclass job (no script, no external file)."""
    e = html.escape
    mc = results.get("multiclass") or {}
    classes = [str(c) for c in mc.get("classes", [])]
    feature_names = results.get("feature_names", [])
    sets = _sets(mc)
    scored_name, scored = sets[-1] if sets else ("Training", {})
    general = _general(config)

    parts = [
        "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">",
        f"<title>Predomics multiclass report — {e(job_name)}</title><style>{_CSS}</style></head><body>",
        f"<h1>Multiclass report — {e(job_name)}</h1>",
        f"<p class=\"meta\">Job {e(job_id[:12])} · generated {datetime.now().strftime('%Y-%m-%d %H:%M')} · "
        f"engine {e(str(results.get('engine', 'gpredomics')))}</p>",
        f"<p>{len(classes)} classes ({e(', '.join(classes))}), separated by {len(mc.get('submodels', []))} "
        f"two-class models. Decomposition: {e(STRATEGY.get(mc.get('strategy'), str(mc.get('strategy'))))}. "
        f"Aggregation: {e(AGGREGATION.get(mc.get('aggregation'), str(mc.get('aggregation'))))}. "
        f"Variable sharing: {e(SHARING.get(mc.get('sharing', 'unconstrained'), str(mc.get('sharing'))))}.</p>",
        "<div class=\"facts\">",
        f"<div class=\"fact\"><strong>{_num(scored.get('accuracy'))}</strong><span>Accuracy ({scored_name.lower()})</span></div>",
        f"<div class=\"fact\"><strong>{_num(scored.get('balanced_accuracy'))}</strong><span>Balanced accuracy</span></div>",
        f"<div class=\"fact\"><strong>{_num(scored.get('macro_f1'))}</strong><span>Macro F1</span></div>",
        f"<div class=\"fact\"><strong>{_num(mc.get('k'), 0)}</strong><span>Features, all models together</span></div>",
        "</div>",
    ]
    if len(sets) < 2:
        parts.append("<p class=\"note\">No test data: the numbers above are measured on the training samples "
                     "and are optimistic.</p>")

    parts.append("<h2>Settings</h2><table><tbody>")
    for label, key in (("Algorithm", "algo"), ("Languages", "language"), ("Data types", "data_type"),
                       ("Fit function", "fit"), ("Seed", "seed")):
        if general.get(key) is not None:
            parts.append(f"<tr><th>{label}</th><td>{e(str(general[key]))}</td></tr>")
    parts.append(f"<tr><th>Features in the data</th><td>{len(feature_names)}</td></tr>")
    parts.append(f"<tr><th>Execution time</th><td>{_num(results.get('execution_time'), 1)} s</td></tr>")
    parts.append("</tbody></table>")

    parts.append("<h2>Performance</h2><table><thead><tr><th>Metric</th>"
                 + "".join(f'<th class="num">{name}</th>' for name, _ in sets) + "</tr></thead><tbody>")
    for key, label, decimals in METRICS:
        parts.append(f"<tr><th>{label}</th>"
                     + "".join(f'<td class="num">{_num(m.get(key), decimals)}</td>' for _, m in sets) + "</tr>")
    parts.append("</tbody></table>")

    cv = mc.get("cv")
    if cv:
        parts.append(f"<h2>Cross-validation ({len(cv['folds'])} folds)</h2>"
                     "<p class=\"note\">The whole procedure was repeated on each training part and scored on the "
                     "samples left out.</p><table><thead><tr><th>Fold</th><th class=\"num\">Samples left out</th>"
                     "<th class=\"num\">Accuracy</th><th class=\"num\">Balanced accuracy</th><th class=\"num\">Macro F1</th>"
                     "<th class=\"num\">Training accuracy</th><th class=\"num\">Features</th></tr></thead><tbody>")
        for i, fold in enumerate(cv["folds"], 1):
            v = fold["valid"]
            parts.append(f"<tr><th>{i}</th><td class=\"num\">{_num(v.get('n'), 0)}</td>"
                         f"<td class=\"num\">{_num(v.get('accuracy'))}</td><td class=\"num\">{_num(v.get('balanced_accuracy'))}</td>"
                         f"<td class=\"num\">{_num(v.get('macro_f1'))}</td><td class=\"num\">{_num(fold['train'].get('accuracy'))}</td>"
                         f"<td class=\"num\">{_num(fold.get('k'), 0)}</td></tr>")
        parts.append("<tr><th>Mean ± sd</th><td></td>" + "".join(
            f"<td class=\"num\">{_num(cv[key]['mean'])} ± {_num(cv[key]['sd'])}</td>"
            for key in ("accuracy", "balanced_accuracy", "macro_f1", "train_accuracy")) + "<td></td></tr>")
        parts.append("</tbody></table>")

    for name, metrics in reversed(sets):
        parts.append(f"<h2>Confusion matrix — {name.lower()} samples</h2>"
                     "<p class=\"note\">Rows: true class. Columns: predicted class.</p>")
        parts.append(_confusion_html(classes, metrics))

    if mc.get("core_features") and mc.get("sharing", "unconstrained") != "unconstrained":
        parts.append(f"<h2>Shared variables ({len(mc['core_features'])})</h2>"
                     "<p class=\"note\">Used by every two-class model, with the sign of their association in each "
                     f"two-class problem.</p><p>{e(', '.join(mc['core_features']))}</p>")

    has_test = bool(mc.get("test"))
    parts.append("<h2>Two-class models</h2><p class=\"note\">At or above its threshold a model answers the first "
                 "class, below it the second. AUC is measured on the samples of its own two classes.</p>"
                 "<table><thead><tr><th>Separates</th><th>Model</th><th class=\"num\">k</th>"
                 "<th class=\"num\">Training AUC</th>"
                 + ("<th class=\"num\">Test AUC</th>" if has_test else "") + "</tr></thead><tbody>")
    for sub in mc.get("submodels", []):
        m = sub.get("metrics", {})
        formula = format_model_formula(sub, feature_names, with_threshold=True)
        parts.append(f"<tr><th>{e(_problem(sub))}</th><td><code>{e(formula)}</code><br>"
                     f"<span class=\"note\">{e(str(m.get('language')))} · {e(str(m.get('data_type')))}</span></td>"
                     f"<td class=\"num\">{_num(m.get('k'), 0)}</td><td class=\"num\">{_num(sub.get('train_auc'))}</td>"
                     + (f"<td class=\"num\">{_num(sub.get('test_auc'))}</td>" if has_test else "") + "</tr>")
    parts.append("</tbody></table>")

    name, errors, n_scored = _errors(mc)
    parts.append(f"<h2>Misclassified samples ({len(errors)} of {n_scored}, {name} samples)</h2>")
    if errors:
        parts.append("<table><thead><tr><th>Sample</th><th>True class</th><th>Predicted</th></tr></thead><tbody>")
        for p in errors[:MAX_ERRORS]:
            parts.append(f"<tr><th>{e(str(p.get('name')))}</th><td>{e(str(p.get('real_label')))}</td>"
                         f"<td>{e(str(p.get('predicted_label')))}</td></tr>")
        parts.append("</tbody></table>")
        if len(errors) > MAX_ERRORS:
            parts.append(f"<p class=\"note\">{len(errors) - MAX_ERRORS} more in the predictions CSV export.</p>")
    else:
        parts.append("<p>Every sample is classified correctly.</p>")

    parts.append("</body></html>")
    return "\n".join(parts)


# ---------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------

def _ascii(text: str) -> str:
    """Formula in plain ASCII: the standard PDF fonts lack the OR sign and superscripts."""
    return (text.replace(" \u2228 ", " OR ").replace("\u2070", "").replace("\u03b5", "eps")
            .replace(" \u2265 ", " >= "))


def report_pdf(job_id: str, job_name: str, results: dict, config: dict | None = None) -> bytes:
    """A PDF report of a multiclass job."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table

    from .pdf_report import _esc, _table_style

    mc = results.get("multiclass") or {}
    classes = [str(c) for c in mc.get("classes", [])]
    feature_names = results.get("feature_names", [])
    sets = _sets(mc)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm,
                            topMargin=20 * mm, bottomMargin=20 * mm)
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle("SectionTitle", parent=styles["Heading2"], spaceAfter=8, spaceBefore=16,
                              textColor=colors.HexColor("#0088CC")))
    styles.add(ParagraphStyle("SmallText", parent=styles["Normal"], fontSize=8, textColor=colors.grey))
    styles.add(ParagraphStyle("Cell", parent=styles["Normal"], fontSize=8, leading=10))

    def table(rows, widths=None):
        t = Table(rows, colWidths=widths, repeatRows=1)
        t.setStyle(_table_style())
        return t

    story = [
        Paragraph("Predomics Multiclass Report", styles["Title"]),
        Paragraph(f"Job: {_esc(job_name)} &bull; ID: {job_id[:12]} &bull; "
                  f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}", styles["SmallText"]),
        Spacer(1, 12),
        Paragraph(
            f"{len(classes)} classes ({_esc(', '.join(classes))}), separated by {len(mc.get('submodels', []))} "
            f"two-class models. Decomposition: {STRATEGY.get(mc.get('strategy'), mc.get('strategy'))}. "
            f"Aggregation: {AGGREGATION.get(mc.get('aggregation'), mc.get('aggregation'))}. "
            f"Variable sharing: {SHARING.get(mc.get('sharing', 'unconstrained'), mc.get('sharing'))}. "
            f"Features used, all models together: {mc.get('k', '—')}.",
            styles["Normal"]),
        Paragraph("Performance", styles["SectionTitle"]),
        table([["Metric"] + [name for name, _ in sets]]
              + [[label] + [_num(m.get(key), decimals) for _, m in sets] for key, label, decimals in METRICS]),
    ]
    if len(sets) < 2:
        story.append(Paragraph("No test data: these numbers are measured on the training samples and are "
                               "optimistic.", styles["SmallText"]))

    cv = mc.get("cv")
    if cv:
        story.append(Paragraph(f"Cross-validation ({len(cv['folds'])} folds)", styles["SectionTitle"]))
        rows = [["Fold", "Left out", "Accuracy", "Balanced acc.", "Macro F1", "Train acc.", "Features"]]
        for i, fold in enumerate(cv["folds"], 1):
            v = fold["valid"]
            rows.append([str(i), _num(v.get("n"), 0), _num(v.get("accuracy")), _num(v.get("balanced_accuracy")),
                         _num(v.get("macro_f1")), _num(fold["train"].get("accuracy")), _num(fold.get("k"), 0)])
        rows.append(["Mean ± sd", ""] + [f"{_num(cv[key]['mean'])} ± {_num(cv[key]['sd'])}" for key in
                                           ("accuracy", "balanced_accuracy", "macro_f1", "train_accuracy")] + [""])
        story.append(table(rows))

    for name, metrics in reversed(sets):
        story.append(Paragraph(f"Confusion matrix — {name.lower()} samples (rows: true class)",
                               styles["SectionTitle"]))
        rows = [["True class"] + classes + ["Recall"]]
        for t, row in enumerate(metrics.get("confusion", [])):
            rows.append([classes[t]] + [str(v) for v in row] + [_num(metrics["recall"][t])])
        rows.append(["Precision"] + [_num(v) for v in metrics.get("precision", [])] + [""])
        story.append(table(rows))

    if mc.get("core_features") and mc.get("sharing", "unconstrained") != "unconstrained":
        story.append(Paragraph(f"Shared variables ({len(mc['core_features'])})", styles["SectionTitle"]))
        story.append(Paragraph(_esc(", ".join(mc["core_features"])), styles["Cell"]))

    story.append(Paragraph("Two-class models", styles["SectionTitle"]))
    has_test = bool(mc.get("test"))
    rows = [["Separates", "Model", "k", "Train AUC"] + (["Test AUC"] if has_test else [])]
    for sub in mc.get("submodels", []):
        m = sub.get("metrics", {})
        formula = _ascii(format_model_formula(sub, feature_names, with_threshold=True))
        rows.append([Paragraph(_esc(_problem(sub)), styles["Cell"]),
                     Paragraph(_esc(formula) + f"<br/>({_esc(str(m.get('language')))}, {_esc(str(m.get('data_type')))})",
                               styles["Cell"]),
                     _num(m.get("k"), 0), _num(sub.get("train_auc"))]
                    + ([_num(sub.get("test_auc"))] if has_test else []))
    widths = [32 * mm, (88 if has_test else 106) * mm, 10 * mm, 20 * mm] + ([18 * mm] if has_test else [])
    story.append(table(rows, widths))

    name, errors, n_scored = _errors(mc)
    story.append(Paragraph(f"Misclassified samples ({len(errors)} of {n_scored}, {name} samples)",
                           styles["SectionTitle"]))
    if errors:
        story.append(table([["Sample", "True class", "Predicted"]]
                           + [[str(p.get("name")), str(p.get("real_label")), str(p.get("predicted_label"))]
                              for p in errors[:MAX_ERRORS]]))
    else:
        story.append(Paragraph("Every sample is classified correctly.", styles["Normal"]))

    doc.build(story)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Python notebook
# ---------------------------------------------------------------------------

def _cell(cell_type: str, source: str) -> dict:
    lines = source.split("\n")
    cell = {"cell_type": cell_type, "metadata": {},
            "source": [line + "\n" for line in lines[:-1]] + [lines[-1]]}
    if cell_type == "code":
        cell["execution_count"] = None
        cell["outputs"] = []
    return cell


def python_notebook(job_id: str, job_name: str, results: dict, param: dict) -> dict:
    """A Jupyter notebook that runs the same multiclass analysis with gpredomicspy.

    ``param`` is the parameter file of the job; its data paths are replaced by
    placeholders the reader fills in, and nothing is written next to the data.
    """
    mc = results.get("multiclass") or {}
    param = {section: dict(values) if isinstance(values, dict) else values for section, values in param.items()}
    data = param.setdefault("data", {})
    data.update({"X": "X_PATH", "y": "Y_PATH", "Xtest": "X_TEST_PATH", "ytest": "Y_TEST_PATH"})
    general = param.setdefault("general", {})
    general.pop("save_exp", None)
    param.pop("clinical", None)
    text = yaml.safe_dump(param, default_flow_style=False, sort_keys=False)
    # The text goes into an f-string of the notebook: only the four paths are placeholders.
    text = text.replace("{", "{{").replace("}", "}}")
    for name in ("X_PATH", "Y_PATH", "X_TEST_PATH", "Y_TEST_PATH"):
        text = text.replace(f": {name}\n", ": \"{" + name + "}\"\n")
    scored = mc.get("test") or mc.get("train") or {}

    cells = [
        _cell("markdown",
              f"# Predomics multiclass analysis — {job_name}\n\n"
              f"This notebook reproduces job `{job_id[:12]}` with **gpredomicspy**.\n\n"
              f"## Original results\n"
              f"- **Classes**: {', '.join(str(c) for c in mc.get('classes', []))}\n"
              f"- **Decomposition**: {mc.get('strategy')} · **aggregation**: {mc.get('aggregation')} · "
              f"**sharing**: {mc.get('sharing', 'unconstrained')}\n"
              f"- **Accuracy** ({'test' if mc.get('test') else 'training'} samples): {_num(scored.get('accuracy'))}\n"
              f"- **Balanced accuracy**: {_num(scored.get('balanced_accuracy'))} · **macro F1**: {_num(scored.get('macro_f1'))}\n"
              f"- **Features**, all two-class models together: {mc.get('k', '?')}"),
        _cell("code", "# !pip install gpredomicspy pyyaml"),
        _cell("code", "import os\nimport tempfile\n\nimport gpredomicspy"),
        _cell("markdown",
              "## 1. Data\n\nThe label file holds one class name per sample "
              "(a header line, then `sample<TAB>class`). Leave the test paths empty to use the holdout."),
        _cell("code", 'X_PATH = "your_X.tsv"\nY_PATH = "your_y.tsv"\nX_TEST_PATH = ""\nY_TEST_PATH = ""'),
        _cell("markdown", "## 2. Parameters\n\nThe parameters of the original job."),
        _cell("code",
              'PARAMETERS = f"""\n' + text.replace("\\", "\\\\") + '"""\n\n'
              'param_path = os.path.join(tempfile.mkdtemp(prefix="predomics_"), "param.yaml")\n'
              'with open(param_path, "w") as f:\n'
              '    f.write(PARAMETERS)\n'
              'print(PARAMETERS)'),
        _cell("markdown", "## 3. Run"),
        _cell("code",
              'gpredomicspy.init_logger("info")\n'
              'param = gpredomicspy.Param()\n'
              'param.load(param_path)\n'
              'experiment = gpredomicspy.fit_multiclass(param)\n'
              'print(experiment)'),
        _cell("markdown", "## 4. Results"),
        _cell("code",
              'classes = experiment.classes()\n'
              'train, test = experiment.train_metrics(), experiment.test_metrics()\n'
              'for name, metrics in (("train", train), ("test", test)):\n'
              '    if metrics is None:\n'
              '        continue\n'
              '    print(f"{name}: n={metrics[\'n\']} accuracy={metrics[\'accuracy\']:.3f} "\n'
              '          f"balanced_accuracy={metrics[\'balanced_accuracy\']:.3f} macro_f1={metrics[\'macro_f1\']:.3f}")\n'
              '\n'
              'shown = test or train\n'
              'print("\\nConfusion matrix (rows: true class, columns: predicted)")\n'
              'for name, row in zip(classes, shown["confusion"]):\n'
              '    print(f"{name:>15}", row)'),
        _cell("code",
              'cv = experiment.cv()\n'
              'if cv is not None:\n'
              '    print(f"Cross-validation, {len(cv[\'folds\'])} folds: accuracy "\n'
              '          f"{cv[\'accuracy\'][\'mean\']:.3f} ± {cv[\'accuracy\'][\'sd\']:.3f}")'),
        _cell("markdown", "## 5. The two-class models"),
        _cell("code",
              'names = experiment.feature_names()\n'
              'for sub in experiment.submodels():\n'
              '    model = sub["individual"]\n'
              '    metrics = model.get_metrics()\n'
              '    print(f"\\n{sub[\'positive_label\']} from {sub[\'negative_label\'] or \'the other classes\'}: "\n'
              '          f"{metrics[\'language\']}, {metrics[\'data_type\']}, threshold {metrics[\'threshold\']:.4g}")\n'
              '    for index, coefficient in model.get_features().items():\n'
              '        print(f"   {coefficient:+d}  {names[index]}")'),
        _cell("code", 'print(experiment.display_results())'),
    ]
    return {
        "nbformat": 4, "nbformat_minor": 5,
        "metadata": {
            "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
            "language_info": {"name": "python"},
        },
        "cells": cells,
    }
