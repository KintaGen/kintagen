import { VercelRequest, VercelResponse } from '@vercel/node';
import { Client as QStashClient } from '@upstash/qstash';
import { createClient, RedisClientType } from 'redis'; // Import from 'redis'
import { createHmac } from 'crypto';


export const config = { api: { bodyParser: false } };

const qstashClient = new QStashClient({ 
    baseUrl: process.env.QSTASH_URL,
    token: process.env.QSTASH_TOKEN!
});

// --- REDIS CLIENT SETUP ---
let redisClient: RedisClientType | null = null;
async function getRedisClient() {
  if (!redisClient) {
    // Vercel provides the connection string in the KV_URL environment variable
    redisClient = createClient({ url: process.env.REDIS_URL });
    await redisClient.connect();
  }
  return redisClient;
}


function appBaseUrl(req: VercelRequest): string {
  if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/+$/, '');
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.split(',')[0].trim();
  const host = first(req.headers['x-forwarded-host']) || first(req.headers.host) || 'localhost:3000';
  const proto = first(req.headers['x-forwarded-proto']) || (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https');
  return `${proto}://${host}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const { fileUrl, originalFilename, analysisType, inputDataHash, noiseThresholdPercent, identify, groups } = req.body;

    if (!fileUrl || !originalFilename || !analysisType || !inputDataHash) {
      return res.status(400).json({ error: 'Missing required job parameters in request body.' });
    }

    const jobId = `job_${Date.now()}`;
    await getRedisClient().then(redis => redis.set(jobId, JSON.stringify({ 
      status: 'queued', 
      analysisType,
      originalFilename,
      inputDataHash,
      createdAt: new Date().toISOString() 
    })));

    // If QStash gives up delivering the job (worker down, wrong secret...), it calls
    // this URL so the job is marked failed instead of staying "processing" forever.
    // The token proves the callback came from a URL this function created (see update.ts).
    const callbackToken = createHmac('sha256', process.env.WORKER_SECRET || '').update(jobId).digest('hex');
    const failureCallback = `${appBaseUrl(req)}/api/jobs/update?jobId=${encodeURIComponent(jobId)}&token=${callbackToken}`;

    // Optional analysis settings, forwarded only when valid.
    const params: Record<string, unknown> = {};
    const noise = Number(noiseThresholdPercent);
    if (noiseThresholdPercent !== undefined && noiseThresholdPercent !== null && noiseThresholdPercent !== '' && Number.isFinite(noise) && noise > 0 && noise <= 50) {
      params.noiseThresholdPercent = noise;
    }
    if (typeof identify === 'boolean') params.identify = identify;
    // One group label per file (same label = replicates of one group), for group statistics.
    const fileCount = String(fileUrl).split(',').filter(u => u.trim()).length;
    if (Array.isArray(groups) && groups.length === fileCount
        && groups.every(g => typeof g === 'string' && g.trim() && g.length <= 40)) {
      params.groups = groups.map((g: string) => g.trim());
    }

    await qstashClient.queue({ queueName: 'r-script-jobs' }).enqueueJSON({
      url: `${process.env.NODE_WORKER_URL!.replace(/\/+$/, '')}/process-job`,
      body: { jobId, analysisType, fileUrl, originalFilename, inputDataHash, ...params },
      headers: { 'X-Worker-Secret': process.env.WORKER_SECRET! },
      failureCallback,
      // The worker answers only when the analysis has finished (it runs on Vercel, which
      // stops work after the response). Wait as long as the function may run, and retry
      // twice for cold starts or network errors; the worker skips jobs that already finished.
      timeout: Number(process.env.WORKER_TIMEOUT_SECONDS) || 300,
      retries: 2,
    });

    return res.status(202).json({ message: 'Job accepted.', jobId: jobId });
  } catch (error: any) {
    console.error('Error in /api/jobs/create:', error);
    const statusCode = error.httpCode || 500;
    return res.status(statusCode).json({ error: error.message || 'Internal Server Error' });
  }
}