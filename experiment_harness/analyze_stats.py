#!/usr/bin/env python3
"""
Analisis statistik hasil eksperimen (experiment_runs.csv):
- Deskriptif per skenario (S1, S2, S3, dan OVERALL): Mean +/- SD dan Median (IQR)
- Uji normalitas Shapiro-Wilk
- Two-Tailed Wilcoxon Signed-Rank Test (alpha = 0.05) untuk pasangan (scenario, pair_id)
- Effect size r = Z / sqrt(n)
"""

import argparse
import csv
import math
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from scipy import stats

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CSV_PATH = REPO_ROOT / "experiment_harness" / "results" / "experiment_runs.csv"
DEFAULT_OUT_CSV = REPO_ROOT / "experiment_harness" / "results" / "stats_summary.csv"


def load_rows(csv_path: Path) -> List[Dict[str, str]]:
    if not csv_path.exists():
        raise FileNotFoundError(f"File CSV tidak ditemukan: {csv_path}")
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def descriptive_stats(values: List[float]) -> Dict[str, float]:
    arr = np.array(values, dtype=float)
    q1, med, q3 = np.percentile(arr, [25, 50, 75])
    return {
        "n": len(arr),
        "mean": float(np.mean(arr)),
        "sd": float(np.std(arr, ddof=1)) if len(arr) > 1 else 0.0,
        "median": float(med),
        "q1": float(q1),
        "q3": float(q3),
        "iqr": float(q3 - q1),
        "min": float(np.min(arr)),
        "max": float(np.max(arr)),
    }


def shapiro_test(values: List[float]) -> Tuple[float, float]:
    if len(values) < 3:
        return float("nan"), float("nan")
    if len(set(values)) == 1:
        return 1.0, 1.0
    stat, p_val = stats.shapiro(values)
    return float(stat), float(p_val)


def wilcoxon_paired_two_tailed(
    ff_vals: List[float], vr_vals: List[float]
) -> Dict[str, float]:
    n = len(ff_vals)
    if n < 2:
        return {"n_pairs": n, "w_stat": float("nan"), "z_stat": float("nan"), "p_value": float("nan"), "effect_size_r": float("nan")}

    diffs = np.array(ff_vals, dtype=float) - np.array(vr_vals, dtype=float)
    if np.all(diffs == 0):
        return {"n_pairs": n, "w_stat": 0.0, "z_stat": 0.0, "p_value": 1.0, "effect_size_r": 0.0}

    # Exact atau approx sesuai ukuran sampel; ambil zstatistic dari approx untuk hitung r = |Z| / sqrt(n)
    res_main = stats.wilcoxon(ff_vals, vr_vals, alternative="two-sided")
    res_approx = stats.wilcoxon(ff_vals, vr_vals, alternative="two-sided", method="approx")

    z_val = float(getattr(res_approx, "zstatistic", float("nan")))
    if math.isnan(z_val):
        # Fallback z dari p-value two-tailed jika versi scipy lama tidak mengekspos zstatistic
        p_clamped = max(min(float(res_main.pvalue), 1.0 - 1e-15), 1e-300)
        z_val = float(stats.norm.isf(p_clamped / 2.0))

    effect_r = abs(z_val) / math.sqrt(n)
    return {
        "n_pairs": n,
        "w_stat": float(res_main.statistic),
        "z_stat": z_val,
        "p_value": float(res_main.pvalue),
        "effect_size_r": effect_r,
    }


