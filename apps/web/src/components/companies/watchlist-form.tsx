"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState, useTransition } from "react";
import type { Watchlist } from "@/api/client";
import { MODE_LABEL } from "@/components/board/labels";

// The features are docs/features/watchlist.md and docs/features/company-listings.md.

type Fields = Omit<NonNullable<Watchlist>, "lastSwept">;

const EMPTY: Fields = {
  board: "",
  recipe: "",
  rendering: "",
  needsBrowser: false,
  notes: "",
  pay: "",
  remote: "",
  mode: "active",
};

/** Sends a change of the watchlist through Web. Returns the slug of the company, or the code of the failure. */
async function send(path: string, method: "PUT" | "POST", body: unknown): Promise<{ slug: string } | { code: string }> {
  try {
    const response = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data: { slug?: unknown; code?: unknown } = await response.json();
    if (response.ok && typeof data.slug === "string") return { slug: data.slug };
    return { code: typeof data.code === "string" ? data.code : "api_unreachable" };
  } catch {
    return { code: "api_unreachable" };
  }
}

// Web decides what to show from the code of the error, not from its text.
function failureText(code: string, name: string): string {
  switch (code) {
    case "invalid_board":
      return "The job board must be a web address.";
    case "company_exists":
      return `${name.trim()} is already on the watchlist.`;
    case "api_unreachable":
      return "The watchlist did not change. The API cannot be reached.";
    default:
      return "The watchlist did not change.";
  }
}

const INPUT =
  "w-full min-w-0 rounded-md border bg-background px-2 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

function Field({
  label,
  id,
  children,
  error,
}: {
  label: string;
  id: string;
  children: ReactNode;
  error?: string | null;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-muted-foreground text-xs">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-destructive text-sm" data-testid={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const BUTTON = "rounded-md border px-3 py-1.5 font-medium text-sm hover:bg-muted disabled:opacity-50";
const PRIMARY = "rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground text-sm disabled:opacity-50";

function Form({
  initial,
  withName,
  onSave,
  onCancel,
  testId,
}: {
  initial: Fields;
  withName: boolean;
  onSave: (fields: Fields & { name: string }) => Promise<string | null>;
  onCancel: () => void;
  testId: string;
}) {
  const [fields, setFields] = useState(initial);
  const [name, setName] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((old) => ({ ...old, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    const code = await onSave({ ...fields, name });
    setSaving(false);
    setFailure(code);
  }

  const boardError = failure === "invalid_board" ? failureText(failure, name) : null;
  const nameError = failure === "company_exists" ? failureText(failure, name) : null;
  const otherError = failure && !boardError && !nameError ? failureText(failure, name) : null;
  const text = (key: "recipe" | "rendering" | "notes" | "pay" | "remote", label: string) => (
    <Field label={label} id={`watchlist-${key}`}>
      <textarea
        id={`watchlist-${key}`}
        className={INPUT}
        rows={3}
        value={fields[key]}
        onChange={(event) => set(key, event.target.value)}
      />
    </Field>
  );

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-4 rounded-xl border p-4" data-testid={testId}>
      {withName ? (
        <Field label="Name" id="watchlist-name" error={nameError}>
          <input
            id="watchlist-name"
            className={INPUT}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      ) : null}
      <Field label="Job board" id="watchlist-board" error={boardError}>
        <input
          id="watchlist-board"
          className={INPUT}
          inputMode="url"
          value={fields.board}
          onChange={(event) => set("board", event.target.value)}
        />
      </Field>
      {withName ? null : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {text("recipe", "Recipe")}
            {text("rendering", "Rendering")}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              data-testid="watchlist-needs-browser"
              checked={fields.needsBrowser}
              onChange={(event) => set("needsBrowser", event.target.checked)}
            />
            Needs a browser
          </label>
          {text("notes", "Notes")}
          <div className="grid gap-4 sm:grid-cols-2">
            {text("pay", "Pay")}
            {text("remote", "Remote work")}
          </div>
          <Field label="Mode" id="watchlist-mode-input">
            <select
              id="watchlist-mode-input"
              className={INPUT}
              value={fields.mode ?? ""}
              onChange={(event) => set("mode", event.target.value as Fields["mode"])}
            >
              {fields.mode === null ? <option value="">None</option> : null}
              <option value="active">{MODE_LABEL.active}</option>
              <option value="watch">{MODE_LABEL.watch}</option>
            </select>
          </Field>
        </>
      )}
      {otherError ? (
        <p className="text-destructive text-sm" role="alert" data-testid="watchlist-error">
          {otherError}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" className={PRIMARY} disabled={saving}>
          Save
        </button>
        <button type="button" className={BUTTON} onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** `Edit watchlist` and its form, on the listings page of a company. */
export function EditWatchlist({ company, watchlist }: { company: string; watchlist: NonNullable<Watchlist> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();
  const { lastSwept: _lastSwept, ...initial } = watchlist;

  if (!open) {
    return (
      <button type="button" className={`${BUTTON} w-fit`} onClick={() => setOpen(true)}>
        Edit watchlist
      </button>
    );
  }
  return (
    <Form
      testId="watchlist-form"
      initial={initial}
      withName={false}
      onCancel={() => setOpen(false)}
      onSave={async ({ name: _name, ...fields }) => {
        const result = await send(`/api/companies/${encodeURIComponent(company)}/watchlist`, "PUT", fields);
        if ("code" in result) return result.code;
        startTransition(() => {
          setOpen(false);
          router.refresh();
        });
        return null;
      }}
    />
  );
}

/** `Add a company` and its form, on the list of companies. */
export function AddCompany() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button type="button" className={`${BUTTON} w-fit`} onClick={() => setOpen(true)}>
        Add a company
      </button>
    );
  }
  return (
    <Form
      testId="add-company-form"
      initial={EMPTY}
      withName
      onCancel={() => setOpen(false)}
      onSave={async ({ name, board }) => {
        const result = await send("/api/companies", "POST", { name, board });
        if ("code" in result) return result.code;
        router.push(`/companies/${result.slug}`);
        return null;
      }}
    />
  );
}
