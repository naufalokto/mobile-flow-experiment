// pipeline build APK React Native + Firebase App Distribution
pipeline {
    agent any

    parameters {
        choice(name: 'BUILD_FLAVOR', choices: ['flagged', 'baseline'], description: 'Flavor Android yang dibuild')
        booleanParam(name: 'INJECT_GOOGLE_SERVICES', defaultValue: false, description: 'Copy google-services.json dari Jenkins credentials')
        booleanParam(name: 'SKIP_DISTRIBUTE', defaultValue: true, description: 'Lewati upload ke Firebase App Distribution')
        string(name: 'TESTER_GROUPS', defaultValue: 'testers', description: 'Grup tester Firebase App Distribution')
        string(name: 'RELEASE_NOTES', defaultValue: '', description: 'Catatan rilis (opsional)')
    }

    environment {
        VERSION_CODE = "${env.BUILD_NUMBER}"
        VERSION_NAME = "1.0.${env.BUILD_NUMBER}"
        GRADLE_USER_HOME = '/var/jenkins_home/.gradle'
        NPM_CONFIG_CACHE = '/var/jenkins_home/.npm'
        ANDROID_HOME = '/opt/android-sdk'
        ANDROID_SDK_ROOT = '/opt/android-sdk'
    }

    options {
        timestamps()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '40'))
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                sh '''
                    set -e
                    echo "commit=$(git rev-parse --short HEAD) branch=$(git rev-parse --abbrev-ref HEAD)"
                    echo "flavor=${BUILD_FLAVOR} version=${VERSION_NAME} (${VERSION_CODE})"
                    java -version
                    node -v
                '''
            }
        }

        stage('Build APK') {
            steps {
                dir('mobile-app') {
                    script {
                        def flavor = params.BUILD_FLAVOR
                        def flavorTask = flavor.capitalize()
                        def apkPath = "android/app/build/outputs/apk/${flavor}/release/app-${flavor}-release.apk"

                        if (params.INJECT_GOOGLE_SERVICES) {
                            withCredentials([
                                file(credentialsId: 'firebase-google-services-json', variable: 'GOOGLE_SERVICES_FILE')
                            ]) {
                                sh 'cp "$GOOGLE_SERVICES_FILE" android/app/google-services.json'
                            }
                        }

                        sh """
                            set -e
                            npm ci
                            chmod +x android/gradlew
                            cd android
                            ./gradlew assemble${flavorTask}Release --no-daemon
                        """

                        sh """
                            set -e
                            test -f "${apkPath}"
                            APK_BYTES=\$(stat -c%s "${apkPath}")
                            echo "EXP_APK_FLAVOR=${flavor}"
                            echo "EXP_APK_VERSION_CODE=${env.VERSION_CODE}"
                            echo "EXP_APK_SIZE_BYTES=\${APK_BYTES}"
                            ls -lh "${apkPath}"
                        """

                        archiveArtifacts artifacts: apkPath, fingerprint: true
                    }
                }
            }
        }

        stage('Distribute') {
            when {
                expression { return !params.SKIP_DISTRIBUTE }
            }
            steps {
                dir('mobile-app') {
                    script {
                        def flavor = params.BUILD_FLAVOR
                        def apkPath = "android/app/build/outputs/apk/${flavor}/release/app-${flavor}-release.apk"
                        def commitShort = env.GIT_COMMIT ? env.GIT_COMMIT.take(7) : 'local'
                        def notes = params.RELEASE_NOTES?.trim() ?: "Build #${env.BUILD_NUMBER} (${flavor}) - ${commitShort}"

                        withCredentials([
                            file(credentialsId: 'firebase-service-account-json', variable: 'GOOGLE_APPLICATION_CREDENTIALS'),
                            string(credentialsId: 'firebase-android-app-id', variable: 'FIREBASE_ANDROID_APP_ID')
                        ]) {
                            withEnv(["EXP_RELEASE_NOTES=${notes}"]) {
                                sh """
                                    set -e
                                    firebase appdistribution:distribute "${apkPath}" \
                                        --app "\$FIREBASE_ANDROID_APP_ID" \
                                        --groups "${params.TESTER_GROUPS}" \
                                        --release-notes "\$EXP_RELEASE_NOTES"
                                """
                            }
                        }
                    }
                }
            }
        }
    }

    post {
        always {
            dir('mobile-app') {
                sh 'rm -f android/app/google-services.json || true'
            }
        }
        success {
            echo "Build #${env.BUILD_NUMBER} (${params.BUILD_FLAVOR}) sukses."
        }
        failure {
            echo "Build #${env.BUILD_NUMBER} (${params.BUILD_FLAVOR}) gagal."
        }
    }
}
