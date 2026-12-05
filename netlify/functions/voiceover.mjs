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

async function synthesizeSpeech(client, model, text, voiceName, style, useSpeechMetadata) {
  const contents = useSpeechMetadata
    ? [
        {
          role: "user",
          parts: [{ text, speechMetadata: { style } }],
        },
      ]
    : [
        {
          role: "user",
          parts: [
            {
              text: `Speak the following real-estate narration in this style (${style}):\n\n${text}`,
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
  const rawMime = part?.inlineData?.mimeType || "audio/L16;codec=pcm;rate=24000";
  if (!rawBase64) {
    throw new Error("Voice synthesis returned no audio payload.");
  }

  const wavBuf = ensureWavBuffer(Buffer.from(rawBase64, "base64"), rawMime);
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
            "GEMINI_API_KEY is not configured in Netlify Environment Variables. Add your Google Gemini API key in Netlify → Site configuration → Environment variables and redeploy.",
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
        : "Excited, enthusiastic, energetic, slightly fast-paced young Indian female real estate presenter speaking vibrant, cheerful Hindi with an upbeat smile.";

    if (!rawText) return jsonResponse({ error: "Voiceover script text is required." }, 400);
    if (rawText.length > 800) {
      return jsonResponse({ error: "Voiceover script exceeds 800 characters." }, 400);
    }

    const voiceName = ALLOWED_VOICES.has(rawVoice) ? rawVoice : "Kore";

    // When a real Google AI Studio key (AIza...) is provided on Netlify, call Google Gemini directly
    // to avoid Netlify AI Gateway rejecting TTS models or adding proxy latency.
    const useDirectGoogle = apiKey.startsWith("AIza");
    const client = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        ...(useDirectGoogle ? { baseUrl: "https://generativelanguage.googleapis.com" } : {}),
        headers: { "User-Agent": "aistudio-build" },
      },
    });

    // Try public Gemini TTS model first on Netlify so execution finishes fast (well within 10s limit)
    const attempts = [
      { model: "gemini-2.5-flash-preview-tts", useSpeechMetadata: false },
      { model: "gemini-3.8-flash-lite-tts", useSpeechMetadata: true },
    ];

    let lastErr;
    for (const attempt of attempts) {
      try {
        const result = await synthesizeSpeech(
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
      }
    }

    const errMsg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    return jsonResponse(
      { error: errMsg || "Voiceover synthesis failed on this provider." },
      502
    );
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Failed to generate voiceover audio." },
      502
    );
  }
}

export const config = {
  path: "/api/voiceover",
};
