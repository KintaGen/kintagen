// GET /api/jobs/status/<jobId>: the job as stored in Redis (polled by the browser and the worker).
import { getRedisClient } from '../../../../../server/redis';
import { json } from '../../../../../server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!jobId) {
    return json({ error: 'Job ID is required.' }, 400);
  }

  try {
    const redis = await getRedisClient();
    const jobString = await redis.get(jobId);
    if (!jobString) {
      return json({ status: 'not_found', error: 'Job not found.' }, 404);
    }
    return json(JSON.parse(jobString as string));
  } catch (error) {
    console.error('Failed to get job status:', error);
    return json({ error: 'Internal server error.' }, 500);
  }
}
