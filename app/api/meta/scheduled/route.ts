"use server";

import { z } from 'zod';
import { MetaError, fetchScheduledPosts } from '@/lib/meta';

const querySchema = z.object({
  channel: z.enum(['facebook', 'instagram']),
  accessToken: z.string().min(10),
  pageId: z.string().optional(),
  igBusinessId: z.string().optional()
});

export async function POST(request: Request) {
  try {
    const data = await request.json();
    const payload = querySchema.parse(data);
    const scheduled = await fetchScheduledPosts(payload);
    return Response.json({ ok: true, scheduled });
  } catch (error) {
    if (error instanceof MetaError) {
      return Response.json({ ok: false, message: error.message, details: error.details }, { status: error.status });
    }
    if (error instanceof z.ZodError) {
      return Response.json({ ok: false, message: 'Validation failed', issues: error.issues }, { status: 400 });
    }
    console.error('Scheduled route error', error);
    return Response.json({ ok: false, message: 'Unexpected error fetching scheduled posts' }, { status: 500 });
  }
}
