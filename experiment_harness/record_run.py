#!/usr/bin/env python3
"""
Stopwatch & runner otomatis untuk eksperimen:
Firebase Feature Flags (Remote Config REST API) vs Application Version Releases (Jenkins REST API).

Catatan metodologi (bebas clock skew):
- t0_ms dan t1_ms SELALU dicatat menggunakan jam host Windows (time.time() * 1000).
- TS= dari log EXP_MARKER perangkat Android hanya disimpan sebagai metadata audit (device_marker_ts_ms).
"""

import argparse
import csv
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Optional, Tuple

import requests
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import service_account

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CSV_PATH = REPO_ROOT / "experiment_harness" / "results" / "experiment_runs.csv"
CONFIG_TS_PATH = REPO_ROOT / "mobile-app" / "src" / "config" / "experimentConfig.ts"

APP_PACKAGE = "com.mobileflowexperiment"
APP_ACTIVITY = "com.mobileflowexperiment/.MainActivity"
REMOTE_CONFIG_SCOPE = "https://www.googleapis.com/auth/firebase.remoteconfig"

MARKER_PATTERN = re.compile(
    r"FLOW_ACTIVE=(?P<flow>\S+)\s+SRC=(?P<src>\S+)\s+TS=(?P<ts>\d+)"
)
APK_SIZE_PATTERN = re.compile(r"EXP_APK_SIZE_BYTES=(\d+)")

FLOW_TO_FLAGS: Dict[str, Dict[str, bool]] = {
    "flow_a": {"FF_A": True, "FF_B": False, "FF_C": False},
    "flow_b": {"FF_A": False, "FF_B": True, "FF_C": False},
    "flow_c": {"FF_A": False, "FF_B": False, "FF_C": True},
}

CSV_HEADERS = [
    "timestamp_iso",
    "pair_id",
    "scenario",
    "strategy",
    "flavor",
    "target_flow",
    "expected_src",
    "observed_src",
    "t0_ms",
    "t1_ms",
    "lead_time_s",
    "device_marker_ts_ms",
    "jenkins_build_number",
    "jenkins_duration_s",
    "apk_size_bytes",
    "git_commit",
    "notes",
]


def host_now_ms() -> int:
    return int(time.time() * 1000)


def run_cmd(cmd: list, cwd: Optional[Path] = None, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        capture_output=True,
        text=True,
        check=check,
    )


def adb_base(device_id: Optional[str]) -> list:
    adb_exe = "adb"
    if os.name == "nt":
        sdk_root = os.environ.get("ANDROID_HOME") or str(
            Path(os.environ.get("LOCALAPPDATA", "")) / "Android" / "Sdk"
        )
        candidate = Path(sdk_root) / "platform-tools" / "adb.exe"
        if candidate.exists():
            adb_exe = str(candidate)
    return [adb_exe, "-s", device_id] if device_id else [adb_exe]


def ensure_adb_device(device_id: Optional[str]) -> None:
    res = run_cmd(adb_base(device_id) + ["get-state"], check=False)
    if res.returncode != 0 or res.stdout.strip() != "device":
        raise RuntimeError(
            f"Perangkat Android tidak terdeteksi via ADB (stdout={res.stdout.strip()!r}, stderr={res.stderr.strip()!r})."
        )


def clear_logcat(device_id: Optional[str]) -> None:
    run_cmd(adb_base(device_id) + ["logcat", "-c"], check=True)


def wait_for_exp_marker(
    device_id: Optional[str],
    target_flow: str,
    expected_src: str,
    timeout_s: int,
) -> Tuple[int, str, int]:
    """
    Pantau `adb logcat -s EXP_MARKER` hingga menerima marker yang cocok dengan
    target_flow dan expected_src. Mengembalikan (t1_host_ms, observed_src, device_ts_ms).
    """
    cmd = adb_base(device_id) + ["logcat", "-v", "brief", "-s", "EXP_MARKER:I"]
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )

    deadline = time.monotonic() + timeout_s
    try:
        assert proc.stdout is not None
        while time.monotonic() < deadline:
            line = proc.stdout.readline()
            if not line:
                if proc.poll() is not None:
                    break
                time.sleep(0.05)
                continue

            match = MARKER_PATTERN.search(line)
            if not match:
                continue

            flow = match.group("flow")
            src = match.group("src")
            device_ts = int(match.group("ts"))

            if flow == target_flow and src == expected_src:
                t1_ms = host_now_ms()
                return t1_ms, src, device_ts

            print(
                f"[skip marker] FLOW_ACTIVE={flow} SRC={src} (menunggu {target_flow} / {expected_src})"
            )

        raise TimeoutError(
            f"Timeout ({timeout_s}s) menunggu EXP_MARKER FLOW_ACTIVE={target_flow} SRC={expected_src}."
        )
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()


