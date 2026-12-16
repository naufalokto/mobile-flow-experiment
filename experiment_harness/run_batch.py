#!/usr/bin/env python3
"""
Batch runner untuk menjalankan beberapa pasangan eksperimen sekaligus
(memanggil record_run.py secara otomatis dengan urutan selang-seling,
jeda cooldown Firebase Remote Config, dan fitur resume otomatis).

Contoh pilot (3 pasang = 18 run, dipisah ke pilot_runs.csv agar tidak bercampur ke dataset utama):
  python experiment_harness/run_batch.py --start-pair 1 --end-pair 3 --ensure-initial-flow-a --csv-path experiment_harness/results/pilot_runs.csv --flagged-apk mobile-app/android/app/build/outputs/apk/flagged/release/app-flagged-release.apk

Contoh penuh (20 pasang = 120 run, di experiment_runs.csv yang bersih):
  python experiment_harness/run_batch.py --start-pair 1 --end-pair 20 --ensure-initial-flow-a --flagged-apk mobile-app/android/app/build/outputs/apk/flagged/release/app-flagged-release.apk
"""

import argparse
import csv
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Set, Tuple

HARNESS_DIR = Path(__file__).resolve().parent
if str(HARNESS_DIR) not in sys.path:
    sys.path.insert(0, str(HARNESS_DIR))

import record_run  # noqa: E402

RECORD_SCRIPT = HARNESS_DIR / "record_run.py"
DEFAULT_CSV_PATH = HARNESS_DIR / "results" / "experiment_runs.csv"

SCENARIOS = [
    ("S1", "flow_b"),  # flow_a -> flow_b
    ("S2", "flow_c"),  # flow_b -> flow_c
    ("S3", "flow_a"),  # rollback flow_c -> flow_a
]


def load_completed_runs(csv_path: Path) -> Set[Tuple[int, str, str]]:
    done: Set[Tuple[int, str, str]] = set()
    if not csv_path.exists():
        return done
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            try:
                done.add((int(row["pair_id"]), row["scenario"].strip(), row["strategy"].strip()))
            except (KeyError, ValueError):
                continue
    return done


def build_record_cmd(
    args: argparse.Namespace,
    strategy: str,
    scenario: str,
    pair_id: int,
    target_flow: str,
) -> list:
    cmd = [
        sys.executable,
        str(RECORD_SCRIPT),
        "--strategy",
        strategy,
        "--scenario",
        scenario,
        "--pair-id",
        str(pair_id),
        "--target-flow",
        target_flow,
        "--csv-path",
        args.csv_path,
        "--timeout",
        str(args.timeout),
    ]
    if args.device_id:
        cmd += ["--device-id", args.device_id]

    if strategy == "feature_flag":
        if args.flagged_apk:
            cmd += ["--flagged-apk", args.flagged_apk]
            cmd += ["--app-warmup-wait", str(args.app_warmup_wait)]
        if args.firebase_project_id:
            cmd += ["--firebase-project-id", args.firebase_project_id]
        if args.service_account:
            cmd += ["--service-account", args.service_account]
    else:
        cmd += ["--flavor", args.flavor, "--auto-edit-config"]
        if args.skip_distribute:
            cmd.append("--skip-distribute")
        if args.jenkins_url:
            cmd += ["--jenkins-url", args.jenkins_url]
        if args.jenkins_job:
            cmd += ["--jenkins-job", args.jenkins_job]
        if args.jenkins_user:
            cmd += ["--jenkins-user", args.jenkins_user]
        if args.jenkins_token:
            cmd += ["--jenkins-token", args.jenkins_token]
        cmd += ["--jenkins-timeout", str(args.jenkins_timeout)]

    return cmd


