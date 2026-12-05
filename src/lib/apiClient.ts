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
      "AI backend server is not connected on this static deployment. Set VITE_API_BASE_URL to your backend URL, or upload your own voiceover audio to generate and download videos directly."
    );
  }

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || `Request failed (${resp.status}).`);
  }
  return data as T;
}
