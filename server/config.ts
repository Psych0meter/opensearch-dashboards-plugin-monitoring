import { schema } from '@osd/config-schema';
import { ConfigDeprecationProvider } from '../../../src/core/server';

const deprecations: ConfigDeprecationProvider = ({ unused }) => [unused('nodes')];

export const config = {
  deprecations,
  schema: schema.object({
    /**
     * Deprecated: the expected node inventory is now derived automatically
     * from opensearch.hosts (see server/routes/index.ts). This field is
     * kept only so existing configs with monitoring.nodes still set don't
     * fail schema validation on startup; its value is no longer read. The
     * `deprecations` entry above makes OpenSearch Dashboards log a warning
     * when the key is still set.
     */
    nodes: schema.arrayOf(schema.string(), { defaultValue: [] }),
  }),
};
