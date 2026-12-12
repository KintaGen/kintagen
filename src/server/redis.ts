// One Redis connection per server instance, shared by the job route handlers and reused across
// requests (and across hot reloads in development).
import { createClient, type RedisClientType } from 'redis';

const globalForRedis = globalThis as unknown as { kintagenRedis?: Promise<RedisClientType> };

export function getRedisClient(): Promise<RedisClientType> {
  if (!globalForRedis.kintagenRedis) {
    const client: RedisClientType = createClient({ url: process.env.REDIS_URL });
    // Without a listener a dropped connection would crash the process; the client reconnects itself.
    client.on('error', (err) => console.error('Redis client error:', err));
    globalForRedis.kintagenRedis = client.connect().then(
      () => client,
      (err) => {
        // Let the next request try again instead of keeping a failed connection forever.
        globalForRedis.kintagenRedis = undefined;
        throw err;
      }
    );
  }
  return globalForRedis.kintagenRedis;
}
