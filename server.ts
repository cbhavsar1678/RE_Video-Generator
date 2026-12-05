import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_VOICES = new Set(["Kore", "Zephyr", "Puck", "Charon", "Fenrir"]);

// Standard Gemini client for text & multimodal AI studio features
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated TTS client using v1beta as required for speechConfig & speechMetadata
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface CachedAudio {
  audioBase64: string;
  mimeType: string;
  durationSec: number;
}

const ttsCache = new Map<string, CachedAudio>();

function parseSampleRate(mimeType: string): number {
  const m = mimeType.match(/rate=(\d+)/i);
  return m ? Number(m[1]) || 24000 : 24000;
}

function ensureWavBuffer(rawBuffer: Buffer, mimeType: string): Buffer {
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

function parseWavDuration(buffer: Buffer): number {
  if (buffer.length < 44) return 0;
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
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

function isModelUnavailableError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    message.includes("unknown_model") ||
    message.includes("unable to find suitable provider") ||
    message.includes("NOT_FOUND") ||
    message.includes("is not found") ||
    message.includes("404") ||
    message.includes("does not support")
  );
}

async function generateVoiceoverWithRetry(
  text: string,
  voiceName: string,
  style: string,
  attempts = 2
): Promise<CachedAudio> {
  const modelAttempts = [
    { model: "gemini-3.8-flash-lite-tts", useSpeechMetadata: true },
    { model: "gemini-3.8-flash-tts", useSpeechMetadata: true },
    { model: "gemini-2.5-flash-preview-tts", useSpeechMetadata: false },
  ];

  let lastError: unknown;
  for (const spec of modelAttempts) {
    for (let i = 0; i <= attempts; i++) {
      try {
        const contents = spec.useSpeechMetadata
          ? [
              {
                role: "user",
                parts: [
                  {
                    text,
                    speechMetadata: { style },
                  } as Record<string, unknown>,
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

        const response = await ttsAi.models.generateContent({
          model: spec.model,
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

        const wavBuffer = ensureWavBuffer(Buffer.from(rawBase64, "base64"), rawMime);
        const durationSec = parseWavDuration(wavBuffer);

        return {
          audioBase64: wavBuffer.toString("base64"),
          mimeType: "audio/wav",
          durationSec,
        };
      } catch (err: unknown) {
        lastError = err;
        if (isModelUnavailableError(err)) {
          break;
        }
        const message = err instanceof Error ? err.message : String(err);
        const isRetryable =
          message.includes("503") ||
          message.includes("500") ||
          message.includes("UNAVAILABLE") ||
          message.includes("timeout");
        if (!isRetryable || i === attempts) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 700 * (i + 1)));
      }
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "6mb" }));

  // Allow optional cross-origin requests from static frontends (e.g. Netlify)
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // 1. Gemini Female Voiceover Synthesis (TTS)
  app.post("/api/voiceover", async (req, res) => {
    try {
      const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
      const rawVoice = typeof req.body?.voiceName === "string" ? req.body.voiceName.trim() : "Kore";
      const rawStyle =
        typeof req.body?.style === "string" && req.body.style.trim().length > 0
          ? req.body.style.trim()
          : "Excited, enthusiastic, energetic, slightly fast-paced young Indian female real estate presenter speaking vibrant, cheerful Hindi with an upbeat smile and lively promotional energy.";

      if (!rawText) {
        res.status(400).json({ error: "Voiceover script text is required." });
        return;
      }
      if (rawText.length > 800) {
        res.status(400).json({ error: "Voiceover script exceeds 800 characters." });
        return;
      }

      const voiceName = ALLOWED_VOICES.has(rawVoice) ? rawVoice : "Kore";
      const bypassCache = Boolean(req.body?.bypassCache);
      const cacheKey = `${voiceName}::${rawStyle}::${rawText}`;
      const cached = !bypassCache ? ttsCache.get(cacheKey) : undefined;
      if (cached) {
        res.json(cached);
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: "Voiceover service is not configured. Please check GEMINI_API_KEY in Settings > Secrets.",
        });
        return;
      }

      const result = await generateVoiceoverWithRetry(rawText, voiceName, rawStyle);

      if (ttsCache.size > 24) {
        const firstKey = ttsCache.keys().next().value;
        if (firstKey) ttsCache.delete(firstKey);
      }
      ttsCache.set(cacheKey, result);

      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to generate voiceover audio.";
      console.error("[/api/voiceover] error:", message);
      res.status(502).json({ error: message });
    }
  });

  // 2. AI Real Estate Script, Tagline & Social Caption Generator
  app.post("/api/ai/script", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: "AI service is not configured. Please check GEMINI_API_KEY in Settings > Secrets.",
        });
        return;
      }

      const projectName = String(req.body?.projectName || "").slice(0, 120).trim();
      const brandName = String(req.body?.brandName || "").slice(0, 120).trim();
      const locationLine = String(req.body?.locationLine || "").slice(0, 160).trim();
      const propertyTagline = String(req.body?.propertyTagline || "").slice(0, 160).trim();
      const highlights = String(req.body?.highlights || "").slice(0, 400).trim();
      const language = ["hinglish", "hindi", "english"].includes(req.body?.language)
        ? req.body.language
        : "hinglish";
      const tone = req.body?.tone === "calm" ? "calm" : "excited";
      const durationSec = Math.max(10, Math.min(60, Number(req.body?.durationSec) || 20));

      const targetWords = Math.round(Math.max(18, (durationSec - 4) * (tone === "excited" ? 2.4 : 1.9)));

      const langInstruction =
        language === "hinglish"
          ? "Write natural Hindi in Devanagari script blended seamlessly with crisp English real-estate terms (like 3 BHK, resale, rent, modern amenities, site visit, project name)."
          : language === "hindi"
            ? "Write clear, natural, modern Hindi in Devanagari script."
            : "Write crisp, luxury Indian real estate English.";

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

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              voiceoverScript: {
                type: Type.STRING,
                description: "Spoken narration text only, no brackets or stage cues.",
              },
              propertyTagline: {
                type: Type.STRING,
                description: "Short 4-7 word property tagline for video overlay.",
              },
              socialCaption: {
                type: Type.STRING,
                description: "Ready-to-post Instagram Reel / YouTube Shorts caption with 4 relevant hashtags.",
              },
            },
            required: ["voiceoverScript", "propertyTagline", "socialCaption"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json({
        voiceoverScript: String(parsed.voiceoverScript || "").slice(0, 780),
        propertyTagline: String(parsed.propertyTagline || "").slice(0, 140),
        socialCaption: String(parsed.socialCaption || "").slice(0, 500),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "AI script generation failed.";
      console.error("[/api/ai/script] error:", message);
      res.status(502).json({ error: message });
    }
  });

  // 3. AI Fit / Polish Existing Script to Exact Video Duration
  app.post("/api/ai/fit-script", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: "AI service is not configured. Please check GEMINI_API_KEY in Settings > Secrets.",
        });
        return;
      }

      const script = String(req.body?.script || "").slice(0, 800).trim();
      const targetDurationSec = Math.max(8, Math.min(60, Number(req.body?.targetDurationSec) || 20));
      const tone = req.body?.tone === "calm" ? "calm" : "excited";

      if (!script) {
        res.status(400).json({ error: "Please enter a script first to optimize." });
        return;
      }

      const targetWords = Math.round(Math.max(14, (targetDurationSec - 2.5) * (tone === "excited" ? 2.4 : 1.9)));

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Rewrite and tighten/polish this real estate voiceover script so it preserves the exact same language (Hindi/Hinglish/English), project names, and key selling points, while flowing naturally in approximately ${targetWords} words for a ${targetDurationSec}-second video cut. Return spoken text only (no brackets or emojis).\n\nOriginal Script:\n${script}`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              voiceoverScript: {
                type: Type.STRING,
                description: "Refined spoken narration fitted to target duration.",
              },
            },
            required: ["voiceoverScript"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json({
        voiceoverScript: String(parsed.voiceoverScript || script).slice(0, 780),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "AI script polish failed.";
      console.error("[/api/ai/fit-script] error:", message);
      res.status(502).json({ error: message });
    }
  });

  // 4. AI Multimodal Photo Auto-Classifier & Architectural Captioner
  app.post("/api/ai/analyze-photo", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: "AI service is not configured. Please check GEMINI_API_KEY in Settings > Secrets.",
        });
        return;
      }

      const imageBase64 = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64 : "";
      if (!imageBase64 || imageBase64.length > 4_000_000) {
        res.status(400).json({ error: "Valid image payload is required." });
        return;
      }

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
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
              category: {
                type: Type.STRING,
                enum: ["exterior", "interior"],
              },
              title: {
                type: Type.STRING,
                description: "Refined 2-4 word architectural title.",
              },
              recommendedMotion: {
                type: Type.STRING,
                enum: ["zoom-in", "zoom-out", "pan-left", "pan-right", "tilt-up", "tilt-down"],
              },
            },
            required: ["category", "title", "recommendedMotion"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      const validMotions = new Set([
        "zoom-in",
        "zoom-out",
        "pan-left",
        "pan-right",
        "tilt-up",
        "tilt-down",
      ]);
      res.json({
        category: parsed.category === "interior" ? "interior" : "exterior",
        title: String(parsed.title || "Architectural View").slice(0, 80),
        recommendedMotion: validMotions.has(parsed.recommendedMotion)
          ? parsed.recommendedMotion
          : "zoom-in",
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "AI photo analysis failed.";
      console.error("[/api/ai/analyze-photo] error:", message);
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Saiven Realty Walkthrough Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
