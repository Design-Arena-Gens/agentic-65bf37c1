"use server";

import { z } from 'zod';
import { MetaError, scheduleMetaPost } from '@/lib/meta';

const payloadSchema = z.discriminatedUnion('channel', [
  z.object({
    channel: z.literal('facebook'),
    accessToken: z.string().min(10),
    pageId: z.string().min(3),
    message: z.string().min(1),
    link: z.string().url().optional(),
    imageUrl: z.string().url().optional(),
    scheduledAt: z.string().optional(),
    publishNow: z.boolean().optional()
  }),
  z.object({
    channel: z.literal('instagram'),
    accessToken: z.string().min(10),
    igBusinessId: z.string().min(3),
    message: z.string().min(1),
    imageUrl: z.string().url(),
    scheduledAt: z.string().optional(),
    publishNow: z.boolean().optional(),
    locationId: z.string().optional()
  })
]);

export async function POST(request: Request) {
  try {
    const data = await request.json();
    const payload = payloadSchema.parse(data);
    const result = await scheduleMetaPost(payload);
    return Response.json({ ok: true, result });
  } catch (error) {
    if (error instanceof MetaError) {
      return Response.json({ ok: false, message: error.message, details: error.details }, { status: error.status });
    }
    if (error instanceof z.ZodError) {
      return Response.json({ ok: false, message: 'Validation failed', issues: error.issues }, { status: 400 });
    }
    console.error('Schedule route error', error);
    return Response.json({ ok: false, message: 'Unexpected error scheduling post' }, { status: 500 });
  }
}
