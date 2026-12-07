import { RunningSnapshot } from '../../../common/types';
import { toNullableNumber, toNullableString, toNumber } from './common';
import { RawSnapshotStatus } from './raw_types';

/**
 * Reduces the Snapshot Status API response to the few fields the UI shows.
 * The raw response carries per-index and per-shard detail that can be very
 * large and exposes index names, so none of it is forwarded to the browser.
 */
export function formatSnapshotStats(
  rawData: RawSnapshotStatus | null | undefined
): RunningSnapshot[] {
  const snapshots = Array.isArray(rawData?.snapshots) ? rawData.snapshots : [];

  return snapshots.map((snap) => ({
    snapshot: toNullableString(snap?.snapshot) ?? '-',
    repository: toNullableString(snap?.repository) ?? '-',
    uuid: toNullableString(snap?.uuid),
    state: toNullableString(snap?.state) ?? '-',
    shards_stats: {
      done: toNumber(snap?.shards_stats?.done),
      total: toNumber(snap?.shards_stats?.total),
    },
    total_size_in_bytes: toNumber(snap?.stats?.total?.size_in_bytes),
    incremental_size_in_bytes: toNumber(snap?.stats?.incremental?.size_in_bytes),
    duration_in_millis: toNumber(snap?.stats?.time_in_millis),
    start_time_in_millis: toNullableNumber(snap?.stats?.start_time_in_millis),
  }));
}
