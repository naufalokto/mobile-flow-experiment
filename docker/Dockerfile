FROM jenkins/jenkins:lts-jdk21

USER root

ENV DEBIAN_FRONTEND=noninteractive
ENV ANDROID_HOME=/opt/android-sdk
ENV ANDROID_SDK_ROOT=/opt/android-sdk
ENV GRADLE_USER_HOME=/var/jenkins_home/.gradle
ENV NPM_CONFIG_CACHE=/var/jenkins_home/.npm
ENV PATH="${ANDROID_HOME}/cmdline-tools/latest/bin:${ANDROID_HOME}/platform-tools:${ANDROID_HOME}/build-tools/37.0.0:${PATH}"

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    gnupg \
    unzip \
    xz-utils \
    zip \
    && rm -rf /var/lib/apt/lists/*

# node 24 + firebase cli
RUN curl -fsSL https://deb.nodesource.com/setup_24.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && npm install -g firebase-tools@13.31.2 \
    && rm -rf /var/lib/apt/lists/* /root/.npm

# android sdk & ndk (sesuai android/build.gradle)
ARG CMDLINE_TOOLS_URL="https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
RUN mkdir -p "${ANDROID_HOME}/cmdline-tools" \
    && curl -fsSL "${CMDLINE_TOOLS_URL}" -o /tmp/cmdline-tools.zip \
    && unzip -q /tmp/cmdline-tools.zip -d "${ANDROID_HOME}/cmdline-tools" \
    && mv "${ANDROID_HOME}/cmdline-tools/cmdline-tools" "${ANDROID_HOME}/cmdline-tools/latest" \
    && rm -f /tmp/cmdline-tools.zip

RUN yes | sdkmanager --sdk_root="${ANDROID_HOME}" --licenses > /dev/null 2>&1 || true \
    && sdkmanager --sdk_root="${ANDROID_HOME}" --install \
        "platform-tools" \
        "platforms;android-37" \
        "platforms;android-36" \
        "build-tools;37.0.0" \
        "ndk;27.1.12297006" \
        "cmake;3.22.1"

RUN mkdir -p "${GRADLE_USER_HOME}" "${NPM_CONFIG_CACHE}" \
    && chown -R jenkins:jenkins "${ANDROID_HOME}" "${GRADLE_USER_HOME}" "${NPM_CONFIG_CACHE}"

USER jenkins
