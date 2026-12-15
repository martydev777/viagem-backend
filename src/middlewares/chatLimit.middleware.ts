import { NextFunction, Response } from "express";
import { AuthRequest } from "./auth.middleware";

// Límite de preguntas por usuario. Se guarda en memoria: se reinicia junto con el servidor.

const WINDOW_MS = 60 * 1000;                           // 1 minuto
export const MAX_MESSAGES_PER_WINDOW = 20;

const requestsByUser = new Map<string, number[]>();    // por usuario, cuándo hizo cada pregunta

export function clearChatLimit() {                     // vacía el registro (se usa en los tests)
  requestsByUser.clear();
}

// Saca a los usuarios sin preguntas en el último minuto, para que el registro no crezca sin límite.
function removeInactiveUsers(now: number) {
  for (const [userId, times] of requestsByUser) {
    if (now - times[times.length - 1] >= WINDOW_MS) requestsByUser.delete(userId);
  }
}

// Va después de authMiddleware, porque necesita el id del usuario.
export function chatLimitMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.userId) {
    res.status(401).json({ error: "Usuario no autenticado" });
    return;
  }

  const now = Date.now();
  removeInactiveUsers(now);

  const recent = (requestsByUser.get(req.userId) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_MESSAGES_PER_WINDOW) {
    res.status(429).json({ error: "Hiciste muchas preguntas seguidas. Esperá un minuto." });
    return;
  }

  requestsByUser.set(req.userId, [...recent, now]);
  next();
}
