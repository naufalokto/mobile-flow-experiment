export type FlowKey = 'StandardFlow' | 'PromoFlow' | 'EmergencyFlow';

export type ReleaseStrategy = 'feature_flag' | 'version_release';

export const VALID_FLOW_KEYS: readonly FlowKey[] = [
  'StandardFlow',
  'PromoFlow',
  'EmergencyFlow',
] as const;

export function isValidFlowKey(value: string): value is FlowKey {
  return (VALID_FLOW_KEYS as readonly string[]).includes(value);
}

/**
 * Experiment Release Configuration (Trunk-Based Development).
 *
 * Strategy 1 (`version_release`):
 *   Set RELEASE_STRATEGY = 'version_release' and update COMPILE_TIME_FLOW
 *   (e.g., 'StandardFlow' -> 'PromoFlow' for S2, or revert to 'StandardFlow' for S3),
 *   then commit & push to `main` to trigger the 4-stage Jenkins pipeline.
 *
 * Strategy 2 (`feature_flag`):
 *   Keep RELEASE_STRATEGY = 'feature_flag'. Active flow is controlled at runtime
 *   via Firebase Remote Config key `active_flow_key` without rebuilding the APK.
 */
export const EXPERIMENT_CONFIG: {
  readonly RELEASE_STRATEGY: ReleaseStrategy;
  readonly COMPILE_TIME_FLOW: FlowKey;
  readonly REMOTE_CONFIG_KEY: string;
  readonly DEFAULT_FLOW: FlowKey;
  readonly REMOTE_CONFIG_MIN_FETCH_INTERVAL_MS: number;
} = {
  RELEASE_STRATEGY: 'feature_flag',
  COMPILE_TIME_FLOW: 'StandardFlow',
  REMOTE_CONFIG_KEY: 'active_flow_key',
  DEFAULT_FLOW: 'StandardFlow',
  // 0 ms allows immediate fetch in controlled experiment (30s cooldown enforced externally)
  REMOTE_CONFIG_MIN_FETCH_INTERVAL_MS: 0,
};