def main() -> int:
    p = argparse.ArgumentParser(
        description="Jalankan batch eksperimen berpasangan (S1, S2, S3) secara otomatis."
    )
    p.add_argument("--start-pair", type=int, default=1, help="pair_id awal (default: 1)")
    p.add_argument("--end-pair", type=int, default=3, help="pair_id akhir (default: 3 untuk pilot, 20 untuk penuh)")
    p.add_argument("--flagged-apk", required=True, help="Path APK flavor flagged untuk dipasang sebelum run feature_flag")
    p.add_argument("--csv-path", default=str(DEFAULT_CSV_PATH))
    p.add_argument("--device-id", default=None)
    p.add_argument("--cooldown-s", type=int, default=35, help="Jeda cooldown antar-run feature_flag (detik, default: 35)")
    p.add_argument("--app-warmup-wait", type=float, default=3.0)
    p.add_argument("--timeout", type=int, default=120)
    p.add_argument("--no-resume", action="store_true", help="Jangan lewati kombinasi yang sudah ada di CSV")
    p.add_argument(
        "--ensure-initial-flow-a",
        action="store_true",
        help="Pastikan state awal FLAG_KOMPILASI di main dan Firebase Remote Config sama-sama flow_a sebelum mulai",
    )

    # Opsional override env Firebase & Jenkins
    p.add_argument("--firebase-project-id", default=None)
    p.add_argument("--service-account", default=None)
    p.add_argument("--jenkins-url", default=None)
    p.add_argument("--jenkins-job", default=None)
    p.add_argument("--jenkins-user", default=None)
    p.add_argument("--jenkins-token", default=None)
    p.add_argument("--flavor", default="baseline", choices=["baseline", "flagged"])
    p.add_argument("--skip-distribute", action="store_true")
    p.add_argument("--jenkins-timeout", type=int, default=1800)

    args = p.parse_args()
    if args.end_pair < args.start_pair:
        print("[ERROR] --end-pair harus >= --start-pair", file=sys.stderr)
        return 1

    csv_path = Path(args.csv_path)
    completed = set() if args.no_resume else load_completed_runs(csv_path)

    if args.ensure_initial_flow_a and not completed:
        print("[INIT] Menyetel state awal FLAG_KOMPILASI (main) dan Firebase Remote Config ke flow_a...")
        record_run.update_compile_time_flags_and_push("flow_a", "INIT", 0)
        record_run.run_cmd(["git", "push", "origin", "main"], cwd=record_run.REPO_ROOT, check=True)

        sa_path = args.service_account or os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "")
        proj_id = args.firebase_project_id or os.environ.get("FIREBASE_PROJECT_ID", "mobile-flow-experiment")
        if not sa_path or not Path(sa_path).exists():
            print("[ERROR] Service Account JSON tidak ditemukan untuk reset awal flow_a.", file=sys.stderr)
            return 1
        record_run.publish_remote_config_flag(proj_id, sa_path, "flow_feature_flags", "flow_a")
        print(f"[INIT] State awal = flow_a siap. Cooldown {args.cooldown_s}s sebelum pair {args.start_pair}...")
        time.sleep(args.cooldown_s)

    total_planned = (args.end_pair - args.start_pair + 1) * len(SCENARIOS) * 2
    executed = 0
    skipped = 0
    last_ff_finish: float = 0.0

    print(
        f"=== BATCH EKSPERIMEN: pair {args.start_pair}..{args.end_pair} "
        f"({total_planned} total run, sudah selesai di CSV: {len(completed)}) ==="
    )

    for pair_id in range(args.start_pair, args.end_pair + 1):
        # Selang-seling urutan (counterbalancing): ganjil FF->VR, genap VR->FF
        strategy_order = (
            ["feature_flag", "version_release"]
            if pair_id % 2 == 1
            else ["version_release", "feature_flag"]
        )

        for scenario, target_flow in SCENARIOS:
            for strategy in strategy_order:
                key = (pair_id, scenario, strategy)
                if key in completed:
                    skipped += 1
                    print(f"[SKIP] pair={pair_id} {scenario} {strategy} sudah ada di CSV.")
                    continue

                # Jaga jeda cooldown antar-run feature_flag agar tidak kena throttling Firebase
                if strategy == "feature_flag" and last_ff_finish > 0:
                    elapsed = time.monotonic() - last_ff_finish
                    if elapsed < args.cooldown_s:
                        wait_s = args.cooldown_s - elapsed
                        print(f"[COOLDOWN] Menunggu {wait_s:.1f}s sebelum run feature_flag berikutnya...")
                        time.sleep(wait_s)

                print(f"\n>>> [RUN] pair={pair_id} | {scenario} ({target_flow}) | strategy={strategy}")
                cmd = build_record_cmd(args, strategy, scenario, pair_id, target_flow)
                res = subprocess.run(cmd)
                if res.returncode != 0:
                    print(
                        f"[STOP] Gagal pada pair={pair_id} {scenario} {strategy}. "
                        f"Jalankan perintah yang sama lagi nanti untuk otomatis resume.",
                        file=sys.stderr,
                    )
                    return res.returncode

                executed += 1
                completed.add(key)
                if strategy == "feature_flag":
                    last_ff_finish = time.monotonic()

    print(f"\n=== SELESAI === Dijalankan: {executed} | Dilewati (resume): {skipped} | CSV: {csv_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
