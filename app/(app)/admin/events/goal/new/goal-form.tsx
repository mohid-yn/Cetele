"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { InlineAlert } from "@/components/app/inline-alert";
import { cn } from "@/lib/utils";
import { GOAL_PRESETS, formatCompact, formatCount } from "@/lib/branch-goal";
import { createGoal } from "@/app/goal/actions";

/**
 * Post a group dhikr goal (D91): what to recite, how many, and an optional
 * date to aim for. The common targets are one tap; any number can be typed.
 * On success it opens the goal, where the link is ready to share.
 */
export function GoalForm({ branchId }: { branchId: string }) {
  const router = useRouter();
  const [title, setTitle] = React.useState("");
  const [details, setDetails] = React.useState("");
  const [target, setTarget] = React.useState("1000000");
  const [deadline, setDeadline] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const n = Number(target.replace(/[^\d]/g, ""));
  const ready = title.trim().length > 0 && n >= 1 && n <= 100_000_000;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await createGoal(branchId, {
        title,
        details,
        target: n,
        deadline,
      });
      if (res.error || !res.code) {
        setError(res.error ?? "Couldn't post it.");
        setPending(false);
        return;
      }
      router.push(`/goal/${res.code}`);
    } catch {
      setError("Something went wrong. Check your connection and try again.");
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <Field label="What to recite" htmlFor="goal-title" required>
        <Input
          id="goal-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Salawat, istighfar, la ilaha illallah…"
          maxLength={80}
          required
        />
      </Field>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="goal-target" className="text-sm font-medium">
          Target
        </label>
        <div
          role="group"
          aria-label="Common targets"
          className="grid grid-cols-4 gap-2"
        >
          {GOAL_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={n === p}
              onClick={() => setTarget(String(p))}
              className={cn(
                "min-h-11 rounded-xl border text-sm font-semibold tabular-nums transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                n === p
                  ? "border-primary bg-primary-100 text-primary-800"
                  : "border-border bg-card text-foreground hover:bg-surface-hover",
              )}
            >
              {formatCompact(p)}
            </button>
          ))}
        </div>
        <Input
          id="goal-target"
          inputMode="numeric"
          value={n > 0 ? formatCount(n) : target}
          onChange={(e) => setTarget(e.target.value)}
          aria-describedby="goal-target-hint"
        />
        <p id="goal-target-hint" className="text-xs text-muted-foreground">
          It closes itself when everyone together reaches it.
        </p>
      </div>

      <Field
        label="A note"
        htmlFor="goal-details"
        hint="Optional. Why, or for whom. Shown at the top of the goal."
      >
        <Textarea
          id="goal-details"
          rows={3}
          maxLength={500}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
        />
      </Field>

      <Field
        label="Aim to finish by"
        htmlFor="goal-deadline"
        hint="Optional. Shown as a target, not enforced."
      >
        <Input
          id="goal-deadline"
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
        />
      </Field>

      <InlineAlert>{error}</InlineAlert>

      <div className="flex flex-col gap-2">
        <Button
          type="submit"
          variant="accent"
          loading={pending}
          disabled={!ready}
        >
          Post the goal
        </Button>
        <Link
          href={`/admin/branches/${branchId}`}
          className="self-center py-3 text-sm text-muted-foreground hover:text-foreground"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
