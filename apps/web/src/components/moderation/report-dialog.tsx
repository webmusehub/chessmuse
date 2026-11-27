'use client';

import { useState, type FormEvent } from 'react';
import { Flag } from 'lucide-react';
import type { ReportCategory } from '@chessmuse/contracts';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const REPORT_CATEGORIES: readonly { readonly id: ReportCategory; readonly label: string }[] = [
  { id: 'suspected_cheating', label: 'Suspected Cheating / Engine Assistance' },
  { id: 'inappropriate_profile', label: 'Inappropriate Username or Profile' },
  { id: 'harassment', label: 'Harassment or Abusive Behaviour' },
  { id: 'rating_manipulation', label: 'Rating Manipulation / Boosting' },
  { id: 'intentional_abandonment', label: 'Intentional Game Abandonment' },
  { id: 'other', label: 'Other Fair-Play Violation' },
];

export function ReportDialog({
  targetHandle,
  gameId,
  triggerLabel = 'Report Player',
}: {
  readonly targetHandle: string;
  readonly gameId?: string;
  readonly triggerLabel?: string;
}) {
  const { session, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ReportCategory>('suspected_cheating');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  if (!user || !session?.access_token) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          targetHandle,
          gameId,
          category,
          description,
        }),
      });
      const body = (await res.json()) as { reportId?: string; error?: { message: string } };
      if (!res.ok || !body.reportId) {
        setError(body.error?.message || 'Unable to submit report.');
        return;
      }
      setSubmittedId(body.reportId);
      setDescription('');
    } catch {
      setError('Server unreachable. Please try again later.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          setSubmittedId(null);
          setError(null);
          setOpen(true);
        }}
      >
        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{triggerLabel}</span>
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Report @${targetHandle}`}
        description="Reports are reviewed confidentially by ChessMuse moderators. Your identity is never shared with the reported player."
      >
        {submittedId ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-[var(--success)]">
              Report submitted for review (Reference: {submittedId.slice(0, 8)}).
            </p>
            <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="report-category" className="text-sm font-medium text-[var(--text)]">
                Category
              </label>
              <select
                id="report-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ReportCategory)}
                className="min-h-[40px] rounded-[var(--radius-md)] border border-[var(--control-border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
              >
                {REPORT_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="report-desc" className="text-sm font-medium text-[var(--text)]">
                Details (5–1000 characters)
              </label>
              <textarea
                id="report-desc"
                rows={4}
                minLength={5}
                maxLength={1000}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what happened..."
                className="rounded-[var(--radius-md)] border border-[var(--control-border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </div>

            {error ? <p className="text-sm font-medium text-[var(--danger)]">{error}</p> : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit Report'}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
