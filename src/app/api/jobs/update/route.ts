// POST /api/jobs/update: the analysis worker reports a job's result (X-Worker-Secret), or QStash
// reports that it could not deliver the job (failure callback with the token create/route.ts signed).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getRedisClient } from '../../../../server/redis';
import { json, readJson } from '../../../../server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Only the analysis worker (X-Worker-Secret) or a QStash failure callback carrying the
 * token create/route.ts signed for this job may change a job. Without WORKER_SECRET set
 * (old local setups) every caller is accepted, as before.
 */
function isAuthorized(request: Request, callbackJobId: string | null, token: string | null): boolean {
  const secret = process.env.WORKER_SECRET;
  if (!secret) return true;
  const sent = request.headers.get('x-worker-secret');
  if (sent && sameText(sent, secret)) return true;
  if (callbackJobId && token) {
    return sameText(token, createHmac('sha256', secret).update(callbackJobId).digest('hex'));
  }
  return false;
}

export async function POST(request: Request) {
  const query = new URL(request.url).searchParams;
  // QStash failure callback (see create/route.ts): QStash could not deliver the job to the worker.
  const callbackJobId = query.get('jobId');
  if (!isAuthorized(request, callbackJobId, query.get('token'))) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const body = await readJson(request);
  let { jobId, status, result, error } = body;

  const isFailureCallback = Boolean(callbackJobId && body.sourceMessageId);
  if (isFailureCallback) {
    let workerReply = '';
    try {
      workerReply = Buffer.from(String(body.body || ''), 'base64').toString('utf8').slice(0, 200);
    } catch {
      /* ignore */
    }
    jobId = callbackJobId;
    status = 'failed';
    result = null;
    const httpStatus = body.status ?? 'unknown';
    const hint =
      httpStatus === 401
        ? 'WORKER_SECRET differs between the app and the worker.'
        : 'The worker may be down, or the analysis took longer than its time limit (WORKER_TIMEOUT_SECONDS / the function maxDuration).';
    error = `The analysis worker did not finish the job (HTTP ${httpStatus}${workerReply ? `: ${workerReply}` : ''}). ${hint}`;
  }

  if (!jobId || !status) {
    return json({ error: 'jobId and status are required.' }, 400);
  }

  try {
    const redis = await getRedisClient();

    // GET the existing job string from Redis
    const currentJobString = await redis.get(String(jobId));
    if (!currentJobString) {
      return json({ error: 'Job not found.' }, 404);
    }
    const currentJobData = JSON.parse(currentJobString as string);
    // A late QStash failure callback (for example after a retry timed out) must not
    // overwrite a job the worker already finished.
    if (isFailureCallback && currentJobData.status === 'completed') {
      return json({ message: 'Job already completed; failure callback ignored.' });
    }
    const updatedJobData = {
      ...currentJobData,
      status,
      result: result || null,
      error: error || null,
      completedAt: new Date().toISOString(),
    };

    await redis.set(String(jobId), JSON.stringify(updatedJobData));

    // Completed/failed jobs expire after 6 hours.
    if (status === 'completed' || status === 'failed') {
      await redis.expire(String(jobId), 60 * 60 * 6);
    }

    return json({ message: 'Status updated successfully.' });
  } catch (e) {
    console.error('Failed to update job status:', e);
    return json({ error: 'Internal server error.' }, 500);
  }
}
