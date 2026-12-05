import { GoogleGenAI, Type } from "@google/genai";

const VALID_MOTIONS = new Set([
  "zoom-in",
  "zoom-out",
  "pan-left",
  "pan-right",
  "tilt-up",
  "tilt-down",
]);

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
    const imageBase64 = typeof body?.imageBase64 === "string" ? body.imageBase64 : "";
    if (!imageBase64 || imageBase64.length > 4_000_000) {
      return jsonResponse({ error: "Valid image payload is required." }, 400);
    }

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
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: "image/jpeg",
                  data: imageBase64,
                },
              },
              {
                text: "Analyze this real estate architectural photo. Classify whether it is an 'exterior' (building facade, garden, courtyard, pool, walkway, sports court, terrace exterior) or 'interior' (living room, dining, kitchen, bedroom, bathroom, balcony lounge). Write a refined 2 to 4 word luxury architectural caption title (e.g. 'Twilight Courtyard Pavilion', 'Panoramic Living & Dining'). Also choose the most cinematic Ken Burns camera motion from: zoom-in, zoom-out, pan-left, pan-right, tilt-up, tilt-down.",
              },
            ],
          },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING, enum: ["exterior", "interior"] },
                title: { type: Type.STRING },
                recommendedMotion: {
                  type: Type.STRING,
                  enum: ["zoom-in", "zoom-out", "pan-left", "pan-right", "tilt-up", "tilt-down"],
                },
              },
              required: ["category", "title", "recommendedMotion"],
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
      category: parsed.category === "interior" ? "interior" : "exterior",
      title: String(parsed.title || "Architectural View").slice(0, 80),
      recommendedMotion: VALID_MOTIONS.has(parsed.recommendedMotion)
        ? parsed.recommendedMotion
        : "zoom-in",
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "AI photo analysis failed." },
      502
    );
  }
}
