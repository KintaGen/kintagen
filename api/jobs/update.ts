import { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient, RedisClientType } from 'redis';
import { createHmac, timingSafeEqual } from 'crypto';

// --- REDIS CLIENT SETUP ---
let redisClient: RedisClientType | null = null;
async function getRedisClient() {
  if (!redisClient) {
    redisClient = createClient({ url: process.env.REDIS_URL });
    await redisClient.connect();
  }
  return redisClient;
}

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Only the analysis worker (X-Worker-Secret) or a QStash failure callback carrying the
 * token create.ts signed for this job may change a job. Without WORKER_SECRET set
 * (old local setups) every caller is accepted, as before.
 */
function isAuthorized(req: VercelRequest, callbackJobId: string | undefined): boolean {
  const secret = process.env.WORKER_SECRET;
  if (!secret) return true;
  const header = req.headers['x-worker-secret'];
  const sent = Array.isArray(header) ? header[0] : header;
  if (sent && sameText(sent, secret)) return true;
  const token = Array.isArray(req.query.token) ? req.query.token[0] : req.query.token;
  if (callbackJobId && token) {
    return sameText(token, createHmac('sha256', secret).update(callbackJobId).digest('hex'));
  }
  return false;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }


  let { jobId, status, result, error } = req.body || {};

  // QStash failure callback (see create.ts): QStash could not deliver the job to the worker.
  const callbackJobId = Array.isArray(req.query.jobId) ? req.query.jobId[0] : req.query.jobId;
  if (!isAuthorized(req, callbackJobId)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (callbackJobId && req.body?.sourceMessageId) {
    let workerReply = '';
    try { workerReply = Buffer.from(req.body.body || '', 'base64').toString('utf8').slice(0, 200); } catch { /* ignore */ }
    jobId = callbackJobId;
    status = 'failed';
    result = null;
    const httpStatus = req.body.status ?? 'unknown';
    const hint = httpStatus === 401
      ? 'WORKER_SECRET differs between the app and the worker.'
      : 'The worker may be down, or the analysis took longer than its time limit (WORKER_TIMEOUT_SECONDS / the function maxDuration).';
    error = `The analysis worker did not finish the job (HTTP ${httpStatus}${workerReply ? `: ${workerReply}` : ''}). ${hint}`;
  }

  if (!jobId || !status) {
    return res.status(400).json({ error: 'jobId and status are required.' });
  }

  try {
    const redis = await getRedisClient();

    // GET the existing job string from Redis
    const currentJobString = await redis.get(jobId);
    if (!currentJobString) {
      return res.status(404).json({ error: 'Job not found.' });
    }
    // PARSE the string back to a JSON object
    const currentJobData = JSON.parse(currentJobString as string);
    // A late QStash failure callback (for example after a retry timed out) must not
    // overwrite a job the worker already finished.
    if (callbackJobId && req.body?.sourceMessageId && currentJobData.status === 'completed') {
      return res.status(200).json({ message: 'Job already completed; failure callback ignored.' });
    }
    const updatedJobData = {
      ...currentJobData,
      status: status,
      result: result || null,
      error: error || null,
      completedAt: new Date().toISOString(),
    };

    // SET the updated job back to Redis with an expiration time for completed/failed jobs
    const jobString = JSON.stringify(updatedJobData);
    await redis.set(jobId, jobString);
    
    // Set expiration time for completed/failed jobs (6 hours in seconds)
    if (status === 'completed' || status === 'failed') {
      await redis.expire(jobId, 60 * 60 * 6); // 6 hours TTL
    }
    
    res.status(200).json({ message: 'Status updated successfully.' });
  } catch (e: any) {
    console.error('Failed to update job status:', e);
    res.status(500).json({ error: 'Internal server error.' });
  }
}