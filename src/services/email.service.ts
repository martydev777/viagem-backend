import { SendEmailCommand } from "@aws-sdk/client-ses";
import sesClient from "../config/ses";

interface EmailData {
  to: string;
  subject: string;
  text: string;
}

export async function sendEmail(
  data: EmailData
): Promise<boolean> {
  try {
    const fromEmail = process.env.SES_FROM_EMAIL;

    if (!fromEmail) {
      console.warn(
        "[SES] No se configuró SES_FROM_EMAIL"
      );

      return false;
    }

    const command = new SendEmailCommand({
      Source: fromEmail,

      Destination: {
        ToAddresses: [data.to],
      },

      Message: {
        Subject: {
          Data: data.subject,
          Charset: "UTF-8",
        },

        Body: {
          Text: {
            Data: data.text,
            Charset: "UTF-8",
          },
        },
      },
    });

    const result = await sesClient.send(command, {
      abortSignal: AbortSignal.timeout(10000),
    });

    console.log(
      "[SES] Correo aceptado:",
      result.MessageId
    );

    return true;

  } catch (error) {
    console.error(
      "[SES] No se pudo enviar el correo:",
      error instanceof Error
        ? error.name
        : "Error desconocido"
    );

    return false;
  }
}

