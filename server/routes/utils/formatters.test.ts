import { formatNodeStats } from './formatNodeStats';
import { formatClusterStats } from './formatClusterStats';
import { formatRecoveryStats } from './formatRecoveryStats';
import { calculatePercentage } from './common';

describe('calculatePercentage', () => {
  it('rounds to two decimals and guards against zero or invalid totals', () => {
    expect(calculatePercentage(1, 3)).toBe(33.33);
    expect(calculatePercentage(5, 0)).toBe(0);
    expect(calculatePercentage(NaN, 10)).toBe(0);
  });
});

describe('formatNodeStats', () => {
  const fullNode = {
    name: 'os-data-01',
    host: '10.0.0.1',
    ip: '10.0.0.1',
    transport_address: '10.0.0.1:9300',
    roles: ['data', 'ingest'],
    attributes: { zone: 'eu-1a' },
    os: {
      cpu: { percent: 12 },
      mem: { used_in_bytes: 50, total_in_bytes: 100 },
      swap: { used_in_bytes: 0, total_in_bytes: 0 },
    },
    fs: { total: { total_in_bytes: 200, free_in_bytes: 150 } },
    jvm: { uptime_in_millis: 60000, mem: { heap_used_in_bytes: 30, heap_max_in_bytes: 120 } },
  };

  it('formats a complete node and merges version and HTTP address from node info', () => {
    const [result] = formatNodeStats(
      { abc: fullNode },
      { abc: { version: '3.9.0', http: { publish_address: 'os-data-01/10.0.0.1:9200' } } }
    );
    expect(result).toEqual({
      id: 'abc',
      name: 'os-data-01',
      host: '10.0.0.1',
      ip: '10.0.0.1',
      transport_address: '10.0.0.1:9300',
      http_address: 'os-data-01/10.0.0.1:9200',
      version: '3.9.0',
      roles: ['data', 'ingest'],
      zone: 'eu-1a',
      uptime: 60000,
      cpu: { percent: 12 },
      mem: { total: 100, used: 50, percent: 50 },
      heap: { total: 120, used: 30, percent: 25 },
      swap: { total: 0, used: 0, percent: 0 },
      fs: { total: 200, used: 50, percent: 25 },
    });
  });

  it('keeps a node with missing stats sections instead of throwing', () => {
    const [result] = formatNodeStats({ xyz: { name: 'starting-node' } }, {});
    expect(result.name).toBe('starting-node');
    expect(result.roles).toEqual([]);
    expect(result.zone).toBeNull();
    expect(result.uptime).toBeNull();
    expect(result.version).toBeNull();
    expect(result.cpu.percent).toBe(0);
    expect(result.mem).toEqual({ total: 0, used: 0, percent: 0 });
    expect(result.fs).toEqual({ total: 0, used: 0, percent: 0 });
  });

  it('treats OpenSearch\'s -1 "unavailable" values as zero rather than negative sizes', () => {
    const [result] = formatNodeStats({
      n: {
        name: 'n',
        os: { cpu: { percent: -1 }, mem: { used_in_bytes: -1, total_in_bytes: -1 } },
        fs: { total: { total_in_bytes: -1, free_in_bytes: -1 } },
      },
    });
    expect(result.cpu.percent).toBe(0);
    expect(result.mem).toEqual({ total: 0, used: 0, percent: 0 });
    expect(result.fs).toEqual({ total: 0, used: 0, percent: 0 });
  });

  it('falls back to the node id when no name is reported, and tolerates empty input', () => {
    expect(formatNodeStats({ id1: {} })[0].name).toBe('id1');
    expect(formatNodeStats(undefined)).toEqual([]);
  });
});

describe('formatClusterStats', () => {
  it('tolerates an empty response', () => {
    const result = formatClusterStats({});
    expect(result.longest_node_uptime).toBeNull();
    expect(result.version).toBeNull();
    expect(result.nodes.total).toBe(0);
    expect(result.jvm.mem).toEqual({ total: 0, used: 0, percent: 0 });
    expect(result.indices.shards.total).toBe(0);
  });

  it('collapses homogeneous versions and keeps mixed ones sorted', () => {
    expect(formatClusterStats({ nodes: { versions: ['3.9.0', '3.9.0'] } }).version).toBe('3.9.0');
    expect(formatClusterStats({ nodes: { versions: ['3.9.0', '3.8.0'] } }).version).toEqual([
      '3.8.0',
      '3.9.0',
    ]);
  });

  it('exposes the maximum JVM uptime as the longest node uptime', () => {
    const result = formatClusterStats({
      nodes: {
        jvm: { max_uptime_in_millis: 5000 },
        fs: { total_in_bytes: 100, free_in_bytes: 40 },
        count: { total: 3, data: 2 },
      },
    });
    expect(result.longest_node_uptime).toBe(5000);
    expect(result.fs).toEqual({ total: 100, used: 60, percent: 60 });
    expect(result.nodes.total).toBe(3);
    expect(result.nodes.data).toBe(2);
    expect(result.nodes.warm).toBe(0);
  });
});

