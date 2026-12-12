// POST /api/jobs/upload-token: Vercel Blob client uploads (token for the browser, then the
// upload-completed callback from Vercel Blob).
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { json } from '../../../../server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as HandleUploadBody;
    const jsonResponse = await handleUpload({
      body,
      request,
      // Allow any public file to be uploaded.
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: ['application/octet-stream', 'application/zip', 'text/plain', 'text/csv'],
        tokenPayload: JSON.stringify({}),
        addRandomSuffix: true,
      }),
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        console.log('Blob upload completed', blob, tokenPayload);
      },
    });
    return json(jsonResponse);
  } catch (error) {
    return json({ error: (error as Error).message }, 400);
  }
}
