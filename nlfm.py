"""Proj 017: deterministic complex-baseband pulse-compression experiments.

Run with Python 3.12, NumPy and SciPy. The browser artifacts are generated
by build_materials.py; this module owns the numerical model and experiment
settings. All spectral weights in the stationary-phase design are power weights.
"""
from pathlib import Path
import json
import numpy as np
from scipy.integrate import cumulative_trapezoid
from scipy.signal import correlate, correlation_lags, find_peaks

B = 20e6
T = 20e-6
NAMES = ("LFM", "Hamming LFM", "Stationary-phase NLFM", "Three-stage NLFM")
SEPARATION = 3.25  # in nominal resolution cells, i.e. B times delay
C = 299_792_458


def db(amplitude):
    """Convert magnitude to dB; floor values for plotting and finite JSON."""
    return 20 * np.log10(np.maximum(np.abs(amplitude), 1e-12))


def unit(x):
    return x / np.linalg.norm(x)


def hamming_power(v):
    """Hamming on a centered, dimensionless frequency or time axis."""
    return 0.54 + 0.46 * np.cos(2 * np.pi * v)


def setup(samples_per_cell):
    """Return time in pulse durations, chirps, and receiver templates.

    The pulse is centered and sampled at bin midpoints. The nominal sweep
    endpoints are at +/- B/2 at the physical ends of the pulse. A finite
    pulse has spectral leakage beyond those instantaneous-frequency limits.
    """
    n = round(T * B * samples_per_cell)
    u = (np.arange(n) + 0.5) / n - 0.5
    f_grid = np.linspace(-0.5, 0.5, 16385)
    dwell = cumulative_trapezoid(hamming_power(f_grid), f_grid, initial=0)
    group_delay = dwell / dwell[-1] - 0.5
    stationary = np.interp(u, group_delay, f_grid)

    # Symmetric slow center, fast edges. These settings approximate the
    # central dwell of a Hamming spectrum with three linear segments.
    # Center uses 60% of the pulse and covers 35% of the bandwidth.
    hybrid = np.interp(u, [-0.5, -0.30, 0.30, 0.5], [-0.5, -0.175, 0.175, 0.5])
    laws = np.array([u, u, stationary, hybrid])
    chirps = np.exp(2j * np.pi * B * T * cumulative_trapezoid(
        laws, u, axis=-1, initial=0)) / np.sqrt(n)
    templates = chirps.copy()
    templates[1] = unit(chirps[1] * hamming_power(u))
    lags = correlation_lags(n, n) * B * T / n
    return u, laws, chirps, templates, lags


def compress(echo, template):
    """Full linear correlation: positive delay means a later echo.

    A unit template gives unit output noise variance for unit-variance
    complex white input noise. Thus squared peak magnitude directly gives
    SNR relative to the ideal unit-energy matched case.
    """
    return correlate(echo, template, mode="full", method="fft")


def mainlobe(mag):
    """Find first sampled local minima surrounding the response peak."""
    peak = np.argmax(mag)
    minima = find_peaks(-mag)[0]
    return int(minima[minima < peak][-1] - peak), int(minima[minima > peak][0] - peak)