describe('formatRecoveryStats', () => {
  it('returns an empty list for empty or missing results', () => {
    expect(formatRecoveryStats({})).toEqual([]);
    expect(formatRecoveryStats(undefined)).toEqual([]);
    expect(formatRecoveryStats({ idx: {} })).toEqual([]);
  });

  it('formats an ongoing recovery', () => {
    const [row] = formatRecoveryStats({
      logs: {
        shards: [
          {
            id: 2,
            type: 'PEER',
            stage: 'INDEX',
            total_time_in_millis: 1500,
            source: { host: '10.0.0.1', name: 'os-data-01' },
            target: { host: '10.0.0.2', name: 'os-data-02' },
            index: {
              size: { total_in_bytes: 1000, recovered_in_bytes: 250, percent: '25.0%' },
              files: { total: 10, recovered: 3, percent: '30.0%' },
            },
            translog: { total: 0, recovered: 0, percent: '100.0%' },
          },
        ],
      },
    });
    expect(row).toMatchObject({
      index: 'logs',
      shard: 2,
      stage: 'INDEX',
      source_node: 'os-data-01',
      target_node: 'os-data-02',
      files_percent: '30.0%',
      files_recovered: 3,
      files_total: 10,
      bytes_percent: '25.0%',
      bytes_recovered: 250,
      bytes_total: 1000,
      // nothing to replay: shown as "-" rather than a misleading percentage
      translog_percent: '-',
    });
  });

  it('does not expose OpenSearch\'s unknown (-1) totals as negative counts or percentages', () => {
    // Real shape of a peer recovery that just reached the TRANSLOG stage
    // with no file copy: totals are still unknown and percent is "-1.0%".
    const [row] = formatRecoveryStats({
      '.ds-logs-restena-custom-000298': {
        shards: [
          {
            id: 0,
            type: 'PEER',
            stage: 'TRANSLOG',
            total_time_in_millis: 318,
            source: { host: '10.0.0.3', name: 'lucy-test03.restena.lu' },
            target: { host: '10.0.0.2', name: 'lucy-test02.restena.lu' },
            index: {
              size: { total_in_bytes: 0, recovered_in_bytes: 0, percent: '0.0%' },
              files: { total: 0, recovered: 0, percent: '0.0%' },
            },
            translog: { recovered: 0, total: -1, percent: '-1.0%' },
          },
        ],
      },
    });
    expect(row.translog_total).toBe(0);
    expect(row.translog_recovered).toBe(0);
    expect(row.translog_percent).toBe('-');
    expect(row.files_percent).toBe('-');
    expect(row.bytes_percent).toBe('-');
  });

  it('prefers the upstream percentage, which excludes reused files', () => {
    const [row] = formatRecoveryStats({
      logs: {
        shards: [
          {
            id: 1,
            stage: 'INDEX',
            index: {
              // 8 of 10 files are reused: upstream reports 50% of the 2
              // files to copy done although 9/10 files count as recovered.
              size: { total_in_bytes: 1000, recovered_in_bytes: 900, percent: '50.0%' },
              files: { total: 10, recovered: 9, percent: '50.0%' },
            },
          },
        ],
      },
    });
    expect(row.files_percent).toBe('50.0%');
    expect(row.bytes_percent).toBe('50.0%');
  });

  it('falls back to the counters when the upstream percentage is unusable, within 0-100%', () => {
    const [row] = formatRecoveryStats({
      logs: {
        shards: [
          {
            id: 1,
            stage: 'TRANSLOG',
            index: {
              size: { total_in_bytes: 400, recovered_in_bytes: 100 },
              files: { total: 3, recovered: 4, percent: '-1.0%' },
            },
            translog: { recovered: 50, total: 200, percent: 'garbage' },
          },
        ],
      },
    });
    expect(row.bytes_percent).toBe('25.0%');
    expect(row.files_percent).toBe('100.0%');
    expect(row.translog_percent).toBe('25.0%');
    expect(row.translog_total).toBe(200);
  });

  it('keeps the operations replayed so far when the translog total is unknown', () => {
    const [row] = formatRecoveryStats({
      logs: { shards: [{ id: 1, stage: 'TRANSLOG', translog: { recovered: 12, total: -1 } }] },
    });
    expect(row.translog_percent).toBe('-');
    expect(row.translog_recovered).toBe(12);
  });

  it('formats a completed existing-store recovery with no source node', () => {
    const [row] = formatRecoveryStats({
      logs: { shards: [{ id: 0, type: 'EXISTING_STORE', stage: 'DONE', target: { name: 'n1' } }] },
    });
    expect(row.stage).toBe('DONE');
    expect(row.source_node).toBe('-');
    expect(row.files_percent).toBe('-');
    expect(row.bytes_percent).toBe('-');
  });
});

describe('formatNodeStats zone attribute', () => {
  const zoneOf = (attributes: Record<string, string> | undefined) =>
    formatNodeStats({ n1: { name: 'n1', attributes } }, {})[0].zone;

  it('prefers `zone`, then falls back to other awareness attributes', () => {
    expect(zoneOf({ zone: 'a', rack_id: 'r1' })).toBe('a');
    expect(zoneOf({ availability_zone: 'eu-1a', rack_id: 'r1' })).toBe('eu-1a');
    expect(zoneOf({ rack_id: 'r1' })).toBe('r1');
    expect(zoneOf({ rack: 'r2' })).toBe('r2');
  });

  it('is null when no awareness attribute is present', () => {
    expect(zoneOf({ other: 'x' })).toBeNull();
    expect(zoneOf(undefined)).toBeNull();
  });
});
