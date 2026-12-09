# Project 017 · NLFM design and robustness

Dor Siman Tov and Raslan Alush

[NLFM code overview](NLFM_Code_Overview.html)

## Reproduce the results

Tested with Python 3.12.5, NumPy 2.2.6 and SciPy 1.16.1.

```powershell
python -m pip install -r requirements.txt
python nlfm.py
python build_materials.py
```

Open `NLFM_Slideshow.html` and `NLFM_Results_Report.html` in a browser. The pages are self-contained and work offline. The slideshow supports Previous, Next, the slide selector, and arrow keys when plot controls do not have focus.

| Source | Output |
| --- | --- |
| `nlfm.py` / `setup()` and `experiment()` | Sweep laws, spectra, nominal pulse compression (report Figures 1 and 5), ambiguity, Doppler metrics (Figure 2) and transmitter ripple (Figure 3) |
| `nlfm.py` / `two_targets()` | Two-target curves and thresholds (Figure 4); writes the numerical inputs used by the interactive viewer via `experiment()` |
| `build_materials.py` | Builds both HTML files from `nlfm_results.json`, shared CSS and JavaScript, and the two templates. Formats the result tables. |
| `nlfm_charts.js` | Draws stored simulation curves and combines two complex zero-Doppler echoes interactively in the slideshow. |

The run validates correlation against direct sums, verifies analytic matched and Hamming-windowed gains, compares the nominal and ambiguity zero cuts, and reruns the nominal metrics at twice the primary sample rate.

The primary simulation uses 20 μs pulses over a 20 MHz instantaneous sweep. Delays are reported as Bτ and Doppler as νT. Receive templates have unit discrete norm. Transmit distortions are energy normalized to isolate their shape effects. The three-stage knot placement, ripple form and two-target decision rule are project modeling choices. The underlying theory references appear in both HTML files. The simulation code uses NumPy and SciPy; the visualization code uses the browser canvas API.

At a fixed pulse duration, positive Doppler moves the LFM peak toward negative delay under the code's correlation convention. The two-target threshold is a known-reference, noise-free separation result for the specified spacing and phase grid.
