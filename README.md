# mobile-flow-experiment

Repo eksperimen skripsi untuk membandingkan waktu rilis antara **Firebase Feature Flags (Remote Config)** dan **Application Version Releases (Jenkins CI/CD + Firebase App Distribution)** di satu branch `main`.

## Isi Folder

- `mobile-app/` — aplikasi React Native 0.88.2 (bare CLI, TypeScript) dengan 3 alur lokal (`flow_a`, `flow_b`, `flow_c`), evaluator flag di `src/config/experimentConfig.ts`, service Remote Config v27 di `src/services/remoteConfigService.ts`, dan native module `ExpMarkerModule.kt` untuk nulis log `EXP_MARKER`.
- `docker/` — `Dockerfile` dan `docker-compose.yml` untuk jalanin Jenkins lokal (OpenJDK 21, Node 24, Android SDK, `firebase-tools`).
- `experiment_harness/` — script Python untuk ambil data eksperimen (`record_run.py`) dan hitung uji statistik (`analyze_stats.py`). Hasil CSV masuk ke `experiment_harness/results/`.
- `Jenkinsfile` — pipeline Jenkins 3 stage (`Checkout` -> `Build APK` -> `Distribute`).

## Versi Tools yang Dipakai

- React Native `0.88.2`, React `19.3.0`, TypeScript `^6.0.3` (New Arch + Hermes)
- `@react-native-firebase/app` & `@react-native-firebase/remote-config` `^27.2.0`
- Node.js `24.x`, OpenJDK `21 LTS`, Gradle `9.4.1`, Kotlin `2.2.0`
- Android SDK API `37` (`targetSdk 36`, `minSdk 24`), Build-Tools `37.0.0`, NDK `27.1.12297006`, ABI `arm64-v8a`
- Jenkins `lts-jdk21`, `firebase-tools@13.31.2`, Docker Desktop
- Python `3.12+` (`requests`, `google-auth`, `scipy`, `numpy`) + `adb`

## File yang Perlu Disiapkan Manual (Tidak Masuk Git)

1. `mobile-app/android/app/google-services.json` — download dari Firebase Console untuk package `com.mobileflowexperiment`.
2. File Service Account JSON Firebase — download dari *Project Settings -> Service accounts -> Generate new private key*, simpan di luar folder repo (misalnya `C:\dev\secrets\firebase-service-account.json`).
3. Parameter Remote Config di Firebase Console bernama `flow_feature_flags` (tipe JSON), isi default:
   ```json
   {"FF_A": true, "FF_B": false, "FF_C": false}
   ```

## Cara Menjalankan

### 1. Setup & Tes Aplikasi (`mobile-app/`)

```powershell
cd mobile-app
npm ci
npx tsc --noEmit
npm test -- --verbose
```

Kalau mau run langsung ke HP Android lewat USB:

```powershell
adb devices
npx react-native run-android --mode=flaggedDebug   # mode feature_flag
npx react-native run-android --mode=baselineDebug  # mode version_release
```

### 2. Jalanin Jenkins di Docker (`docker/`)

Pastikan Docker Desktop sudah nyala, lalu:

```powershell
cd docker
docker compose up -d --build
docker exec mobile-flow-jenkins cat /var/jenkins_home/secrets/initialAdminPassword
```

Buka `http://localhost:8080`, buat Pipeline job yang mengarah ke `Jenkinsfile` di branch `*/main`, lalu tambahkan 3 credentials ini di Jenkins:
- `firebase-google-services-json` (Secret file: `google-services.json`)
- `firebase-service-account-json` (Secret file: Service Account JSON)
- `firebase-android-app-id` (Secret text: App ID Android dari Firebase)

### 3. Ambil Data Eksperimen (`experiment_harness/record_run.py`)

Install library Python dulu:

```powershell
pip install -r experiment_harness/requirements.txt
```

Set environment variable di PowerShell sebelum mulai run:

```powershell
$env:FIREBASE_PROJECT_ID = "mobile-flow-experiment"
$env:GOOGLE_APPLICATION_CREDENTIALS = "C:\dev\secrets\firebase-service-account.json"
$env:JENKINS_URL = "http://localhost:8080"
$env:JENKINS_JOB = "mobile-flow-experiment"
$env:JENKINS_USER = "<user-jenkins>"
$env:JENKINS_TOKEN = "<api-token-jenkins>"
```

Contoh jalanin 1 pasang data (skenario `S1`, pindah ke `flow_b`, pasangan ke-1):

```powershell
# Feature Flag (publish lewat Remote Config REST API, tunggu EXP_MARKER SRC=remote_config_realtime)
python experiment_harness/record_run.py --strategy feature_flag --scenario S1 --pair-id 1 --target-flow flow_b --flagged-apk mobile-app/android/app/build/outputs/apk/flagged/release/app-flagged-release.apk

# Version Release (auto ubah FLAG_KOMPILASI, commit, push, trigger Jenkins API, install APK, tunggu SRC=compile_time)
python experiment_harness/record_run.py --strategy version_release --scenario S1 --pair-id 1 --target-flow flow_b --auto-edit-config
```

# Atau jalankan otomatis sekaligus pakai run_batch.py (otomatis selang-seling, cooldown 35 detik, & auto-resume):
# Pilot 3 pasang (18 run — simpan terpisah di pilot_runs.csv agar tidak tercampur ke dataset utama):
python experiment_harness/run_batch.py --start-pair 1 --end-pair 3 --ensure-initial-flow-a --csv-path experiment_harness/results/pilot_runs.csv --flagged-apk mobile-app/android/app/build/outputs/apk/flagged/release/app-flagged-release.apk

# Eksperimen penuh 20 pasang (120 run — mulai bersih di experiment_runs.csv):
python experiment_harness/run_batch.py --start-pair 1 --end-pair 20 --ensure-initial-flow-a --flagged-apk mobile-app/android/app/build/outputs/apk/flagged/release/app-flagged-release.apk

Catatan: `t0_ms` dan `t1_ms` sama-sama pakai jam laptop Windows biar tidak ada selisih jam antara laptop dan HP. Kasih jeda sekitar 30-60 detik antar run `feature_flag` supaya tidak kena limit dari Firebase.

### 4. Hitung Statistik (`experiment_harness/analyze_stats.py`)

```powershell
python experiment_harness/analyze_stats.py
```

Script ini menghitung Mean, SD, Median, IQR, uji normalitas Shapiro-Wilk, Wilcoxon Signed-Rank Test (two-tailed, alpha = 0.05), dan effect size `r` per skenario, lalu simpan hasilnya ke `experiment_harness/results/stats_summary.csv`.
