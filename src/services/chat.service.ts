// Lógica del asistente: filtro previo, historial, llamada a la IA y control de la respuesta.
import {
  ASSISTANT_RULES,
  MAX_HISTORY,
  MAX_HISTORY_TEXT_LENGTH,
  OUT_OF_SCOPE_MARK,
  OUT_OF_SCOPE_REPLY,
  SYSTEM_PROMPT,
} from "../config/assistant";
import { isClearlyForeign, isInjectionAttempt, normalizeText } from "../utils/chatFilter";
import { askAi, ChatMessage } from "./ai.service";
import { buildUserContext } from "./userContext.service";

export interface ChatReply {
  reply: string;
  outOfScope: boolean;
}

const OUT_OF_SCOPE: ChatReply = { reply: OUT_OF_SCOPE_REPLY, outOfScope: true };

// ==================== HISTORIAL ====================

function isChatMessage(item: unknown): item is ChatMessage {
  if (typeof item !== "object" || item === null) return false;
  const { role, text } = item as Record<string, unknown>;
  return (role === "user" || role === "assistant") && typeof text === "string" && text.trim() !== "";
}

// El historial lo manda el navegador y se puede falsificar: se queda solo con lo que tiene la forma esperada.
export function cleanHistory(history: unknown): ChatMessage[] {
  if (!Array.isArray(history)) return [];

  const messages = history
    .slice(-MAX_HISTORY)
    .filter(isChatMessage)
    .filter(({ text }) => !isInjectionAttempt(text))
    .map(({ role, text }) => ({ role, text: text.trim().slice(0, MAX_HISTORY_TEXT_LENGTH) }));

  // La conversación tiene que empezar con un mensaje del usuario.
  const firstUser = messages.findIndex(({ role }) => role === "user");
  return firstUser === -1 ? [] : messages.slice(firstUser);
}

// ==================== CONTROL DE LA RESPUESTA ====================

const RULE_STARTS = ASSISTANT_RULES.map((rule) => normalizeText(rule).slice(0, 45));

// Detecta si la IA copió alguna de sus reglas en la respuesta.
function leaksRules(reply: string): boolean {
  const text = normalizeText(reply);
  return RULE_STARTS.some((start) => text.includes(start));
}

// ==================== RESPONDER ====================

export async function getChatReply(message: string, history: unknown, userId: string): Promise<ChatReply> {
  if (isInjectionAttempt(message) || isClearlyForeign(message)) return OUT_OF_SCOPE;  // no gasta tokens

  const userContext = await buildUserContext(userId);
  const answer = await askAi(
    [...cleanHistory(history), { role: "user", text: message }],
    `${SYSTEM_PROMPT}\n\n${userContext}`
  );

  if (answer.blocked || answer.text.includes(OUT_OF_SCOPE_MARK) || leaksRules(answer.text)) {
    return OUT_OF_SCOPE;
  }
  return { reply: answer.text.replace(/\*\*/g, ""), outOfScope: false };
}
