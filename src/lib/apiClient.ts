const rawBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) || "";
const API_BASE = rawBase.replace(/\/+$/, "");

const NETLIFY_FUNCTION_MAP: Record<string, string> = {
  "/api/voiceover": "/.netlify/functions/voiceover",
  "/api/ai/script": "/.netlify/functions/ai-script",
  "/api/ai/fit-script": "/.netlify/functions/ai-fit-script",
  "/api/ai/analyze-photo": "/.netlify/functions/ai-analyze-photo",
};

export function apiUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return API_BASE ? `${API_BASE}${normalized}` : normalized;
}

async function tryPostJson(
  url: string,
  body: Record<string, unknown>
): Promise<{ isJson: boolean; ok: boolean; status: number; data: Record<string, unknown> }> {
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const contentType = resp.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return { isJson: false, ok: false, status: resp.status, data: {} };
  }
  const data = (await resp.json()) as Record<string, unknown>;
  return { isJson: true, ok: resp.ok, status: resp.status, data };
}

export async function postJsonApi<T>(
  path: string,
  body: Record<string, unknown>
): Promise<T> {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const candidates: string[] = [apiUrl(normalized)];

  // On Netlify, if /api/* was caught by SPA rewrite, retry /.netlify/functions/* directly
  const netlifyFnPath = NETLIFY_FUNCTION_MAP[normalized];
  if (!API_BASE && netlifyFnPath) {
    candidates.push(netlifyFnPath);
  }

  for (const url of candidates) {
    try {
      const result = await tryPostJson(url, body);
      if (result.isJson) {
        if (!result.ok) {
          throw new Error(
            typeof result.data?.error === "string"
              ? result.data.error
              : `Request failed (${result.status}).`
          );
        }
        return result.data as T;
      }
    } catch (err) {
      // If we got a real JSON API error (like missing GEMINI_API_KEY), surface it right away
      if (err instanceof Error && !err.message.includes("Failed to fetch")) {
        throw err;
      }
    }
  }

  throw new Error(
    "Live AI server is unavailable on this static upload. Deploy via Git to Netlify (with GEMINI_API_KEY in Site Environment Variables) for live AI voiceover & scripts, or click Upload Audio to attach your own voiceover."
  );
}
