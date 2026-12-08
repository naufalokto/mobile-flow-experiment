import {
  EXPERIMENT_CONFIG,
  FlowKey,
  isValidFlowKey,
} from '../config/experimentConfig';

type RemoteConfigInstance = {
  setConfigSettings: (settings: {
    minimumFetchIntervalMillis: number;
  }) => Promise<void>;
  setDefaults: (defaults: Record<string, string>) => Promise<null>;
  fetchAndActivate: () => Promise<boolean>;
  activate: () => Promise<boolean>;
  getString: (key: string) => string;
  onConfigUpdated?: (
    listener: (
      event?: { updatedKeys?: string[] },
      error?: Error,
    ) => void | Promise<void>,
  ) => () => void;
};

function getRemoteConfigInstance(): RemoteConfigInstance | null {
  try {
    // Lazy require so baseline flavor or Jest tests without native Firebase still work cleanly
    const mod = require('@react-native-firebase/remote-config');
    const remoteConfigFn = mod?.default ?? mod;
    if (typeof remoteConfigFn === 'function') {
      return remoteConfigFn() as RemoteConfigInstance;
    }
    return null;
  } catch {
    return null;
  }
}

export function readActiveFlowFromRemoteConfig(
  fallback: FlowKey = EXPERIMENT_CONFIG.DEFAULT_FLOW,
): FlowKey {
  const rc = getRemoteConfigInstance();
  if (!rc) {
    return fallback;
  }
  const value = rc.getString(EXPERIMENT_CONFIG.REMOTE_CONFIG_KEY)?.trim();
  return isValidFlowKey(value) ? value : fallback;
}

export async function initializeAndFetchFlow(
  defaultFlow: FlowKey = EXPERIMENT_CONFIG.DEFAULT_FLOW,
): Promise<{ flow: FlowKey; fetched: boolean; error?: string }> {
  const rc = getRemoteConfigInstance();
  if (!rc) {
    return {
      flow: defaultFlow,
      fetched: false,
      error: 'Remote Config native module unavailable (baseline flavor or test)',
    };
  }

  try {
    await rc.setConfigSettings({
      minimumFetchIntervalMillis:
        EXPERIMENT_CONFIG.REMOTE_CONFIG_MIN_FETCH_INTERVAL_MS,
    });
    await rc.setDefaults({
      [EXPERIMENT_CONFIG.REMOTE_CONFIG_KEY]: defaultFlow,
    });
    const fetched = await rc.fetchAndActivate();
    const flow = readActiveFlowFromRemoteConfig(defaultFlow);
    return { flow, fetched };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      flow: readActiveFlowFromRemoteConfig(defaultFlow),
      fetched: false,
      error: message,
    };
  }
}

export async function manualFetchFlow(
  fallback: FlowKey = EXPERIMENT_CONFIG.DEFAULT_FLOW,
): Promise<{ flow: FlowKey; fetched: boolean; error?: string }> {
  const rc = getRemoteConfigInstance();
  if (!rc) {
    return {
      flow: fallback,
      fetched: false,
      error: 'Remote Config native module unavailable',
    };
  }

  try {
    const fetched = await rc.fetchAndActivate();
    const flow = readActiveFlowFromRemoteConfig(fallback);
    return { flow, fetched };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      flow: fallback,
      fetched: false,
      error: message,
    };
  }
}

export function subscribeToRemoteFlowUpdates(
  onFlowUpdated: (flow: FlowKey) => void,
  onError?: (error: string) => void,
): () => void {
  const rc = getRemoteConfigInstance();
  if (!rc || typeof rc.onConfigUpdated !== 'function') {
    return () => {};
  }

  try {
    const unsubscribe = rc.onConfigUpdated(async (_event, error) => {
      if (error) {
        onError?.(error.message);
        return;
      }
      try {
        await rc.activate();
        const nextFlow = readActiveFlowFromRemoteConfig(
          EXPERIMENT_CONFIG.DEFAULT_FLOW,
        );
        onFlowUpdated(nextFlow);
      } catch (activateErr) {
        const message =
          activateErr instanceof Error
            ? activateErr.message
            : String(activateErr);
        onError?.(message);
      }
    });
    return typeof unsubscribe === 'function' ? unsubscribe : () => {};
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    onError?.(message);
    return () => {};
  }
}
