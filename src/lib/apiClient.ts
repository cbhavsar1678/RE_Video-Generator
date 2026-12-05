const rawBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) || "";
const API_BASE = rawBase.replace(/\/+$/, "");

export function apiUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return API_BASE ? `${API_BASE}${normalized}` : normalized;
}

export async function postJsonApi<T>(
  path: string,
  body: Record<string, unknown>
): Promise<T> {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const resp = await fetch(apiUrl(normalized), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const contentType = resp.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = (await resp.json()) as Record<string, unknown>;
    if (!resp.ok) {
      throw new Error(
        typeof data?.error === "string"
          ? data.error
          : `AI request failed (${resp.status}).`
      );
    }
    return data as T;
  }

  const rawText = await resp.text().catch(() => "");
  if (resp.status >= 500) {
    throw new Error(
      `AI server error (${resp.status}): ${rawText.slice(0, 140) || "Function timed out or encountered an error. Please retry."}`
    );
  }

  throw new Error(
    "AI endpoint was not reached. Redeploy your site from Git on Netlify so serverless functions are built, or click Upload Audio to attach your own voiceover."
  );
}