def analyze(csv_path: Path, out_csv: Path, alpha: float = 0.05) -> None:
    rows = load_rows(csv_path)
    if not rows:
        print("CSV masih kosong — belum ada data untuk dianalisis.")
        return

    # Kelompokkan pasangan (scenario, pair_id) -> {strategy: lead_time_s}
    by_scenario: Dict[str, Dict[int, Dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    apk_sizes: List[int] = []

    for row in rows:
        scenario = row["scenario"].strip()
        pair_id = int(row["pair_id"])
        strategy = row["strategy"].strip()
        lead_time = float(row["lead_time_s"])
        by_scenario[scenario][pair_id][strategy] = lead_time

        raw_apk = row.get("apk_size_bytes", "").strip()
        if raw_apk:
            apk_sizes.append(int(raw_apk))

    scenarios_order = sorted(by_scenario.keys())
    summary_rows: List[Dict[str, object]] = []

    all_ff: List[float] = []
    all_vr: List[float] = []

    print("\n=== ANALISIS STATISTIK EKSPERIMEN (TWO-TAILED WILCOXON SIGNED-RANK, alpha=0.05) ===\n")

    for scenario in scenarios_order:
        pairs = by_scenario[scenario]
        ff_paired: List[float] = []
        vr_paired: List[float] = []

        for pair_id in sorted(pairs.keys()):
            entry = pairs[pair_id]
            if "feature_flag" in entry and "version_release" in entry:
                ff_paired.append(entry["feature_flag"])
                vr_paired.append(entry["version_release"])

        all_ff.extend(ff_paired)
        all_vr.extend(vr_paired)

        ff_desc = descriptive_stats(ff_paired) if ff_paired else {}
        vr_desc = descriptive_stats(vr_paired) if vr_paired else {}
        ff_sw_w, ff_sw_p = shapiro_test(ff_paired)
        vr_sw_w, vr_sw_p = shapiro_test(vr_paired)
        wilc = wilcoxon_paired_two_tailed(ff_paired, vr_paired)

        sig = (not math.isnan(wilc["p_value"])) and (wilc["p_value"] < alpha)
        decision = "Tolak H0 (signifikan)" if sig else "Gagal tolak H0"

        print(f"--- Skenario {scenario} (n pasangan lengkap = {len(ff_paired)}) ---")
        if ff_paired:
            print(
                f"  Feature Flag    : Mean={ff_desc['mean']:.3f} +/- {ff_desc['sd']:.3f}s | "
                f"Median={ff_desc['median']:.3f}s (IQR={ff_desc['iqr']:.3f}s) | "
                f"Shapiro-Wilk W={ff_sw_w:.4f}, p={ff_sw_p:.4g}"
            )
            print(
                f"  Version Release : Mean={vr_desc['mean']:.3f} +/- {vr_desc['sd']:.3f}s | "
                f"Median={vr_desc['median']:.3f}s (IQR={vr_desc['iqr']:.3f}s) | "
                f"Shapiro-Wilk W={vr_sw_w:.4f}, p={vr_sw_p:.4g}"
            )
            print(
                f"  Wilcoxon (2-tail): W={wilc['w_stat']:.3f}, Z={wilc['z_stat']:.3f}, "
                f"p={wilc['p_value']:.4g}, r={wilc['effect_size_r']:.3f} -> {decision}\n"
            )

        summary_rows.append(
            {
                "scenario": scenario,
                "n_pairs": len(ff_paired),
                "ff_mean_s": round(ff_desc.get("mean", float("nan")), 4),
                "ff_sd_s": round(ff_desc.get("sd", float("nan")), 4),
                "ff_median_s": round(ff_desc.get("median", float("nan")), 4),
                "ff_iqr_s": round(ff_desc.get("iqr", float("nan")), 4),
                "ff_shapiro_p": round(ff_sw_p, 6) if not math.isnan(ff_sw_p) else "",
                "vr_mean_s": round(vr_desc.get("mean", float("nan")), 4),
                "vr_sd_s": round(vr_desc.get("sd", float("nan")), 4),
                "vr_median_s": round(vr_desc.get("median", float("nan")), 4),
                "vr_iqr_s": round(vr_desc.get("iqr", float("nan")), 4),
                "vr_shapiro_p": round(vr_sw_p, 6) if not math.isnan(vr_sw_p) else "",
                "wilcoxon_w": round(wilc["w_stat"], 4) if not math.isnan(wilc["w_stat"]) else "",
                "wilcoxon_z": round(wilc["z_stat"], 4) if not math.isnan(wilc["z_stat"]) else "",
                "wilcoxon_p_two_tailed": f"{wilc['p_value']:.6g}" if not math.isnan(wilc["p_value"]) else "",
                "effect_size_r": round(wilc["effect_size_r"], 4) if not math.isnan(wilc["effect_size_r"]) else "",
                "significant_alpha_0_05": sig,
            }
        )

    # Ringkasan OVERALL (murni deskriptif — uji Wilcoxon utama hanya per skenario S1, S2, S3)
    if all_ff:
        ff_all_desc = descriptive_stats(all_ff)
        vr_all_desc = descriptive_stats(all_vr)

        print(f"=== OVERALL - RINGKASAN DESKRIPTIF SAJA (n total pasangan = {len(all_ff)}) ===")
        print(
            f"  Feature Flag    : Mean={ff_all_desc['mean']:.3f} +/- {ff_all_desc['sd']:.3f}s | "
            f"Median={ff_all_desc['median']:.3f}s (IQR={ff_all_desc['iqr']:.3f}s)"
        )
        print(
            f"  Version Release : Mean={vr_all_desc['mean']:.3f} +/- {vr_all_desc['sd']:.3f}s | "
            f"Median={vr_all_desc['median']:.3f}s (IQR={vr_all_desc['iqr']:.3f}s)"
        )
        print("  Catatan         : Uji Wilcoxon (H0/H1) dilakukan per skenario (S1, S2, S3), bukan gabungan.\n")

        summary_rows.append(
            {
                "scenario": "OVERALL_DESCRIPTIVE",
                "n_pairs": len(all_ff),
                "ff_mean_s": round(ff_all_desc["mean"], 4),
                "ff_sd_s": round(ff_all_desc["sd"], 4),
                "ff_median_s": round(ff_all_desc["median"], 4),
                "ff_iqr_s": round(ff_all_desc["iqr"], 4),
                "ff_shapiro_p": "",
                "vr_mean_s": round(vr_all_desc["mean"], 4),
                "vr_sd_s": round(vr_all_desc["sd"], 4),
                "vr_median_s": round(vr_all_desc["median"], 4),
                "vr_iqr_s": round(vr_all_desc["iqr"], 4),
                "vr_shapiro_p": "",
                "wilcoxon_w": "",
                "wilcoxon_z": "",
                "wilcoxon_p_two_tailed": "",
                "effect_size_r": "",
                "significant_alpha_0_05": "",
            }
        )

    # Ringkasan deskriptif metrik deterministik (non-Wilcoxon)
    print("=== METRIK DESKRIPTIF (NON-WILCOXON) ===")
    print("  Jumlah Build / Perubahan    : Feature Flag = 0 | Version Release = 1")
    print("  Distribusi APK / Perubahan  : Feature Flag = 0 | Version Release = 1")
    if apk_sizes:
        med_mb = np.median(apk_sizes) / (1024 * 1024)
        print(f"  Median Ukuran APK (Release) : {med_mb:.2f} MB ({int(np.median(apk_sizes))} bytes)")

    out_csv.parent.mkdir(parents=True, exist_ok=True)
    if summary_rows:
        with out_csv.open("w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=list(summary_rows[0].keys()))
            writer.writeheader()
            writer.writerows(summary_rows)
        print(f"\n[SAVED] Ringkasan statistik disimpan ke: {out_csv}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Analisis statistik Wilcoxon Two-Tailed dari experiment_runs.csv")
    parser.add_argument("--csv-path", default=str(DEFAULT_CSV_PATH))
    parser.add_argument("--out-csv", default=str(DEFAULT_OUT_CSV))
    parser.add_argument("--alpha", type=float, default=0.05)
    args = parser.parse_args()

    analyze(Path(args.csv_path), Path(args.out_csv), alpha=args.alpha)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
