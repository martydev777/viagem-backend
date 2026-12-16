import { Response } from "express";
import { MAX_MESSAGE_LENGTH } from "../config/assistant";
import { AuthRequest } from "../middlewares/auth.middleware";
import { getChatReply } from "../services/chat.service";

export async function createChatReply(req: AuthRequest, res: Response) {
  const { message, history } = req.body ?? {};
  const question = typeof message === "string" ? message.trim() : "";

  if (!question) {
    return res.status(400).json({ error: "Escribí tu pregunta" });
  }

  if (question.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: `Tu pregunta puede tener hasta ${MAX_MESSAGE_LENGTH} caracteres` });
  }

  try {
    return res.status(200).json(await getChatReply(question, history, req.userId as string));
  } catch (error) {
    if (error instanceof Error && error.message === "AI_UNAVAILABLE") {   // fallaron Gemini y OpenRouter
      return res.status(503).json({
        error: "El asistente no está disponible ahora. Probá de nuevo en unos minutos.",
      });
    }
    console.error(error);
    return res.status(500).json({ error: "Error interno del servidor" });
  }
}
