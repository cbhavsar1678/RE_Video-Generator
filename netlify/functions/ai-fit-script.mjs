import { GoogleGenAI, Type } from "@google/genai";

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

function isModelUnavailableError(err) {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("unknown_model") ||
    msg.includes("unable to find suitable provider") ||
    msg.includes("NOT_FOUND") ||
    msg.includes("is not found") ||
    msg.includes("404")
  );
}

export default async function handler(req) {
  if (req.method === "OPTIONS") return jsonResponse({}, 204);
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return jsonResponse(
        {
          error:
            "GEMINI_API_KEY is missing in Netlify Environment Variables. Add GEMINI_API_KEY in Netlify → Site configuration → Environment variables and trigger a redeploy.",
        },
        500
      );
    }

    const body = await req.json();
    const script = String(body?.script || "").slice(0, 800).trim();
    const targetDurationSec = Math.max(8, Math.min(60, Number(body?.targetDurationSec) || 20));
    const tone = body?.tone === "calm" ? "calm" : "excited";

    if (!script) {
      return jsonResponse({ error: "Please enter a script first to optimize." }, 400);
    }

    const targetWords = Math.round(
      Math.max(14, (targetDurationSec - 2.5) * (tone === "excited" ? 2.4 : 1.9))
    );

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });

    const models = ["gemini-4-hydrogen", "gemini-2.5-flash"];
    let response;
    let lastErr;
    for (const model of models) {
      try {
        response = await ai.models.generateContent({
          model,
          contents: `Rewrite and tighten/polish this real estate voiceover script so it preserves the exact same language (Hindi/Hinglish/English), project names, and key selling points, while flowing naturally in approximately ${targetWords} words for a ${targetDurationSec}-second video cut. Return spoken text only (no brackets or emojis).\n\nOriginal Script:\n${script}`,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                voiceoverScript: { type: Type.STRING },
              },
              required: ["voiceoverScript"],
            },
          },
        });
        break;
      } catch (err) {
        lastErr = err;
        if (!isModelUnavailableError(err)) throw err;
      }
    }
    if (!response) throw lastErr;

    const parsed = JSON.parse((response.text ?? "{}").trim());
    return jsonResponse({
      voiceoverScript: String(parsed.voiceoverScript || script).slice(0, 780),
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "AI script polish failed." },
      502
    );
  }
}
