import { Request, Response } from "express";
import { registerUser, loginUser, getUserById } from "../services/auth.service";  // + getUserById
import { AuthRequest } from "../middlewares/auth.middleware";                     // + el tipo con userId

// ==================== REGISTRO ====================

export async function register(req: Request, res: Response) {
  const { firstName, lastName, email, password } = req.body;               // datos que llegan

  if (
    typeof firstName !== "string" ||
    typeof lastName !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string"
  ) {
    return res.status(400).json({ error: "Faltan datos obligatorios" });
  }

  if (!firstName.trim() || !lastName.trim() || !email.trim() || !password) { // ¿falta algo?
    return res.status(400).json({ error: "Faltan datos obligatorios" });
  }

  if (firstName.trim().length < 2) {
    return res.status(400).json({ error: "Completá tu nombre" });
  }

  if (lastName.trim().length < 2) {
    return res.status(400).json({ error: "Completá tu apellido" });
  }

  if (firstName.trim().length > 100) {
    return res.status(400).json({ error: "El nombre puede tener hasta 100 caracteres" });
  }

  if (lastName.trim().length > 100) {
    return res.status(400).json({ error: "El apellido puede tener hasta 100 caracteres" });
  }

  if (email.trim().length > 255) {
    return res.status(400).json({ error: "El email puede tener hasta 255 caracteres" });
  }

  const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());     // ¿formato de email?
  if (!emailValido) {
    return res.status(400).json({ error: "El email no es válido" });
  }

  if (password.length < 8) {                                               // ¿mínimo 8 caracteres?
    return res.status(400).json({ error: "La contraseña debe tener al menos 8 caracteres" });
  }

  if (password.length > 72) {
    return res.status(400).json({ error: "La contraseña puede tener hasta 72 caracteres" });
  }

  try {
    await registerUser({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email,
      password,
    });                                                                    // crea el usuario
    return res.status(201).json({                                          // mismo mensaje siempre
      message: "Registro recibido. Ya podés iniciar sesión.",
    });
  } catch (error: any) {
    if (error.code?.startsWith("22") || error.code?.startsWith("23")) {
      return res.status(400).json({ error: "Revisá los datos ingresados" });
    }
    console.error(error);                                                  // muestra el error en la terminal
    return res.status(500).json({ error: "Error interno del servidor" });
  }
}

// ==================== LOGIN ====================

export async function login(req: Request, res: Response) {
  const { email, password } = req.body;                                    // datos que llegan

  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) { // ¿falta alguno?
    return res.status(400).json({ error: "Faltan datos obligatorios" });
  }

  try {
    const result = await loginUser(email, password);                       // intenta loguear

    if (!result) {                                                         // si devolvió null…
      return res.status(401).json({ error: "Email o contraseña incorrectos" }); // …mensaje genérico
    }

    return res.status(200).json(result);                                   // OK: devuelve token y usuario
  } catch (error) {
    console.error(error);                                                  // muestra el error en la terminal
    return res.status(500).json({ error: "Error interno del servidor" });
  }
}
// ==================== QUIÉN SOY ====================

export async function me(req: AuthRequest, res: Response) {
  try {
    const user = await getUserById(req.userId as string);   // usa el id que anotó el middleware

    if (!user) {
      res.status(404).json({ error: "Usuario no encontrado" });
      return;
    }

    res.status(200).json({ user });                         // devuelve los datos del usuario logueado
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error interno del servidor" });
  }
}