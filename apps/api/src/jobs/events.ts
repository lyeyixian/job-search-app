import type { Job } from "./jobs.js";

/**
 * Hands each change of a job to the pages that follow it. The worker and the API send a
 * `NOTIFY` with the id of the job on each change, and the API listens on one connection. See
 * ADR-0030.
 */
export class JobEvents {
  readonly #followers = new Map<string, Set<() => void>>();

  /** Calls `onChange` after each change of the job, until the returned function runs. */
  follow(id: string, onChange: () => void): () => void {
    const followers = this.#followers.get(id) ?? new Set();
    followers.add(onChange);
    this.#followers.set(id, followers);
    return () => {
      followers.delete(onChange);
      if (followers.size === 0) this.#followers.delete(id);
    };
  }

  /** The payload of one `NOTIFY`: the id of the job that changed. */
  changed(id: string): void {
    for (const onChange of this.#followers.get(id) ?? []) onChange();
  }
}

/** True if a job will not change again. */
export function ended(job: Job): boolean {
  return job.state === "done" || job.state === "stopped" || job.state === "failed";
}
