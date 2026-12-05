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

function parseSampleRate(mimeType) {
  if (typeof mimeType !== "string") return 24000;
  const m = mimeType.match(/rate=(\d+)/i);
  return m ? Number(m[1]) || 24000 : 24000;
}

function ensureWavBuffer(rawBuffer, mimeType) {
  if (
    rawBuffer.length >= 44 &&
    rawBuffer.toString("ascii", 0, 4) === "RIFF" &&
    rawBuffer.toString("ascii", 8, 12) === "WAVE"
  ) {
    return rawBuffer;
  }
  const sampleRate = parseSampleRate(mimeType);
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + rawBuffer.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(rawBuffer.length, 40);
  return Buffer.concat([header, rawBuffer]);
}

function parseWavDuration(buffer) {
  if (buffer.length < 44) return 0;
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

function isModelUnavailableError(err) {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("unknown_model") ||
    msg.includes("unable to find suitable provider") ||
    msg.includes("NOT_FOUND") ||
    msg.includes("is not found") ||
    msg.includes("404") ||
    msg.includes("does not support")
  );
}

async function synthesizeWithModel(client, model, text, voiceName, style, useSpeechMetadata) {
  const contents = useSpeechMetadata
    ? [
        {
          role: "user",
          parts: [
            {
              text,
              speechMetadata: { style },
            },
          ],
        },
      ]
    : [
        {
          role: "user",
          parts: [
            {
              text: `Speak the following narration in this vocal style (${style}):\n\n${text}`,
            },
          ],
        },
      ];

  const response = await client.models.generateContent({
    model,
    contents,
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
  const rawBase64 = part?.inlineData?.data;
  const rawMime = part?.inlineData?.mimeType || "audio/wav";
  if (!rawBase64) {
    throw new Error("Voice synthesis returned no audio payload.");
  }

  const rawBuf = Buffer.from(rawBase64, "base64");
  const wavBuf = ensureWavBuffer(rawBuf, rawMime);
  return {
    audioBase64: wavBuf.toString("base64"),
    mimeType: "audio/wav",
    durationSec: parseWavDuration(wavBuf),
  };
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
    const rawText = typeof body?.text === "string" ? body.text.trim() : "";
    const rawVoice = typeof body?.voiceName === "string" ? body.voiceName.trim() : "Kore";
    const rawStyle =
      typeof body?.style === "string" && body.style.trim().length > 0
        ? body.style.trim()
        : "Excited, enthusiastic, energetic, slightly fast-paced young Indian female real estate presenter speaking vibrant, cheerful Hindi with an upbeat smile and lively promotional energy.";

    if (!rawText) return jsonResponse({ error: "Voiceover script text is required." }, 400);
    if (rawText.length > 800) {
      return jsonResponse({ error: "Voiceover script exceeds 800 characters." }, 400);
    }

    const voiceName = ALLOWED_VOICES.has(rawVoice) ? rawVoice : "Kore";

    const defaultClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });

    // If Netlify AI Gateway rejects newer TTS models and the user configured a real Google API key,
    // also prepare a direct Google Gemini API client bypassing GOOGLE_GEMINI_BASE_URL.
    const clients = [defaultClient];
    if (process.env.GOOGLE_GEMINI_BASE_URL && apiKey.startsWith("AIza")) {
      clients.push(
        new GoogleGenAI({
          apiKey,
          apiVersion: "v1beta",
          httpOptions: {
            baseUrl: "https://generativelanguage.googleapis.com",
            headers: { "User-Agent": "aistudio-build" },
          },
        })
      );
    }

    const modelAttempts = [
      { model: "gemini-3.8-flash-lite-tts", useSpeechMetadata: true },
      { model: "gemini-3.8-flash-tts", useSpeechMetadata: true },
      { model: "gemini-2.5-flash-preview-tts", useSpeechMetadata: false },
    ];

    let lastErr;
    for (const client of clients) {
      for (const attempt of modelAttempts) {
        try {
          const result = await synthesizeWithModel(
            client,
            attempt.model,
            rawText,
            voiceName,
            rawStyle,
            attempt.useSpeechMetadata
          );
          return jsonResponse(result);
        } catch (err) {
          lastErr = err;
          if (!isModelUnavailableError(err)) {
            const msg = err instanceof Error ? err.message : String(err);
            const retryable = msg.includes("503") || msg.includes("500") || msg.includes("UNAVAILABLE");
            if (retryable) {
              await new Promise((r) => setTimeout(r, 700));
              try {
                const retryRes = await synthesizeWithModel(
                  client,
                  attempt.model,
                  rawText,
                  voiceName,
                  rawStyle,
                  attempt.useSpeechMetadata
                );
                return jsonResponse(retryRes);
              } catch (retryErr) {
                lastErr = retryErr;
              }
            }
          }
        }
      }
    }

    const errMsg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    return jsonResponse({ error: errMsg || "Failed to generate voiceover audio." }, 502);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Failed to generate voiceover audio." },
      502
    );
  }
}
