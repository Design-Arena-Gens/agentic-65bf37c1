"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { format, parseISO } from 'date-fns';
import { z } from 'zod';
import clsx from 'clsx';

const formSchema = z
  .object({
    channel: z.enum(['facebook', 'instagram']),
    pageId: z.string().optional(),
    igBusinessId: z.string().optional(),
    accessToken: z.string().min(10, 'Access token is required'),
    message: z
      .string()
      .min(1, 'Post copy is required')
      .max(2000, 'Limit copy to 2,000 characters for reliability.'),
    link: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value === '' ? undefined : value))
      .pipe(z.string().url('Provide a valid URL').optional()),
    imageUrl: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value === '' ? undefined : value))
      .pipe(z.string().url('Provide a valid image URL').optional()),
    scheduledAt: z.string().optional(),
    publishNow: z.boolean().default(false),
    locationId: z.string().optional()
  })
  .superRefine((data, ctx) => {
    if (data.channel === 'facebook' && !data.pageId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pageId'],
        message: 'Facebook Page ID is required'
      });
    }
    if (data.channel === 'instagram') {
      if (!data.igBusinessId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['igBusinessId'],
          message: 'Instagram Business Account ID is required'
        });
      }
      if (!data.imageUrl) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['imageUrl'],
          message: 'Instagram scheduling needs an image URL'
        });
      }
    }
    if (!data.publishNow && !data.scheduledAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scheduledAt'],
        message: 'Select a schedule time or choose Publish now'
      });
    }
  });

type FormSchema = z.infer<typeof formSchema>;

type Status =
  | { type: 'idle' }
  | { type: 'loading'; message: string }
  | { type: 'success'; message: string }
  | { type: 'error'; message: string };

const templates = [
  {
    name: 'Product Drop',
    description: 'Announce a new feature or product launch.',
    body: `🚀 {product_name} is live! 

Here's what you can expect:
• {benefit_1}
• {benefit_2}
• {benefit_3}

Tap to learn more: {link}
#NewOnTheBlock #MadeWithLove`
  },
  {
    name: 'Content Teaser',
    description: 'Promote blog posts, podcasts, or long-form content.',
    body: `🎧 Fresh drop on the {channel_name} Podcast!

This week we unpack:
1️⃣ {insight_1}
2️⃣ {insight_2}
3️⃣ {insight_3}

Listen & subscribe: {link}
#Podcast #ExpertTips`
  },
  {
    name: 'Community Spotlight',
    description: 'Celebrate a customer or team moment.',
    body: `💡 Community Spotlight: {person_or_team}

{short_story}

Big thanks for helping us {impact_statement}!
Drop some love in the comments 💙`
  },
  {
    name: 'Event Reminder',
    description: 'Drive attendance for events or webinars.',
    body: `⏰ Final call! {event_name} starts {event_time}.

Why join?
• {value_prop_1}
• {value_prop_2}
• {value_prop_3}

Save your seat: {link}
#Webinar #DontMissOut`
  }
];

interface ScheduledItem {
  id?: string;
  message?: string;
  caption?: string;
  scheduled_publish_time?: string;
  created_time?: string;
  permalink_url?: string;
  media_url?: string;
  media_type?: string;
  status?: string;
}

const nowPlusHour = () => {
  const base = new Date();
  base.setHours(base.getHours() + 1, 0, 0, 0);
  const iso = base.toISOString();
  return iso.slice(0, 16);
};

