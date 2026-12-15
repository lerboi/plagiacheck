/**
 * Calling the paid tool routes from a page: attaches the Supabase session
 * as a Bearer token and turns HTTP failures into errors a page can act on
 * (sign in, top up, retry).
 */
import { getAuthHeader } from "@/lib/store"

export type ApiErrorKind = "auth" | "tokens" | "busy" | "invalid" | "network" | "aborted"

export class ToolApiError extends Error {
  constructor(
    message: string,
    readonly kind: ApiErrorKind,
    readonly status: number,
  ) {
    super(message)
    this.name = "ToolApiError"
  }

  /** Worth trying the same request again. */
  get retryable(): boolean {
    return this.kind === "busy" || this.kind === "network"
  }
}

export async function errorFromResponse(res: Response): Promise<ToolApiError> {
  let serverMessage = ""
  try {
    const data = (await res.json()) as { error?: unknown }
    if (data && typeof data.error === "string") serverMessage = data.error
  } catch {
    // Not JSON (a proxy error page, a body-size rejection).
  }
  switch (res.status) {
    case 401:
      return new ToolApiError("You're signed out. Sign in to continue.", "auth", 401)
    case 402:
      return new ToolApiError("You don't have enough tokens for this.", "tokens", 402)
    case 400:
    case 413:
    case 415:
    case 422:
      return new ToolApiError(
        serverMessage || (res.status === 413 ? "That upload is too large." : "That request couldn't be processed."),
        "invalid",
        res.status,
      )
    case 429:
      return new ToolApiError("Too many requests at once. Wait a moment and try again.", "busy", 429)
    default:
      return new ToolApiError(
        res.status >= 500 && res.status !== 500 && serverMessage
          ? serverMessage
          : "Something went wrong on our side. Any tokens for this run were refunded. Try again.",
        "busy",
        res.status,
      )
  }
}

export function toToolError(error: unknown): ToolApiError {
  if (error instanceof ToolApiError) return error
  if (error instanceof DOMException && error.name === "AbortError") return new ToolApiError("Cancelled.", "aborted", 0)
  return new ToolApiError("Couldn't reach the server. Check your connection and try again.", "network", 0)
}

async function send<T>(url: string, init: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch (error) {
    throw toToolError(error)
  }
  if (!res.ok) throw await errorFromResponse(res)
  try {
    return (await res.json()) as T
  } catch {
    throw new ToolApiError("The server sent an unreadable reply. Try again.", "busy", res.status)
  }
}

/** POST JSON to a tool route with the user's session. */
export async function postTool<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const auth = await getAuthHeader()
  if (!auth.Authorization) throw new ToolApiError("You're signed out. Sign in to continue.", "auth", 401)
  return send<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...auth },
    body: JSON.stringify(body),
    signal,
  })
}

/** POST multipart form data (audio uploads) with the user's session. */
export async function postForm<T>(url: string, form: FormData, signal?: AbortSignal): Promise<T> {
  const auth = await getAuthHeader()
  if (!auth.Authorization) throw new ToolApiError("You're signed out. Sign in to continue.", "auth", 401)
  return send<T>(url, { method: "POST", headers: auth, body: form, signal })
}
