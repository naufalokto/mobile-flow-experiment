#!/usr/bin/env python3
"""
Automation script untuk build flavor Android (`baseline` vs `flagged`)
pada proyek mobile-flow-experiment.

Fitur:
- Otomatis set JAVA_HOME & ANDROID_HOME di Windows jika belum ada di env
- Opsional update FLAG_KOMPILASI di experimentConfig.ts (--flow flow_a|flow_b|flow_c)
- Konsisten mengunci ABI (default: arm64-v8a) & mode cache Gradle (warm/cold)
- Mencatat waktu build (ms) & ukuran APK (bytes) ke CSV (results/flavor_builds.csv)
- Opsional langsung install & jalankan APK ke HP via adb (--install --device <ID>)

Contoh:
  python scripts/build_flavor.py --flavor all --build-type release --cache-mode warm
  python scripts/build_flavor.py --flavor baseline --flow flow_b --build-type release --install --device RR8W50305HJ
  python scripts/build_flavor.py --flavor flagged --build-type debug --install --device RR8W50305HJ
"""

import argparse
import csv
import os
import platform
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
MOBILE_APP_DIR = ROOT_DIR / "mobile-app"
ANDROID_DIR = MOBILE_APP_DIR / "android"
EXPERIMENT_CONFIG_PATH = MOBILE_APP_DIR / "src" / "config" / "experimentConfig.ts"
APP_ID = "com.mobileflowexperiment"

FLOW_FLAGS = {
    "flow_a": (True, False, False),
    "flow_b": (False, True, False),
    "flow_c": (False, False, True),
}

CSV_FIELDS = [
    "timestamp_iso",
    "flavor",
    "build_type",
    "target_flow",
    "cache_mode",
    "arch",
    "version_code",
    "build_time_ms",
    "apk_size_bytes",
    "apk_path",
    "status",
]


def prepare_env(version_code: int) -> dict:
    env = os.environ.copy()
    env["VERSION_CODE"] = str(version_code)
    env["VERSION_NAME"] = f"1.0.{version_code}"

    if platform.system() == "Windows":
        if not env.get("JAVA_HOME"):
            default_jbr = Path(r"C:\Program Files\Android\Android Studio\jbr")
            if default_jbr.exists():
                env["JAVA_HOME"] = str(default_jbr)
        if not env.get("ANDROID_HOME"):
            local_app = env.get("LOCALAPPDATA", "")
            default_sdk = Path(local_app) / "Android" / "Sdk"
            if default_sdk.exists():
                env["ANDROID_HOME"] = str(default_sdk)

        extra_paths = []
        if env.get("JAVA_HOME"):
            extra_paths.append(str(Path(env["JAVA_HOME"]) / "bin"))
        if env.get("ANDROID_HOME"):
            extra_paths.append(str(Path(env["ANDROID_HOME"]) / "platform-tools"))
        if extra_paths:
            env["PATH"] = ";".join(extra_paths) + ";" + env.get("PATH", "")

    return env


def update_compile_flags(target_flow: str) -> None:
    ff_a, ff_b, ff_c = FLOW_FLAGS[target_flow]
    content = EXPERIMENT_CONFIG_PATH.read_text(encoding="utf-8")

    pattern = re.compile(
        r"(FLAG_KOMPILASI:\s*\{\s*)"
        r"FF_A:\s*(?:true|false),\s*"
        r"FF_B:\s*(?:true|false),\s*"
        r"FF_C:\s*(?:true|false),?"
        r"(\s*\})",
        re.MULTILINE,
    )

    replacement = (
        f"\\1FF_A: {'true' if ff_a else 'false'},\n"
        f"    FF_B: {'true' if ff_b else 'false'},\n"
        f"    FF_C: {'true' if ff_c else 'false'},\\2"
    )
    new_content, count = pattern.subn(replacement, content, count=1)
    if count != 1:
        raise RuntimeError(
            f"Gagal menemukan blok FLAG_KOMPILASI di {EXPERIMENT_CONFIG_PATH}"
        )

    EXPERIMENT_CONFIG_PATH.write_text(new_content, encoding="utf-8")
    print(f"[CONFIG] FLAG_KOMPILASI diubah ke {target_flow} (FF_A={ff_a}, FF_B={ff_b}, FF_C={ff_c})")


def run_cmd(cmd: list[str], cwd: Path, env: dict) -> None:
    print(f"[RUN] {' '.join(cmd)} (cwd={cwd})")
    subprocess.run(cmd, cwd=str(cwd), env=env, check=True)


