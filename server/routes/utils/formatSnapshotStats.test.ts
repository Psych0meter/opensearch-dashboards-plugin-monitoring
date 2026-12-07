import { formatSnapshotStats } from './formatSnapshotStats';

describe('formatSnapshotStats', () => {
  it('keeps only the fields the UI shows', () => {
    const result = formatSnapshotStats({
      snapshots: [
        {
          snapshot: 'snap-1',
          repository: 'repo',
          uuid: 'abc',
          state: 'STARTED',
          shards_stats: { done: 2, total: 5 },
          stats: {
            total: { size_in_bytes: 1000 },
            incremental: { size_in_bytes: 400 },
            time_in_millis: 1500,
            start_time_in_millis: 1700000000000,
          },
          // Extra upstream detail must never be forwarded.
          indices: { secret_index: {} },
        } as never,
      ],
    });

    expect(result).toEqual([
      {
        snapshot: 'snap-1',
        repository: 'repo',
        uuid: 'abc',
        state: 'STARTED',
        shards_stats: { done: 2, total: 5 },
        total_size_in_bytes: 1000,
        incremental_size_in_bytes: 400,
        duration_in_millis: 1500,
        start_time_in_millis: 1700000000000,
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('secret_index');
  });

  it('tolerates missing sections and negative values', () => {
    expect(formatSnapshotStats({ snapshots: [{}] })).toEqual([
      {
        snapshot: '-',
        repository: '-',
        uuid: null,
        state: '-',
        shards_stats: { done: 0, total: 0 },
        total_size_in_bytes: 0,
        incremental_size_in_bytes: 0,
        duration_in_millis: 0,
        start_time_in_millis: null,
      },
    ]);
    expect(formatSnapshotStats({ snapshots: [{ stats: { total: { size_in_bytes: -1 } } }] })[0]
      .total_size_in_bytes).toBe(0);
  });

  it('returns an empty list for empty or invalid responses', () => {
    expect(formatSnapshotStats(undefined)).toEqual([]);
    expect(formatSnapshotStats(null)).toEqual([]);
    expect(formatSnapshotStats({})).toEqual([]);
    expect(formatSnapshotStats({ snapshots: 'nope' as never })).toEqual([]);
  });
});