def get_git_short_commit() -> str:
    res = run_cmd(["git", "rev-parse", "--short", "HEAD"], cwd=REPO_ROOT, check=False)
    return res.stdout.strip() if res.returncode == 0 else ""


def publish_remote_config_flag(
    project_id: str,
    service_account_path: str,
    rc_key: str,
    target_flow: str,
) -> int:
    """
    Publish JSON flow_feature_flags melalui Firebase Remote Config REST API.
    Mengembalikan t0_ms (jam host Windows) tepat saat publish sukses.
    """
    creds = service_account.Credentials.from_service_account_file(
        service_account_path,
        scopes=[REMOTE_CONFIG_SCOPE],
    )
    creds.refresh(GoogleAuthRequest())
    headers = {
        "Authorization": f"Bearer {creds.token}",
        "Accept-Encoding": "gzip",
    }

    url = f"https://firebaseremoteconfig.googleapis.com/v1/projects/{project_id}/remoteConfig"

    # 1. GET template + ETag saat ini
    get_resp = requests.get(url, headers=headers, timeout=30)
    get_resp.raise_for_status()
    etag = get_resp.headers.get("ETag")
    if not etag:
        raise RuntimeError("ETag tidak ditemukan dari respons GET Firebase Remote Config.")

    template = get_resp.json()
    parameters = template.setdefault("parameters", {})
    flag_json = json.dumps(FLOW_TO_FLAGS[target_flow])

    parameters[rc_key] = {
        "defaultValue": {"value": flag_json},
        "valueType": "JSON",
    }

    # 2. PUT template baru dengan If-Match ETag
    put_headers = {
        **headers,
        "Content-Type": "application/json; charset=UTF-8",
        "If-Match": etag,
    }
    put_resp = requests.put(url, headers=put_headers, json=template, timeout=30)
    put_resp.raise_for_status()

    # Catat T0 (jam host Windows) tepat saat publish API sukses
    return host_now_ms()


def update_compile_time_flags_and_push(target_flow: str, scenario: str, pair_id: int) -> None:
    """
    Opsional: update FLAG_KOMPILASI di experimentConfig.ts, commit, lalu push ke main.
    """
    flags = FLOW_TO_FLAGS[target_flow]
    content = CONFIG_TS_PATH.read_text(encoding="utf-8")

    replacement = (
        "FLAG_KOMPILASI: {\n"
        f"    FF_A: {'true' if flags['FF_A'] else 'false'},\n"
        f"    FF_B: {'true' if flags['FF_B'] else 'false'},\n"
        f"    FF_C: {'true' if flags['FF_C'] else 'false'},\n"
        "  },"
    )
    updated, count = re.subn(
        r"FLAG_KOMPILASI:\s*\{[^}]*\},",
        replacement,
        content,
        count=1,
    )
    if count != 1:
        raise RuntimeError(f"Gagal menemukan blok FLAG_KOMPILASI di {CONFIG_TS_PATH}")

    CONFIG_TS_PATH.write_text(updated, encoding="utf-8")
    run_cmd(["git", "add", str(CONFIG_TS_PATH.relative_to(REPO_ROOT))], cwd=REPO_ROOT)

    status = run_cmd(["git", "status", "--porcelain"], cwd=REPO_ROOT)
    if status.stdout.strip():
        msg = f"exp(version_release): {scenario} pair-{pair_id} -> {target_flow}"
        run_cmd(["git", "commit", "-m", msg], cwd=REPO_ROOT)


def get_jenkins_crumb_header(session: requests.Session, jenkins_url: str) -> Dict[str, str]:
    resp = session.get(f"{jenkins_url}/crumbIssuer/api/json", timeout=15)
    if resp.status_code == 200:
        data = resp.json()
        return {data["crumbRequestField"]: data["crumb"]}
    return {}


