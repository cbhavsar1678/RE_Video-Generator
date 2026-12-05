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
  const resp = await fetch(apiUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const contentType = resp.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error(
      "AI endpoint not found on this deployment. Make sure Netlify Functions are deployed (redeploy after latest commit) and GEMINI_API_KEY is added in Netlify Site configuration → Environment variables."
    );
  }

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || `Request failed (${resp.status}).`);
  }
  return data as T;
}
