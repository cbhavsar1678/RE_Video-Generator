import { GoogleGenAI } from "@google/genai";

const ALLOWED_VOICES = new Set(["Kore", "Zephyr", "Puck", "Charon", "Fenrir"]);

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

function parseWavDuration(buffer) {
  if (buffer.length < 44) return 0;
  if (
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return buffer.length / (24000 * 2);
  }
  const byteRate = buffer.readUInt32LE(28);
  if (!byteRate) return 0;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (chunkId === "data") {
      return chunkSize / byteRate;
    }
    offset += 8 + chunkSize;
  }
  return (buffer.length - 44) / byteRate;
}

export default async function handler(req) {
  if (req.method === "OPTIONS") {
    return jsonResponse({}, 204);
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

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
    const rawText = typeof body?.text === "string" ? body.text.trim() : "";
    const rawVoice = typeof body?.voiceName === "string" ? body.voiceName.trim() : "Kore";
    const rawStyle =
      typeof body?.style === "string" && body.style.trim().length > 0
        ? body.style.trim()
        : "Excited, enthusiastic, energetic, slightly fast-paced young Indian female real estate presenter speaking vibrant, cheerful Hindi with an upbeat smile and lively promotional energy.";

    if (!rawText) {
      return jsonResponse({ error: "Voiceover script text is required." }, 400);
    }
    if (rawText.length > 800) {
      return jsonResponse({ error: "Voiceover script exceeds 800 characters." }, 400);
    }

    const voiceName = ALLOWED_VOICES.has(rawVoice) ? rawVoice : "Kore";
    const ttsAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    let lastErr;
    for (let i = 0; i <= 2; i++) {
      try {
        const response = await ttsAi.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: rawText,
                  speechMetadata: { style: rawStyle },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

        const part = response.candidates?.[0]?.content?.parts?.[0];
        const base64Audio = part?.inlineData?.data;
        const mimeType = part?.inlineData?.mimeType || "audio/wav";
        if (!base64Audio) {
          throw new Error("Voice synthesis returned no audio payload.");
        }

        const wavBuffer = Buffer.from(base64Audio, "base64");
        const durationSec = parseWavDuration(wavBuffer);
        return jsonResponse({ audioBase64: base64Audio, mimeType, durationSec });
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const retryable =
          msg.includes("503") || msg.includes("500") || msg.includes("UNAVAILABLE");
        if (!retryable || i === 2) throw err;
        await new Promise((r) => setTimeout(r, 700 * (i + 1)));
      }
    }
    throw lastErr;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate voiceover audio.";
    return jsonResponse({ error: message }, 502);
  }
}

export const config = {
  path: "/api/voiceover",
};
