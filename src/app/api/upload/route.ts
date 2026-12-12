// POST /api/upload: pins a file (base64 in JSON) on IPFS through Pinata.
import { PinataSDK } from 'pinata';
import { json, readJson } from '../../../server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request) {
  const PINATA_JWT = process.env.PINATA_JWT;
  const PINATA_GATEWAY = process.env.PINATA_GATEWAY;

  if (!PINATA_JWT || !PINATA_GATEWAY) {
    console.error('Server configuration error: Pinata environment variables not set.');
    return json({ error: 'Server configuration error.' }, 500);
  }

  try {
    const pinata = new PinataSDK({ pinataJwt: PINATA_JWT, pinataGateway: PINATA_GATEWAY });

    // The file content arrives as a base64 string with its name.
    const { fileData, fileName } = await readJson(request);
    if (!fileData || !fileName) {
      return json({ error: "Bad Request: 'fileData' (base64) and 'fileName' are required." }, 400);
    }

    const file = new File([Buffer.from(String(fileData), 'base64')], String(fileName));
    const uploadResult = await pinata.upload.public.file(file, { metadata: { name: String(fileName) } });
    return json(uploadResult);
  } catch (error) {
    console.error('Pinata upload failed:', error);
    return json({ error: 'An unknown error occurred during upload.', details: (error as Error)?.message }, 500);
  }
}
