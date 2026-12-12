// POST /api/jobs/create: records a queued job in Redis and enqueues it on QStash for the analysis
// worker (kintagen-r-api), with a failure callback to /api/jobs/update.
import { Client as QStashClient } from '@upstash/qstash';
import { createHmac } from 'node:crypto';
import { getRedisClient } from '../../../../server/redis';
import { json, readJson } from '../../../../server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

let qstashClient: QStashClient | null = null;
function getQStash() {
  if (!qstashClient) {
    qstashClient = new QStashClient({
      baseUrl: process.env.QSTASH_URL,
      token: process.env.QSTASH_TOKEN!,
    });
  }
  return qstashClient;
}

function appBaseUrl(request: Request): string {
  if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/+$/, '');
  const first = (v: string | null) => v?.split(',')[0].trim();
  const host = first(request.headers.get('x-forwarded-host')) || first(request.headers.get('host')) || 'localhost:3000';
  const proto =
    first(request.headers.get('x-forwarded-proto')) ||
    (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https');
  return `${proto}://${host}`;
}

export async function POST(request: Request) {
  try {
    const { fileUrl, originalFilename, analysisType, inputDataHash, noiseThresholdPercent, identify, groups } =
      await readJson(request);

    if (!fileUrl || !originalFilename || !analysisType || !inputDataHash) {
      return json({ error: 'Missing required job parameters in request body.' }, 400);
    }

    const jobId = `job_${Date.now()}`;
    const redis = await getRedisClient();
    await redis.set(
      jobId,
      JSON.stringify({
        status: 'queued',
        analysisType,
        originalFilename,
        inputDataHash,
        createdAt: new Date().toISOString(),
      })
    );

    // If QStash gives up delivering the job (worker down, wrong secret...), it calls
    // this URL so the job is marked failed instead of staying "processing" forever.
    // The token proves the callback came from a URL this function created (see update/route.ts).
    const callbackToken = createHmac('sha256', process.env.WORKER_SECRET || '').update(jobId).digest('hex');
    const failureCallback = `${appBaseUrl(request)}/api/jobs/update?jobId=${encodeURIComponent(jobId)}&token=${callbackToken}`;

    // Optional analysis settings, forwarded only when valid.
    const params: Record<string, unknown> = {};
    const noise = Number(noiseThresholdPercent);
    if (
      noiseThresholdPercent !== undefined &&
      noiseThresholdPercent !== null &&
      noiseThresholdPercent !== '' &&
      Number.isFinite(noise) &&
      noise > 0 &&
      noise <= 50
    ) {
      params.noiseThresholdPercent = noise;
    }
    if (typeof identify === 'boolean') params.identify = identify;
    // One group label per file (same label = replicates of one group), for group statistics.
    const fileCount = String(fileUrl).split(',').filter((u) => u.trim()).length;
    if (
      Array.isArray(groups) &&
      groups.length === fileCount &&
      groups.every((g) => typeof g === 'string' && g.trim() && g.length <= 40)
    ) {
      params.groups = groups.map((g: string) => g.trim());
    }

    await getQStash()
      .queue({ queueName: 'r-script-jobs' })
      .enqueueJSON({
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

    return json({ message: 'Job accepted.', jobId }, 202);
  } catch (error) {
    console.error('Error in /api/jobs/create:', error);
    const { httpCode, message } = (error ?? {}) as { httpCode?: number; message?: string };
    return json({ error: message || 'Internal Server Error' }, httpCode || 500);
  }
}
