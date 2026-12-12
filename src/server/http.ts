// Small helpers shared by the API route handlers.

/** Parsed JSON body, or {} when the body is empty or not JSON. */
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    return {};
  }
}

export const json = (body: unknown, status = 200) => Response.json(body, { status });