def trigger_and_wait_jenkins(
    jenkins_url: str,
    job_name: str,
    jenkins_user: str,
    jenkins_token: str,
    flavor: str,
    skip_distribute: bool,
    inject_google_services: bool,
    release_notes: str,
    timeout_s: int = 1800,
) -> Tuple[int, float, Optional[int], str]:
    """
    Trigger Jenkins build via REST API dan tunggu hingga selesai.
    Mengembalikan (build_number, jenkins_duration_s, apk_size_bytes, artifact_url).
    """
    session = requests.Session()
    session.auth = (jenkins_user, jenkins_token)
    crumb_headers = get_jenkins_crumb_header(session, jenkins_url)

    trigger_url = f"{jenkins_url}/job/{job_name}/buildWithParameters"
    params = {
        "BUILD_FLAVOR": flavor,
        "INJECT_GOOGLE_SERVICES": str(inject_google_services).lower(),
        "SKIP_DISTRIBUTE": str(skip_distribute).lower(),
        "RELEASE_NOTES": release_notes,
    }
    resp = session.post(trigger_url, params=params, headers=crumb_headers, timeout=30)
    resp.raise_for_status()

    queue_url = resp.headers.get("Location")
    if not queue_url:
        raise RuntimeError("Jenkins tidak mengembalikan header Location untuk queue item.")
    queue_api = f"{queue_url.rstrip('/')}/api/json"

    # Tunggu queue item mendapat build number
    build_number: Optional[int] = None
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        q_resp = session.get(queue_api, timeout=20)
        q_resp.raise_for_status()
        q_data = q_resp.json()
        executable = q_data.get("executable")
        if executable and executable.get("number"):
            build_number = int(executable["number"])
            print(f"[jenkins] Build #{build_number} dimulai...")
            break
        if q_data.get("cancelled"):
            raise RuntimeError("Jenkins build dibatalkan di antrean.")
        time.sleep(2)

    if build_number is None:
        raise TimeoutError("Timeout menunggu Jenkins mengeluarkan build number.")

    # Poll status build hingga selesai
    build_api = f"{jenkins_url}/job/{job_name}/{build_number}/api/json"
    build_data = {}
    while time.monotonic() < deadline:
        b_resp = session.get(build_api, timeout=20)
        b_resp.raise_for_status()
        build_data = b_resp.json()
        if not build_data.get("building", True):
            break
        time.sleep(5)

    result = build_data.get("result")
    if result != "SUCCESS":
        raise RuntimeError(f"Jenkins build #{build_number} gagal dengan status: {result}")

    jenkins_duration_s = round(build_data.get("duration", 0) / 1000.0, 3)

    # Ambil ukuran APK dari console log atau daftar artifact
    console_resp = session.get(f"{jenkins_url}/job/{job_name}/{build_number}/consoleText", timeout=30)
    apk_size_bytes: Optional[int] = None
    if console_resp.status_code == 200:
        m = APK_SIZE_PATTERN.search(console_resp.text)
        if m:
            apk_size_bytes = int(m.group(1))

    apk_artifact_path = None
    for art in build_data.get("artifacts", []):
        rel = art.get("relativePath", "")
        if rel.endswith(".apk"):
            apk_artifact_path = rel
            break

    if not apk_artifact_path:
        raise RuntimeError(f"Artefak APK tidak ditemukan pada Jenkins build #{build_number}.")

    artifact_url = f"{jenkins_url}/job/{job_name}/{build_number}/artifact/{apk_artifact_path}"
    return build_number, jenkins_duration_s, apk_size_bytes, artifact_url


def install_and_launch_apk(
    apk_path: Path,
    device_id: Optional[str],
    clear_logs_before_launch: bool = True,
) -> int:
    if not apk_path.exists():
        raise FileNotFoundError(f"File APK tidak ditemukan: {apk_path}")
    apk_size = apk_path.stat().st_size
    print(f"[adb] Installing APK ({apk_size} bytes) dari {apk_path}...")
    run_cmd(adb_base(device_id) + ["install", "-r", str(apk_path)], check=True)
    if clear_logs_before_launch:
        clear_logcat(device_id)
    run_cmd(adb_base(device_id) + ["shell", "am", "force-stop", APP_PACKAGE], check=False)
    run_cmd(adb_base(device_id) + ["shell", "am", "start", "-W", "-n", APP_ACTIVITY], check=True)
    return apk_size


def download_and_install_apk(
    artifact_url: str,
    jenkins_user: str,
    jenkins_token: str,
    device_id: Optional[str],
) -> int:
    """
    Unduh APK dari Jenkins artifact, install via `adb install -r`, lalu buka aplikasi.
    Mengembalikan ukuran file APK lokal (bytes) sebagai cadangan jika log belum memilikinya.
    """
    with tempfile.TemporaryDirectory() as tmpdir:
        apk_file = Path(tmpdir) / "app-release.apk"
        with requests.get(
            artifact_url,
            auth=(jenkins_user, jenkins_token),
            stream=True,
            timeout=120,
        ) as r:
            r.raise_for_status()
            with apk_file.open("wb") as f:
                for chunk in r.iter_content(chunk_size=1024 * 256):
                    if chunk:
                        f.write(chunk)

        return install_and_launch_apk(apk_file, device_id, clear_logs_before_launch=True)


