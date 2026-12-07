import {
  PluginInitializerContext,
  CoreSetup,
  CoreStart,
  Plugin,
  Logger,
} from '../../../src/core/server';

import { MonitoringPluginSetup, MonitoringPluginStart } from './types';
import { defineRoutes } from './routes';

export class MonitoringPlugin implements Plugin<MonitoringPluginSetup, MonitoringPluginStart> {
  private readonly logger: Logger;

  constructor(private readonly initializerContext: PluginInitializerContext) {
    this.logger = this.initializerContext.logger.get();
  }

  public setup(core: CoreSetup) {
    this.logger.debug('monitoring: Setup');
    const router = core.http.createRouter();

    defineRoutes(router, this.logger);

    return {};
  }

  public start(_core: CoreStart) {
    this.logger.debug('monitoring: Started');
    return {};
  }

  public stop() {
    // Cleanup logic if needed
  }
}