export default function Page() {
  const [status, setStatus] = useState<Status>({ type: 'idle' });
  const [scheduled, setScheduled] = useState<ScheduledItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);

  const form = useForm<FormSchema>({
    resolver: zodResolver(formSchema),
    mode: 'onBlur',
    defaultValues: {
      channel: 'facebook',
      publishNow: false,
      scheduledAt: nowPlusHour(),
      message: '',
      link: '',
      imageUrl: ''
    }
  });

  const watchChannel = form.watch('channel');
  const watchMessage = form.watch('message');
  const watchImage = form.watch('imageUrl');
  const watchLink = form.watch('link');
  const scheduledAt = form.watch('scheduledAt');

  const humanSchedule = useMemo(() => {
    if (!scheduledAt) return 'Not scheduled yet';
    try {
      return format(parseISO(scheduledAt), "PPPpp 'local time'");
    } catch {
      return scheduledAt;
    }
  }, [scheduledAt]);

  useEffect(() => {
    const stored = window.localStorage.getItem('meta-automation-credentials');
    if (!stored) return;
    const parsed = JSON.parse(stored);
    form.reset(
      {
        ...form.getValues(),
        accessToken: parsed.accessToken ?? '',
        pageId: parsed.pageId ?? '',
        igBusinessId: parsed.igBusinessId ?? '',
        scheduledAt: form.getValues('scheduledAt') ?? nowPlusHour()
      },
      { keepDefaultValues: true }
    );
  }, [form]);

  const persistCredentials = useCallback(
    (values: FormSchema) => {
      const payload = {
        accessToken: values.accessToken,
        pageId: values.pageId,
        igBusinessId: values.igBusinessId
      };
      window.localStorage.setItem('meta-automation-credentials', JSON.stringify(payload));
    },
    []
  );

  const syncScheduled = useCallback(
    async (values: FormSchema) => {
      setIsSyncing(true);
      try {
        const res = await fetch('/api/meta/scheduled', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            channel: values.channel,
            accessToken: values.accessToken,
            pageId: values.pageId,
            igBusinessId: values.igBusinessId
          })
        });
        const payload = await res.json();
        if (!res.ok || !payload.ok) {
          throw new Error(payload.message ?? 'Unable to fetch scheduled posts');
        }
        setScheduled(payload.scheduled);
        setLastSynced(new Date());
      } catch (error) {
        console.error(error);
        setStatus({
          type: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Unable to load scheduled posts. Re-check your credentials.'
        });
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  useEffect(() => {
    const values = form.getValues();
    if (!values.accessToken) return;
    if (values.channel === 'facebook' && !values.pageId) return;
    if (values.channel === 'instagram' && !values.igBusinessId) return;
    syncScheduled(values);
  }, [form, syncScheduled, watchChannel]);

  const onSubmit = form.handleSubmit(async (values) => {
    setStatus({ type: 'loading', message: 'Scheduling with Meta Graph API…' });
    persistCredentials(values);

    const payload =
      values.channel === 'facebook'
        ? {
            channel: 'facebook',
            accessToken: values.accessToken,
            pageId: values.pageId,
            message: values.message,
            link: values.link,
            imageUrl: values.imageUrl,
            scheduledAt: values.publishNow ? undefined : values.scheduledAt,
            publishNow: values.publishNow
          }
        : {
            channel: 'instagram',
            accessToken: values.accessToken,
            igBusinessId: values.igBusinessId,
            message: values.message,
            imageUrl: values.imageUrl!,
            locationId: values.locationId,
            scheduledAt: values.publishNow ? undefined : values.scheduledAt,
            publishNow: values.publishNow
          };

    try {
      const res = await fetch('/api/meta/schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      const body = await res.json();
      if (!res.ok || !body.ok) {
        throw new Error(body.message ?? 'Unable to schedule post');
      }
      setStatus({
        type: 'success',
        message: values.publishNow ? 'Post published instantly.' : 'Post scheduled successfully.'
      });
      if (!values.publishNow) {
        await syncScheduled(values);
      }
      if (values.publishNow) {
        form.reset({
          ...values,
          message: '',
          link: '',
          imageUrl: '',
          scheduledAt: nowPlusHour(),
          publishNow: false
        });
      }
    } catch (error) {
      console.error(error);
      setStatus({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'We were unable to reach Meta. Double-check tokens & permissions.'
      });
    }
  });

  const handleTemplate = useCallback(
    (template: string) => {
      const current = form.getValues('message');
      form.setValue('message', `${current ? `${current}\n\n` : ''}${template}`, {
        shouldDirty: true
      });
    },
    [form]
  );

  const handlePublishNow = useCallback(
    async (postId: string) => {
      const values = form.getValues();
      setStatus({ type: 'loading', message: 'Publishing now…' });
      try {
        const res = await fetch('/api/meta/publish', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            channel: values.channel,
            accessToken: values.accessToken,
            id: postId
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.message ?? 'Unable to publish');
        }
        setStatus({ type: 'success', message: 'Post published immediately.' });
        syncScheduled(values);
      } catch (error) {
        console.error(error);
        setStatus({
          type: 'error',
          message: error instanceof Error ? error.message : 'Unable to publish this post.'
        });
      }
    },
    [form, syncScheduled]
  );

  const handleDelete = useCallback(
    async (postId: string) => {
      const values = form.getValues();
      setStatus({ type: 'loading', message: 'Canceling scheduled post…' });
      try {
        const res = await fetch('/api/meta/delete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            channel: values.channel,
            accessToken: values.accessToken,
            id: postId
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.message ?? 'Unable to cancel post');
        }
        setStatus({ type: 'success', message: 'Scheduled post cancelled.' });
        syncScheduled(values);
      } catch (error) {
        console.error(error);
        setStatus({
          type: 'error',
          message: error instanceof Error ? error.message : 'Unable to cancel this post.'
        });
      }
    },
    [form, syncScheduled]
  );

  return (
    <div className="space-y-8">
      {status.type !== 'idle' && (
        <div
          className={clsx(
            'rounded-xl border px-4 py-3 text-sm',
            status.type === 'loading' && 'border-primary-300/80 bg-primary-50 text-primary-600',
            status.type === 'success' && 'border-emerald-300 bg-emerald-50 text-emerald-700',
            status.type === 'error' && 'border-rose-300 bg-rose-50 text-rose-700'
          )}
        >
          {status.message}
        </div>
      )}

      <section className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void onSubmit();
            }}
            className="glass space-y-8 p-8"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Post composer</h2>
              <span className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="h-2 w-2 rounded-full bg-primary-500" />
                Connected to Meta Graph API
              </span>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-2">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Target platform
                </span>
                <select
                  {...form.register('channel')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm transition focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-primary-200 dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="facebook">Facebook Page</option>
                  <option value="instagram">Instagram Business</option>
                </select>
              </label>
              <label className="space-y-2">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Access token
                </span>
                <input
                  {...form.register('accessToken')}
                  type="password"
                  placeholder="EAAG..."
                  className={clsx(
                    'w-full rounded-lg border bg-white px-3 py-2 text-sm transition focus:outline-none focus:ring-2 focus:ring-primary-200 dark:bg-slate-900',
                    form.formState.errors.accessToken
                      ? 'border-rose-300'
                      : 'border-slate-200 focus:border-primary-400 dark:border-slate-700'
                  )}
                />
                {form.formState.errors.accessToken && (
                  <p className="text-xs text-rose-500">{form.formState.errors.accessToken.message}</p>
                )}
              </label>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {watchChannel === 'facebook' ? (
                <label className="space-y-2">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Facebook Page ID
                  </span>
                  <input
                    {...form.register('pageId')}
                    placeholder="123456789"
                    className={clsx(
                      'w-full rounded-lg border bg-white px-3 py-2 text-sm transition focus:outline-none focus:ring-2 focus:ring-primary-200 dark:bg-slate-900',
                      form.formState.errors.pageId
                        ? 'border-rose-300'
                        : 'border-slate-200 focus:border-primary-400 dark:border-slate-700'
                    )}
                  />
                  {form.formState.errors.pageId && (
                    <p className="text-xs text-rose-500">{form.formState.errors.pageId.message}</p>
                  )}
                </label>
              ) : (
                <label className="space-y-2">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Instagram Business Account ID
                  </span>
                  <input
                    {...form.register('igBusinessId')}
                    placeholder="1784..."
                    className={clsx(
                      'w-full rounded-lg border bg-white px-3 py-2 text-sm transition focus:outline-none focus:ring-2 focus:ring-primary-200 dark:bg-slate-900',
                      form.formState.errors.igBusinessId
                        ? 'border-rose-300'
                        : 'border-slate-200 focus:border-primary-400 dark:border-slate-700'
                    )}
                  />
                  {form.formState.errors.igBusinessId && (
                    <p className="text-xs text-rose-500">
                      {form.formState.errors.igBusinessId.message}
                    </p>
                  )}
                </label>
              )}

              {watchChannel === 'instagram' ? (
                <label className="space-y-2">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Optional location ID
                  </span>
                  <input
                    {...form.register('locationId')}
                    placeholder="Location ID from Places API"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-primary-200 dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>
              ) : (
                <label className="space-y-2">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Optional link attachment
                  </span>
                  <input
                    {...form.register('link')}
                    placeholder="https://example.com"
                    className={clsx(
                      'w-full rounded-lg border bg-white px-3 py-2 text-sm transition focus:outline-none focus:ring-2 focus:ring-primary-200 dark:bg-slate-900',
                      form.formState.errors.link
                        ? 'border-rose-300'
                        : 'border-slate-200 focus:border-primary-400 dark:border-slate-700'
                    )}
                  />
                  {form.formState.errors.link && (
                    <p className="text-xs text-rose-500">{form.formState.errors.link.message}</p>
                  )}
                </label>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Post copy
              </label>
              <textarea
                {...form.register('message')}
                rows={8}
                placeholder="Write something engaging for your audience…"
                className={clsx(
                  'w-full rounded-lg border bg-white px-3 py-2 text-sm transition focus:outline-none focus:ring-2 focus:ring-primary-200 dark:bg-slate-900',
                  form.formState.errors.message
                    ? 'border-rose-300'
                    : 'border-slate-200 focus:border-primary-400 dark:border-slate-700'
                )}
              />
              {form.formState.errors.message && (
                <p className="text-xs text-rose-500">{form.formState.errors.message.message}</p>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:border-primary-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                <input type="checkbox" {...form.register('publishNow')} className="h-4 w-4" />
                Publish immediately
              </label>

              <label className="space-y-2">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Schedule time
                </span>
                <input
                  {...form.register('scheduledAt')}
                  type="datetime-local"
                  className={clsx(
                    'w-full rounded-lg border bg-white px-3 py-2 text-sm transition focus:outline-none focus:ring-2 focus:ring-primary-200 dark:bg-slate-900',
                    form.formState.errors.scheduledAt
                      ? 'border-rose-300'
                      : 'border-slate-200 focus:border-primary-400 dark:border-slate-700'
                  )}
                  disabled={form.watch('publishNow')}
                />
                {!form.watch('publishNow') && form.formState.errors.scheduledAt && (
                  <p className="text-xs text-rose-500">{form.formState.errors.scheduledAt.message}</p>
                )}
              </label>
            </div>

            <div>
              <label className="space-y-2">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Image URL
                </span>
                <input
                  {...form.register('imageUrl')}
                  placeholder="https://cdn.yoursite.com/creative.jpg"
                  className={clsx(
                    'w-full rounded-lg border bg-white px-3 py-2 text-sm transition focus:outline-none focus:ring-2 focus:ring-primary-200 dark:bg-slate-900',
                    form.formState.errors.imageUrl
                      ? 'border-rose-300'
                      : 'border-slate-200 focus:border-primary-400 dark:border-slate-700'
                  )}
                />
                {form.formState.errors.imageUrl && (
                  <p className="text-xs text-rose-500">{form.formState.errors.imageUrl.message}</p>
                )}
              </label>
            </div>

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center rounded-xl bg-primary-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-primary-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-300 disabled:cursor-not-allowed disabled:bg-primary-300"
              disabled={status.type === 'loading'}
            >
              {form.watch('publishNow') ? 'Publish to Meta now' : 'Schedule post'}
            </button>
          </form>

          <div className="glass p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Creative templates</h3>
              <button
                type="button"
                onClick={() => form.setValue('message', '', { shouldDirty: true })}
                className="text-xs text-primary-500 hover:text-primary-400"
              >
                Clear
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Drop in messaging frameworks that pair well with social storytelling.
            </p>

            <div className="mt-4 space-y-3">
              {templates.map((template) => (
                <button
                  key={template.name}
                  type="button"
                  onClick={() => handleTemplate(template.body)}
                  className="w-full rounded-lg border border-slate-200 bg-white p-4 text-left text-sm transition hover:border-primary-300 hover:shadow-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-900 dark:text-slate-100">{template.name}</span>
                    <span className="text-xs text-primary-500">Insert</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{template.description}</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        <aside className="space-y-6">
          <div className="glass overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Post preview</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {watchChannel === 'facebook'
                  ? 'Rendering Facebook Page preview.'
                  : 'Rendering Instagram feed preview.'}
              </p>
            </div>
            <div className="space-y-4 px-6 py-6 text-sm">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-primary-200" />
                <div>
                  <p className="font-semibold">
                    {watchChannel === 'facebook' ? 'Your Facebook Page' : 'Your Instagram Business'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{humanSchedule}</p>
                </div>
              </div>
              <div className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-800 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                {watchMessage || 'Your post copy will appear here.'}
              </div>
              {watchImage && (
                <div className="overflow-hidden rounded-xl border border-slate-200 shadow-sm dark:border-slate-700">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={watchImage} alt="Preview creative" className="h-56 w-full object-cover" />
                </div>
              )}
              {watchLink && (
                <a
                  href={watchLink}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 transition hover:border-primary-300 hover:text-primary-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  {watchLink}
                </a>
              )}
            </div>
          </div>

          <div className="glass">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Scheduled queue
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lastSynced
                    ? `Synced ${format(lastSynced, 'PPpp')}`
                    : 'Connect credentials to load queued posts.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => syncScheduled(form.getValues())}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 transition hover:border-primary-300 hover:text-primary-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                disabled={isSyncing}
              >
                {isSyncing ? 'Syncing…' : 'Refresh'}
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {scheduled.length === 0 && (
                <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
                  No scheduled posts found. Create one above to populate the queue.
                </div>
              )}
              {scheduled.map((item) => {
                const scheduleTime =
                  item.scheduled_publish_time ?? item.created_time ?? new Date().toISOString();
                return (
                  <div key={item.id} className="space-y-3 p-6 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase tracking-wide text-slate-400">
                          Scheduled for
                        </p>
                        <p className="font-medium text-slate-800 dark:text-slate-100">
                          {format(new Date(scheduleTime), 'PPpp')}
                        </p>
                      </div>
                      {item.status && (
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                          {item.status}
                        </span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                      {item.message ?? item.caption ?? '—'}
                    </p>
                    {item.media_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.media_url}
                        alt="Scheduled asset"
                        className="h-40 w-full rounded-lg object-cover"
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                      {item.permalink_url && (
                        <a
                          href={item.permalink_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-medium text-primary-500 hover:text-primary-400"
                        >
                          View on Meta
                        </a>
                      )}
                      <div className="flex items-center gap-2">
                        {watchChannel === 'facebook' && (
                          <button
                            type="button"
                            onClick={() => item.id && handlePublishNow(item.id)}
                            className="text-xs font-medium text-slate-600 underline-offset-4 hover:underline dark:text-slate-300"
                          >
                            Publish now
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => item.id && handleDelete(item.id)}
                          className="text-xs font-medium text-rose-500 underline-offset-4 hover:underline"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="glass space-y-4 p-6 text-sm">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Optimization checklist
            </h3>
            <ul className="space-y-2 text-xs text-slate-500 dark:text-slate-400">
              <li>• Double-check that your access token includes `pages_manage_posts` and `instagram_basic` scopes.</li>
              <li>• Meta requires Page posts to schedule ≥10 minutes in the future, Instagram ≥20 minutes.</li>
              <li>• Upload images hosted on HTTPS endpoints reachable by Meta&apos;s crawler.</li>
              <li>• Prefer concise copy & focus keywords in the opening line for better reach.</li>
            </ul>
          </div>
        </aside>
      </section>
    </div>
  );
}
