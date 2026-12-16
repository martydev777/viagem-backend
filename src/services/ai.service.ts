// Llamadas a la IA: Gemini como proveedor principal y OpenRouter como respaldo.
import { MAX_OUTPUT_TOKENS, SYSTEM_PROMPT } from "../config/assistant";

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

export interface AiAnswer {
  text: string;
  blocked: boolean;                                    // true si la IA se negó a responder por seguridad
}

// ==================== CONFIGURACIÓN ====================

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_OPENROUTER_MODEL = "nvidia/nemotron-3.5-lightning:free";

const GEMINI_TIMEOUT_MS = 8000;                        // si Gemini tarda más, se usa el respaldo
const OPENROUTER_TIMEOUT_MS = 12000;

const BLOCKED_REASONS = ["SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "RECITATION"];

// Solo las partes de cada respuesta que se usan.
interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
}

interface OpenRouterResponse {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
}

// ==================== AYUDAS ====================

// Lanza un error con el motivo para los logs. No incluye la clave: viaja solo en los encabezados.
async function failWith(provider: string, response: Response): Promise<never> {
  const detail = (await response.text().catch(() => "")).slice(0, 300);
  throw new Error(`${provider} respondió ${response.status}: ${detail}`);
}

// Si la respuesta llegó al límite de largo, la corta en la última oración completa.
function dropUnfinishedSentence(text: string): string {
  return text.match(/^[\s\S]*[.!?](?=\s|$)/)?.[0] ?? text;
}

// ==================== PROVEEDOR PRINCIPAL: GEMINI ====================

async function askGemini(messages: ChatMessage[], systemPrompt: string): Promise<AiAnswer> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Falta configurar GEMINI_API_KEY");

  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },      // las reglas van separadas del usuario
        contents: messages.map(({ role, text }) => ({
          role: role === "assistant" ? "model" : "user",              // Gemini llama "model" al asistente
          parts: [{ text }],
        })),
        generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    }
  );
  if (!response.ok) return failWith("Gemini", response);

  const data = (await response.json()) as GeminiResponse;
  const candidate = data.candidates?.[0];
  const finishReason = candidate?.finishReason ?? "";

  if (data.promptFeedback?.blockReason || BLOCKED_REASONS.includes(finishReason)) {
    return { text: "", blocked: true };
  }

  const text = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought)                                  // descarta el razonamiento interno
    .map((part) => part.text ?? "")
    .join("")
    .trim();
  if (!text) throw new Error(`Gemini devolvió una respuesta vacía (${finishReason})`);

  return { text: finishReason === "MAX_TOKENS" ? dropUnfinishedSentence(text) : text, blocked: false };
}

// ==================== RESPALDO: OPENROUTER ====================

async function askOpenRouter(messages: ChatMessage[], systemPrompt: string): Promise<AiAnswer> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("Falta configurar OPENROUTER_API_KEY");

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL || DEFAULT_OPENROUTER_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        ...messages.map(({ role, text }) => ({ role, content: text })),
      ],
      max_tokens: MAX_OUTPUT_TOKENS,
      reasoning: { enabled: false },                                  // sin razonamiento: responde antes y gasta menos
    }),
    signal: AbortSignal.timeout(OPENROUTER_TIMEOUT_MS),
  });
  if (!response.ok) return failWith("OpenRouter", response);

  const data = (await response.json()) as OpenRouterResponse;
  const choice = data.choices?.[0];
  if (choice?.finish_reason === "content_filter") return { text: "", blocked: true };

  const text = choice?.message?.content?.trim();
  if (!text) throw new Error("OpenRouter devolvió una respuesta vacía");

  return { text: choice?.finish_reason === "length" ? dropUnfinishedSentence(text) : text, blocked: false };
}

// ==================== PEDIR LA RESPUESTA (EN ORDEN) ====================

export async function askAi(messages: ChatMessage[], systemPrompt: string = SYSTEM_PROMPT): Promise<AiAnswer> {
  try {
    return await askGemini(messages, systemPrompt);
  } catch (geminiError) {
    console.error("Falló Gemini, se usa OpenRouter:", geminiError);
  }

  try {
    return await askOpenRouter(messages, systemPrompt);
  } catch (openRouterError) {
    console.error("Falló OpenRouter:", openRouterError);
    throw new Error("AI_UNAVAILABLE");
  }
}
