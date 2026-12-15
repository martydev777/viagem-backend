interface EmailData {
  to: string;
  subject: string;
  text: string;
}

export async function sendEmail(
  data: EmailData
): Promise<boolean> {
  const url = process.env.EMAIL_FUNCTION_URL;
  const secret = process.env.EMAIL_FUNCTION_SECRET;

  if (!url || !secret) {
    console.warn(
      "[Emails] Falta configurar la función de emails"
    );

    return false;
  }

  try {
    const response = await fetch(url, {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secret}`,
      },

      body: JSON.stringify({
        to: data.to,
        subject: data.subject,
        text: data.text,
      }),

      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });

    if (response.status !== 200) {
      console.error(
        "[Emails] La función respondió:",
        response.status
      );

      return false;
    }

    console.log(
      "[Emails] Correo aceptado correctamente"
    );

    return true;

  } catch (error) {
    console.error(
      "[Emails] No se pudo llamar a la función:",
      error instanceof Error
        ? error.name
        : "Error desconocido"
    );

    return false;
  }
}

