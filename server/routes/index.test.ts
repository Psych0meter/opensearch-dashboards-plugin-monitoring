import { defineRoutes } from './index';

type Handler = (context: unknown, request: unknown, response: unknown) => Promise<unknown>;

function setup(requestImpl: (args: { path: string; querystring?: unknown }) => Promise<unknown>) {
  const handlers: Record<string, Handler> = {};
  const router = {
    get: (config: { path: string }, handler: Handler) => {
      handlers[config.path] = handler;
    },
  };
  const logger = { error: jest.fn(), warn: jest.fn() };
  defineRoutes(router as never, logger as never);

  const request = jest.fn(requestImpl);
  const context = {
    core: { opensearch: { client: { asCurrentUser: { transport: { request, connectionPool: { connections: [] } } } } } },
  };
  const response = {
    ok: jest.fn((arg) => ({ status: 200, ...arg })),
    customError: jest.fn((arg) => ({ status: arg.statusCode, ...arg })),
  };
  return { handlers, context, response, request, logger };
}

const forbidden = Object.assign(new Error('security_exception: secret details'), { statusCode: 403 });

describe('defineRoutes', () => {
  it('registers every route under /api/monitoring', () => {
    const { handlers } = setup(async () => ({ body: {} }));
    expect(Object.keys(handlers).sort()).toEqual([
      '/api/monitoring/cluster_health',
      '/api/monitoring/cluster_stats',
      '/api/monitoring/config',
      '/api/monitoring/nodes_stats',
      '/api/monitoring/recovery',
      '/api/monitoring/snapshots',
    ]);
  });

  it('maps an upstream 403 to a sanitized 403 naming the privilege', async () => {
    const { handlers, context, response, logger } = setup(async () => {
      throw forbidden;
    });
    const result = (await handlers['/api/monitoring/cluster_health'](context, {}, response)) as {
      status: number;
      body: { message: string };
    };
    expect(result.status).toBe(403);
    expect(result.body.message).toContain('cluster:monitor/health');
    expect(result.body.message).not.toContain('secret');
    expect(logger.warn).toHaveBeenCalled();
  });

  it('only returns the host inventory to users who can read cluster health', async () => {
    const denied = setup(async () => {
      throw forbidden;
    });
    const deniedResult = (await denied.handlers['/api/monitoring/config'](
      denied.context,
      {},
      denied.response
    )) as { status: number };
    expect(deniedResult.status).toBe(403);
    expect(denied.response.ok).not.toHaveBeenCalled();

    const allowed = setup(async () => ({ body: { status: 'green' } }));
    const allowedResult = (await allowed.handlers['/api/monitoring/config'](
      allowed.context,
      {},
      allowed.response
    )) as { status: number; body: { data: { hosts: unknown[] } } };
    expect(allowedResult.status).toBe(200);
    expect(allowedResult.body.data.hosts).toEqual([]);
  });

  it('requests a filtered snapshot status and returns only formatted fields', async () => {
    const { handlers, context, response, request } = setup(async () => ({
      body: {
        snapshots: [
          { snapshot: 's', repository: 'r', state: 'STARTED', indices: { hidden_index: {} } },
        ],
      },
    }));
    const result = (await handlers['/api/monitoring/snapshots'](context, {}, response)) as {
      body: Array<{ snapshot: string }>;
    };
    expect(request.mock.calls[0][0].querystring).toEqual({
      filter_path: expect.stringContaining('snapshots.state'),
    });
    expect(result.body[0].snapshot).toBe('s');
    expect(JSON.stringify(result.body)).not.toContain('hidden_index');
  });

  it('asks only for ongoing recoveries unless completed ones are requested', async () => {
    const { handlers, context, response, request } = setup(async () => ({ body: {} }));
    await handlers['/api/monitoring/recovery'](context, { query: { include_completed: false } }, response);
    await handlers['/api/monitoring/recovery'](context, { query: { include_completed: true } }, response);
    expect(request.mock.calls[0][0].querystring).toEqual({ active_only: true });
    expect(request.mock.calls[1][0].querystring).toEqual({});
  });
});