def append_csv_row(csv_path: Path, row: Dict[str, object]) -> None:
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    file_exists = csv_path.exists() and csv_path.stat().st_size > 0
    with csv_path.open("a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_HEADERS)
        if not file_exists:
            writer.writeheader()
        writer.writerow(row)


def run_feature_flag(args: argparse.Namespace) -> None:
    if not args.service_account or not Path(args.service_account).exists():
        raise FileNotFoundError(
            "Service Account JSON tidak ditemukan. Set --service-account atau env GOOGLE_APPLICATION_CREDENTIALS."
        )

    ensure_adb_device(args.device_id)

    # Opsional: pasang ulang APK flavor `flagged` & buka app SEBELUM reset logcat dan T0
    if args.flagged_apk:
        install_and_launch_apk(
            Path(args.flagged_apk),
            args.device_id,
            clear_logs_before_launch=False,
        )
        if args.app_warmup_wait > 0:
            print(
                f"[feature_flag] Menunggu {args.app_warmup_wait}s agar listener real-time Firebase aktif..."
            )
            time.sleep(args.app_warmup_wait)

    clear_logcat(args.device_id)

    print(
        f"[feature_flag] Publishing {args.rc_key}={FLOW_TO_FLAGS[args.target_flow]} "
        f"ke project {args.firebase_project_id}..."
    )
    t0_ms = publish_remote_config_flag(
        project_id=args.firebase_project_id,
        service_account_path=args.service_account,
        rc_key=args.rc_key,
        target_flow=args.target_flow,
    )
    print(f"[feature_flag] Publish sukses -> t0_ms={t0_ms}. Menunggu EXP_MARKER (SRC=remote_config_realtime)...")

    expected_src = "remote_config_realtime"
    t1_ms, observed_src, device_ts_ms = wait_for_exp_marker(
        device_id=args.device_id,
        target_flow=args.target_flow,
        expected_src=expected_src,
        timeout_s=args.timeout,
    )
    lead_time_s = round((t1_ms - t0_ms) / 1000.0, 3)

    row = {
        "timestamp_iso": datetime.now(timezone.utc).isoformat(),
        "pair_id": args.pair_id,
        "scenario": args.scenario,
        "strategy": "feature_flag",
        "flavor": "flagged",
        "target_flow": args.target_flow,
        "expected_src": expected_src,
        "observed_src": observed_src,
        "t0_ms": t0_ms,
        "t1_ms": t1_ms,
        "lead_time_s": lead_time_s,
        "device_marker_ts_ms": device_ts_ms,
        "jenkins_build_number": "",
        "jenkins_duration_s": 0.0,
        "apk_size_bytes": "",
        "git_commit": get_git_short_commit(),
        "notes": args.notes,
    }
    append_csv_row(Path(args.csv_path), row)
    print(f"[DONE] feature_flag {args.scenario} pair-{args.pair_id}: lead_time_s={lead_time_s}s -> {args.csv_path}")


def run_version_release(args: argparse.Namespace) -> None:
    if not args.jenkins_user or not args.jenkins_token:
        raise RuntimeError(
            "Credential Jenkins belum diset. Set --jenkins-user & --jenkins-token (atau env JENKINS_USER & JENKINS_TOKEN)."
        )

    ensure_adb_device(args.device_id)

    if args.auto_edit_config:
        update_compile_time_flags_and_push(args.target_flow, args.scenario, args.pair_id)

    # Catat T0 (jam host Windows) tepat saat git push + trigger Jenkins dimulai
    t0_ms = host_now_ms()
    if not args.skip_git_push:
        print("[version_release] Menjalankan git push origin main...")
        run_cmd(["git", "push", "origin", "main"], cwd=REPO_ROOT, check=True)

    release_notes = args.notes or f"{args.scenario} pair-{args.pair_id} -> {args.target_flow}"
    print(f"[version_release] Trigger Jenkins REST API (flavor={args.flavor}, skip_distribute={args.skip_distribute})...")
    build_number, jenkins_duration_s, apk_size_bytes, artifact_url = trigger_and_wait_jenkins(
        jenkins_url=args.jenkins_url.rstrip("/"),
        job_name=args.jenkins_job,
        jenkins_user=args.jenkins_user,
        jenkins_token=args.jenkins_token,
        flavor=args.flavor,
        skip_distribute=args.skip_distribute,
        inject_google_services=args.inject_google_services,
        release_notes=release_notes,
        timeout_s=args.jenkins_timeout,
    )

    installed_apk_size = download_and_install_apk(
        artifact_url=artifact_url,
        jenkins_user=args.jenkins_user,
        jenkins_token=args.jenkins_token,
        device_id=args.device_id,
    )
    if apk_size_bytes is None:
        apk_size_bytes = installed_apk_size

    expected_src = "compile_time"
    print(f"[version_release] Menunggu EXP_MARKER FLOW_ACTIVE={args.target_flow} SRC={expected_src}...")
    t1_ms, observed_src, device_ts_ms = wait_for_exp_marker(
        device_id=args.device_id,
        target_flow=args.target_flow,
        expected_src=expected_src,
        timeout_s=args.timeout,
    )
    lead_time_s = round((t1_ms - t0_ms) / 1000.0, 3)

    row = {
        "timestamp_iso": datetime.now(timezone.utc).isoformat(),
        "pair_id": args.pair_id,
        "scenario": args.scenario,
        "strategy": "version_release",
        "flavor": args.flavor,
        "target_flow": args.target_flow,
        "expected_src": expected_src,
        "observed_src": observed_src,
        "t0_ms": t0_ms,
        "t1_ms": t1_ms,
        "lead_time_s": lead_time_s,
        "device_marker_ts_ms": device_ts_ms,
        "jenkins_build_number": build_number,
        "jenkins_duration_s": jenkins_duration_s,
        "apk_size_bytes": apk_size_bytes,
        "git_commit": get_git_short_commit(),
        "notes": args.notes,
    }
    append_csv_row(Path(args.csv_path), row)
    print(
        f"[DONE] version_release {args.scenario} pair-{args.pair_id}: "
        f"lead_time_s={lead_time_s}s (jenkins={jenkins_duration_s}s, apk={apk_size_bytes}B) -> {args.csv_path}"
    )


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Catat metrik T0/T1 eksperimen Feature Flag vs Version Release ke CSV."
    )
    p.add_argument("--strategy", required=True, choices=["feature_flag", "version_release"])
    p.add_argument("--scenario", required=True, help="Contoh: S1, S2, S3")
    p.add_argument("--pair-id", required=True, type=int, help="Nomor pasangan data (1..N)")
    p.add_argument("--target-flow", required=True, choices=["flow_a", "flow_b", "flow_c"])
    p.add_argument("--csv-path", default=str(DEFAULT_CSV_PATH))
    p.add_argument("--device-id", default=None, help="Serial ADB perangkat (opsional jika hanya 1 HP)")
    p.add_argument("--timeout", type=int, default=120, help="Timeout tunggu EXP_MARKER (detik)")
    p.add_argument("--notes", default="")

    # Firebase Remote Config REST API
    p.add_argument(
        "--firebase-project-id",
        default=os.environ.get("FIREBASE_PROJECT_ID", "mobile-flow-experiment"),
    )
    p.add_argument(
        "--service-account",
        default=os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", ""),
    )
    p.add_argument("--rc-key", default="flow_feature_flags")
    p.add_argument(
        "--flagged-apk",
        default=None,
        help="Opsional: path APK flavor flagged untuk dipasang & dibuka via ADB sebelum reset logcat dan T0",
    )
    p.add_argument(
        "--app-warmup-wait",
        type=float,
        default=3.0,
        help="Jeda (detik) setelah membuka --flagged-apk agar listener onConfigUpdate siap sebelum T0",
    )

    # Jenkins REST API
    p.add_argument("--jenkins-url", default=os.environ.get("JENKINS_URL", "http://localhost:8080"))
    p.add_argument("--jenkins-job", default=os.environ.get("JENKINS_JOB", "mobile-flow-experiment"))
    p.add_argument("--jenkins-user", default=os.environ.get("JENKINS_USER", ""))
    p.add_argument("--jenkins-token", default=os.environ.get("JENKINS_TOKEN", ""))
    p.add_argument("--flavor", default="baseline", choices=["baseline", "flagged"])
    p.add_argument("--skip-distribute", action="store_true", help="Set jika Stage 3 Distribute dilewati")
    p.add_argument("--inject-google-services", action="store_true")
    p.add_argument("--skip-git-push", action="store_true")
    p.add_argument("--auto-edit-config", action="store_true", help="Otomatis ubah FLAG_KOMPILASI & commit sebelum push")
    p.add_argument("--jenkins-timeout", type=int, default=1800)
    return p


def main() -> int:
    args = build_parser().parse_args()
    try:
        if args.strategy == "feature_flag":
            run_feature_flag(args)
        else:
            run_version_release(args)
        return 0
    except Exception as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
