import type { Container } from '../../bootstrap.ts';
import { createLogger } from '../../shared/logger.ts';
import { metrics } from '../metrics/registry.ts';
import { collectReplicaStatus, collectServerConnections } from './client.ts';

const logger = createLogger('mongo-metrics');

const sleep = (ms: number): Promise<void> => {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
};

export const collectMongoMetrics = async (container: Container): Promise<void> => {
  const connections = await collectServerConnections(container.mongo.db);
  for (const [state, value] of Object.entries(connections)) {
    metrics.mongodbServerConnections.set({ state }, value);
  }

  const members = await collectReplicaStatus(container.mongo.db);
  for (const member of members) {
    metrics.replicaSetMemberState.set({ set: member.set, member: member.member }, member.state);
    metrics.replicaHealthGauge.set({ set: member.set }, member.healthy ? 1 : 0);
  }

  logger.debug({ members: members.length }, 'mongo metrics collected');
};

export const startMongoMetricsLoop = (
  container: Container,
  signal: AbortSignal,
): (() => Promise<void>) => {
  let stopped = false;
  const stop = async (): Promise<void> => {
    stopped = true;
  };
  const loop = async (): Promise<void> => {
    while (!signal.aborted && !stopped) {
      try {
        await collectMongoMetrics(container);
      } catch (error) {
        logger.debug({ err: error }, 'mongo metrics collection failed');
      }
      await sleep(15_000);
    }
  };
  void loop();
  return stop;
};