def build_single_flavor(
    flavor: str,
    build_type: str,
    cache_mode: str,
    arch: str,
    version_code: int,
    env: dict,
) -> tuple[int, Path]:
    gradlew = "gradlew.bat" if platform.system() == "Windows" else "./gradlew"
    task = f"assemble{flavor.capitalize()}{build_type.capitalize()}"

    if cache_mode == "cold":
        run_cmd([gradlew, "clean", "--no-daemon"], ANDROID_DIR, env)

    t0 = time.perf_counter()
    run_cmd(
        [
            gradlew,
            task,
            f"-PreactNativeArchitectures={arch}",
            "--no-daemon",
        ],
        ANDROID_DIR,
        env,
    )
    elapsed_ms = int((time.perf_counter() - t0) * 1000)

    apk_path = (
        ANDROID_DIR
        / "app"
        / "build"
        / "outputs"
        / "apk"
        / flavor
        / build_type
        / f"app-{flavor}-{build_type}.apk"
    )
    if not apk_path.exists():
        raise FileNotFoundError(f"APK tidak ditemukan: {apk_path}")

    return elapsed_ms, apk_path


def install_and_launch(apk_path: Path, device_id: str | None, env: dict) -> None:
    base = ["adb"] + (["-s", device_id] if device_id else [])
    run_cmd(base + ["install", "-r", str(apk_path)], ROOT_DIR, env)
    run_cmd(
        base + ["shell", "monkey", "-p", APP_ID, "-c", "android.intent.category.LAUNCHER", "1"],
        ROOT_DIR,
        env,
    )
    print(f"[ADB] APK terpasang & aplikasi dibuka: {apk_path.name}")


def append_csv(csv_path: Path, row: dict) -> None:
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    file_exists = csv_path.exists()
    with csv_path.open("a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_FIELDS)
        if not file_exists:
            writer.writeheader()
        writer.writerow(row)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Automation build flavor Android (baseline / flagged)"
    )
    parser.add_argument(
        "--flavor",
        choices=["baseline", "flagged", "all"],
        default="all",
        help="Flavor yang ingin dibuild (default: all)",
    )
    parser.add_argument(
        "--build-type",
        choices=["release", "debug"],
        default="release",
        help="Build type Gradle (default: release)",
    )
    parser.add_argument(
        "--flow",
        choices=["flow_a", "flow_b", "flow_c"],
        default=None,
        help="Opsional: set FLAG_KOMPILASI ke flow target sebelum build",
    )
    parser.add_argument(
        "--cache-mode",
        choices=["warm", "cold"],
        default="warm",
        help="Mode cache Gradle: warm atau cold (default: warm)",
    )
    parser.add_argument(
        "--arch",
        default="arm64-v8a",
        help="Arsitektur ABI (default: arm64-v8a)",
    )
    parser.add_argument(
        "--version-code",
        type=int,
        default=1,
        help="Android versionCode (default: 1)",
    )
    parser.add_argument(
        "--install",
        action="store_true",
        help="Install APK ke perangkat Android lewat adb setelah build",
    )
    parser.add_argument(
        "--device",
        default=None,
        help="Serial device adb (mis. RR8W50305HJ)",
    )
    parser.add_argument(
        "--out",
        default="results/flavor_builds.csv",
        help="Path output CSV (default: results/flavor_builds.csv)",
    )
    args = parser.parse_args()

    env = prepare_env(args.version_code)
    if args.flow:
        update_compile_flags(args.flow)

    flavors = ["baseline", "flagged"] if args.flavor == "all" else [args.flavor]
    csv_path = (ROOT_DIR / args.out).resolve()

    for flavor in flavors:
        print(f"\n=== Build flavor={flavor} ({args.build_type}, cache={args.cache_mode}, arch={args.arch}) ===")
        try:
            elapsed_ms, apk_path = build_single_flavor(
                flavor=flavor,
                build_type=args.build_type,
                cache_mode=args.cache_mode,
                arch=args.arch,
                version_code=args.version_code,
                env=env,
            )
            apk_size = apk_path.stat().st_size
            print(
                f"[OK] {flavor}-{args.build_type}: {elapsed_ms} ms | "
                f"{apk_size:,} bytes ({apk_size / (1024 * 1024):.2f} MB)"
            )

            append_csv(
                csv_path,
                {
                    "timestamp_iso": datetime.now(timezone.utc).isoformat(),
                    "flavor": flavor,
                    "build_type": args.build_type,
                    "target_flow": args.flow or "",
                    "cache_mode": args.cache_mode,
                    "arch": args.arch,
                    "version_code": args.version_code,
                    "build_time_ms": elapsed_ms,
                    "apk_size_bytes": apk_size,
                    "apk_path": str(apk_path),
                    "status": "OK",
                },
            )

            if args.install:
                install_and_launch(apk_path, args.device, env)

        except Exception as exc:
            print(f"[FAIL] {flavor}-{args.build_type}: {exc}", file=sys.stderr)
            append_csv(
                csv_path,
                {
                    "timestamp_iso": datetime.now(timezone.utc).isoformat(),
                    "flavor": flavor,
                    "build_type": args.build_type,
                    "target_flow": args.flow or "",
                    "cache_mode": args.cache_mode,
                    "arch": args.arch,
                    "version_code": args.version_code,
                    "build_time_ms": "",
                    "apk_size_bytes": "",
                    "apk_path": "",
                    "status": f"ERROR: {exc}",
                },
            )
            return 1

    print(f"\nSelesai. Ringkasan tersimpan di: {csv_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
