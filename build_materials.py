"""Build standalone HTML deliverables from nlfm_results.json.

The HTML templates carry the explanations, accessibility and presentation.
Numerical datasets and result tables are inserted from the same source so
the narrative and interactive plots can be checked against the experiment.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def result_table(data):
    """Use a single formatter in the report and the deck."""
    rows = []
    for row in data["waveforms"]:
        ideal, targets = row["ideal"], row["targets"]
        threshold = targets["threshold"]
        rows.append(f'<tr><th scope="row">{row["name"]}</th>'
                    f'<td>{ideal["pslr"]:.2f}</td><td>{ideal["islr"]:.2f}</td>'
                    f'<td>{ideal["width"]:.3f}</td><td>{ideal["loss"]+0.:.2f}</td>'
                    f'<td>{threshold if threshold is not None else "—"}</td></tr>')
    return ('<div class="tablewrap"><table><thead><tr><th>Waveform</th>'
            '<th>PSLR (dB)</th><th>ISLR (dB)</th><th>3 dB width (1/B)</th>'
            '<th>SNR loss (dB)</th><th>Weak/strong threshold (dB)</th></tr>'
            '</thead><tbody>' + ''.join(rows) + '</tbody></table></div>')


def robustness_table(data):
    """Report a comparable operating point without relying on plot readout."""
    rows = []
    for row in data["waveforms"]:
        m = row["doppler"][77]  # nu*T = 2.7 on the grid from -5 to 5
        a, p = (row["errors"][kind][-1]["pslr"][1] for kind in ("amplitude", "phase"))
        rows.append(f'<tr><th scope="row">{row["name"]}</th><td>{m["pslr"]:.2f}</td>'
                    f'<td>{m["bias"]:+.3f}</td><td>{m["loss"]:.2f}</td>'
                    f'<td>{m["cell_loss"]:.2f}</td><td>{a:.2f}</td><td>{p:.2f}</td></tr>')
    return ('<div class="tablewrap"><table><thead><tr><th>Waveform</th>'
            '<th>Doppler PSLR (dB)</th><th>Bias (1/B)</th><th>Peak loss (dB)</th>'
            '<th>True-cell loss (dB)</th><th>Amplitude PSLR (dB)</th>'
            '<th>Phase PSLR (dB)</th></tr></thead><tbody>' + ''.join(rows) +
            '</tbody></table></div>')


def main():
    raw = (ROOT / "nlfm_results.json").read_text(encoding="utf8")
    data = json.loads(raw)
    parts = {key: (ROOT / filename).read_text(encoding="utf8") for key, filename in
             {"@@CSS@@": "nlfm.css", "@@JS@@": "nlfm_charts.js",
              "@@PRIMER@@": "nlfm_primer.js"}.items()}
    parts.update({"@@DATA@@": raw, "@@RESULTS@@": result_table(data),
                  "@@ROBUSTNESS@@": robustness_table(data)})
    for template, output in (("slides_template.html", "NLFM_Slideshow.html"),
                             ("report_template.html", "NLFM_Results_Report.html")):
        page = (ROOT / template).read_text(encoding="utf8")
        for key, value in parts.items():
            page = page.replace(key, value)
        (ROOT / output).write_text(page, encoding="utf8")


if __name__ == "__main__":
    main()


