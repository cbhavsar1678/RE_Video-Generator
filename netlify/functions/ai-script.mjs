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
    const projectName = String(body?.projectName || "").slice(0, 120).trim();
    const brandName = String(body?.brandName || "").slice(0, 120).trim();
    const locationLine = String(body?.locationLine || "").slice(0, 160).trim();
    const propertyTagline = String(body?.propertyTagline || "").slice(0, 160).trim();
    const highlights = String(body?.highlights || "").slice(0, 400).trim();
    const language = ["hinglish", "hindi", "english"].includes(body?.language)
      ? body.language
      : "hinglish";
    const tone = body?.tone === "calm" ? "calm" : "excited";
    const durationSec = Math.max(10, Math.min(60, Number(body?.durationSec) || 20));
    const targetWords = Math.round(
      Math.max(18, (durationSec - 4) * (tone === "excited" ? 2.4 : 1.9))
    );

    const langInstruction =
      language === "hinglish"
        ? "Write natural Hindi in Devanagari script blended seamlessly with crisp English real-estate terms (like 3 BHK, resale, rent, modern amenities, site visit, project name)."
        : language === "hindi"
          ? "Write clear, natural, modern Hindi in Devanagari script."
          : "Write crisp, luxury Indian real estate English.";

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });

    const prompt = `You are a top real estate video copywriter. Write a high-converting voiceover script and concise marketing metadata for a ${durationSec}-second property walkthrough video.
Project Name: ${projectName || "Premium Residences"}
Agency / Brand: ${brandName || "Real Estate Partner"}
Location: ${locationLine || "Prime Location"}
Offering: ${propertyTagline || "3 BHK Residences"}
Extra Highlights: ${highlights || "Modern amenities, lush gardens, spacious interiors, prime connectivity"}
Delivery Tone: ${tone === "excited" ? "Excited, energetic, upbeat, slightly fast promo" : "Warm, luxurious, calm, unhurried narration"}
Language Style: ${langInstruction}
Target spoken word count: approximately ${targetWords} words so it finishes smoothly within ${Math.max(8, durationSec - 3)} seconds and ends with a clear call to action to call the number shown below.
Do NOT include stage directions, brackets, emojis, or timestamps inside voiceoverScript.`;

    const models = ["gemini-4-hydrogen", "gemini-2.5-flash"];
    let response;
    let lastErr;
    for (const model of models) {
      try {
        response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                voiceoverScript: { type: Type.STRING },
                propertyTagline: { type: Type.STRING },
                socialCaption: { type: Type.STRING },
              },
              required: ["voiceoverScript", "propertyTagline", "socialCaption"],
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
      voiceoverScript: String(parsed.voiceoverScript || "").slice(0, 780),
      propertyTagline: String(parsed.propertyTagline || "").slice(0, 140),
      socialCaption: String(parsed.socialCaption || "").slice(0, 500),
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "AI script generation failed." },
      502
    );
  }
}