def metrics(response, lags, offsets):
    """Use fixed nominal first-minimum offsets around the current peak.

    Recentering removes range bias from the sidelobe metric while retaining
    deformation. Keeping nominal offsets avoids redefining away broadening.
    Width is the interpolated full half-power width, in B times delay.
    """
    mag = np.abs(response)
    peak = np.argmax(mag)
    left, right = peak + np.array(offsets)
    side = np.r_[mag[:left], mag[right + 1:]]
    half = mag[peak] / np.sqrt(2)
    lo = np.flatnonzero(mag[:peak] < half)[-1]
    hi = peak + np.flatnonzero(mag[peak:] < half)[0]
    a = np.interp(half, mag[lo:lo+2], lags[lo:lo+2])
    b = np.interp(half, mag[hi-1:hi+1][::-1], lags[hi-1:hi+1][::-1])
    return dict(pslr=float(db(side.max() / mag[peak])),
                islr=float(10*np.log10(np.sum(side**2)/np.sum(mag[left:right+1]**2))),
                loss=float(-db(mag[peak])), width=float(b-a),
                bias=float(lags[peak]), cell_loss=float(-db(mag[len(mag)//2])))


def two_targets(response, step):
    """Noise-free separability over 180 uniformly spaced relative phases.

    A trial passes when each true delay has a local peak within 0.5/B and
    the valley is at least 3 dB below the weaker peak. The weak peak must
    also exceed the maximum strong-only magnitude in its gate by 3 dB.
    This is a peak-and-valley criterion with known truth, not a detector Pd.
    """
    lag = np.arange(round(-2/step), round(6/step)+1)
    shift = round(SEPARATION / step)
    mid = len(response)//2
    strong, weak = response[mid+lag], response[mid+lag-shift]
    weak_gate = np.abs((lag-shift)*step) <= 0.5
    strong_floor = np.max(np.abs(strong[weak_gate])) * 10**(3/20)
    phases = np.exp(2j*np.pi*np.arange(180)/180)
    ratios = np.arange(-55, 1)
    fractions = []
    for ratio in ratios:
        combined = np.abs(strong + 10**(ratio/20)*phases[:, None]*weak)
        passes = 0
        for profile in combined:
            peaks = find_peaks(profile)[0]
            near_strong = peaks[np.abs(lag[peaks]*step) <= 0.5]
            near_weak = peaks[np.abs((lag[peaks]-shift)*step) <= 0.5]
            if len(near_strong) and len(near_weak):
                a = near_strong[np.argmax(profile[near_strong])]
                b = near_weak[np.argmax(profile[near_weak])]
                passes += (profile[b] >= strong_floor and
                           profile[a:b+1].min() <= min(profile[a], profile[b])*10**(-3/20))
        fractions.append(passes/len(phases))
    # Strong-only control identifies a pre-existing peak in the weak search gate.
    false_peak = np.any(np.abs((lag[find_peaks(abs(strong))[0]]-shift)*step) <= 0.5)
    # Require every stronger sampled ratio to pass as well. The raw curve
    # remains available because coherent interference can be nonmonotonic.
    eligible = ratios[np.minimum.accumulate(fractions[::-1])[::-1] >= 0.9]
    return dict(ratios=ratios.tolist(), fraction=fractions,
                threshold=int(eligible[0]) if len(eligible) else None,
                strong_only_peak=bool(false_peak), strong_floor=float(db(strong_floor)))


def experiment(samples_per_cell=16):
    u, laws, chirps, templates, lags = setup(samples_per_cell)
    step = 1/samples_per_cell
    view = np.abs(lags) <= 12
    dopplers = np.linspace(-5, 5, 101)  # nu*T in cycles across the pulse
    strengths = np.linspace(0, 0.20, 21)
    results = []
    for name, law, s, h in zip(NAMES, laws, chirps, templates):
        r = compress(s, h)
        offsets = mainlobe(abs(r))
        ideal = metrics(r, lags, offsets)
        ideal["null_width"] = (offsets[1]-offsets[0])*step
        spectrum = db(np.fft.fftshift(np.fft.fft(s, 4*len(s))))
        f = np.fft.fftshift(np.fft.fftfreq(4*len(s), d=step))
        band = abs(f) <= 0.75
        design = hamming_power(f[band])
        # Score the target on the central band, avoiding finite-pulse edges.
        inside = abs(f[band]) <= 0.4
        psd = 10**(spectrum[band]/10)
        mismatch = np.sqrt(np.mean((psd[inside]/psd[inside].mean()
                                    - design[inside]/design[inside].mean())**2))

        response = [compress(s*np.exp(2j*np.pi*d*u), h) for d in dopplers]
        cuts = np.round([db(cut[view]) for cut in response], 2).tolist()
        doppler_metrics = [metrics(cut, lags, offsets) for cut in response]
        errors = {}
        for kind in ("amplitude", "phase"):
            rows = []
            for level in strengths:
                # Three ripple cycles over the pulse; average over 12
                # deterministic starting phases for both error channels.
                trial_metrics = []
                for origin in 2*np.pi*np.arange(12)/12:
                    ripple = level*np.cos(6*np.pi*u+origin)
                    distorted = s*((1+ripple) if kind == "amplitude" else np.exp(1j*ripple))
                    trial_metrics.append(metrics(compress(unit(distorted), h), lags, offsets))
                rows.append({key: np.percentile([m[key] for m in trial_metrics],
                                                [10, 50, 90]).tolist()
                             for key in ("pslr", "islr", "loss")})
            errors[kind] = rows

        # Validate FFT correlation against the definition at selected lags.
        mid = len(r)//2
        for k in (0, 1, 21):
            np.testing.assert_allclose(r[mid+k], np.vdot(h[:len(h)-k], s[k:]), atol=1e-13)
        np.testing.assert_allclose(np.linalg.norm(h), 1, atol=1e-13)
        if name != NAMES[1]:
            np.testing.assert_allclose(r[mid], 1, atol=1e-13)
        else:
            w = hamming_power(u)
            np.testing.assert_allclose(abs(r[mid])**2, w.mean()**2/np.mean(w**2), atol=1e-13)
        zero = metrics(response[len(dopplers)//2], lags, offsets)
        np.testing.assert_allclose(zero["pslr"], ideal["pslr"])
        results.append(dict(name=name, ideal=ideal, target_error=float(mismatch),
            law=law[::max(1, len(u)//400)].tolist(),
            spectrum=np.round(spectrum[band]-spectrum.max(), 2).tolist(),
            cuts=cuts, doppler=doppler_metrics, errors=errors,
            response_real=r[view].real.tolist(), response_imag=r[view].imag.tolist(),
            targets=two_targets(r, step)))

    return dict(waveforms=results, step=step,
        u=u[::max(1, len(u)//400)].tolist(), frequency=f[band].tolist(),
        lag=lags[view].tolist(), dopplers=dopplers.tolist(), strengths=strengths.tolist())


def main():
    """Save full source data and repeat nominal metrics on a finer grid."""
    data = experiment()
    _, _, signals, templates, lags = setup(32)
    for row, s, h in zip(data["waveforms"], signals, templates):
        curve = compress(s, h)
        fine = metrics(curve, lags, mainlobe(abs(curve)))
        row["fine"] = fine
        assert abs(fine["pslr"]-row["ideal"]["pslr"]) < 0.2
        assert abs(fine["width"]-row["ideal"]["width"]) < 0.005
    out = Path(__file__).with_name("nlfm_results.json")
    out.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False), encoding="utf8")
    for row in data["waveforms"]:
        print(row["name"], row["ideal"], row["targets"]["threshold"],
              row["targets"]["strong_only_peak"])


if __name__ == "__main__":
    main()

