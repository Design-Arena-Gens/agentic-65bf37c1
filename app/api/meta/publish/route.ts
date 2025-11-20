"use server";

import { z } from 'zod';
import { MetaError, publishScheduledPost } from '@/lib/meta';

const payloadSchema = z.object({
  channel: z.enum(['facebook', 'instagram']),
  id: z.string().min(5),
  accessToken: z.string().min(10)
});

export async function POST(request: Request) {
  try {
    const payload = payloadSchema.parse(await request.json());
    const result = await publishScheduledPost(payload);
    return Response.json({ ok: true, result });
  } catch (error) {
    if (error instanceof MetaError) {
      return Response.json({ ok: false, message: error.message, details: error.details }, { status: error.status });
    }
    if (error instanceof z.ZodError) {
      return Response.json({ ok: false, message: 'Validation failed', issues: error.issues }, { status: 400 });
    }
    console.error('Publish route error', error);
    return Response.json({ ok: false, message: 'Unexpected error publishing scheduled post' }, { status: 500 });
  }
}
