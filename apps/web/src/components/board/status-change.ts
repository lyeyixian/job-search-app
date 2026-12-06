import type { Status } from "./labels";

/** Sends a new status to the API through Web. Returns the code of the failure, or null. */
export async function sendStatus(slug: string, status: Status): Promise<string | null> {
  try {
    const response = await fetch(`/api/applications/${encodeURIComponent(slug)}/status`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (response.ok) return null;
    const problem: { code?: unknown } = await response.json();
    return typeof problem.code === "string" ? problem.code : "api_unreachable";
  } catch {
    return "api_unreachable";
  }
}

// Web decides what to show from the code of the error, not from its text.
export function statusFailureText(code: string): string {
  switch (code) {
    case "note_not_found":
      return "The status did not change. The application is no longer in the vault.";
    case "api_unreachable":
      return "The status did not change. The API cannot be reached.";
    default:
      return "The status did not change.";
  }
}

/** The type of the data that a dragged card carries. */
export const CARD_DRAG_TYPE = "application/x-job-search-slug";
