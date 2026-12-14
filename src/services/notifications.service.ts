import pool from "../config/database";
import { sendEmail } from "./email.service";

interface TransactionNotification {
  id: string;
  operation: string;
  from: string | null;
  to: string | null;
  amount: number;
  converted: number | null;
  rate: number | null;
  createdAt: string | Date;
  transferId?: string;
  recipientEmail?: string;
}

const OPERATION_TITLES: Record<string, string> = {
  deposit: "Depósito realizado",
  buy: "Compra de divisas confirmada",
  sell: "Venta de divisas confirmada",
  swap: "Conversión realizada",
  transfer_sent: "Transferencia enviada",
  transfer_received: "Transferencia recibida",
};

// Formatear importes con dos decimales.
function formatAmount(amount: number): string {
  return amount.toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// Obtener los datos del usuario autenticado.
async function getUser(userId: string) {
  const result = await pool.query(
    `SELECT first_name, email
     FROM users
     WHERE id = $1`,
    [userId]
  );

  return result.rows[0] ?? null;
}

// Construir el contenido de la notificación.
function buildMessage(
  firstName: string,
  transaction: TransactionNotification
): string {
  const title =
    OPERATION_TITLES[transaction.operation] ??
    "Operación confirmada";

  const currency =
    transaction.from ?? transaction.to ?? "";

  const lines = [
    `Hola, ${firstName}:`,
    "",
    "Tu operación en VIAGEM se realizó correctamente.",
    "",
    `Operación: ${title}`,
    `Importe: ${formatAmount(transaction.amount)} ${currency}`,
  ];

  if (
    transaction.converted !== null &&
    transaction.operation !== "deposit"
  ) {
    lines.push(
      `Importe recibido: ${formatAmount(transaction.converted)} ${transaction.to}`
    );
  }

  if (transaction.rate !== null) {
    lines.push(
      `Tasa de cambio: ${transaction.rate}`
    );
  }

  if (transaction.recipientEmail) {
    lines.push(
      `Destinatario: ${transaction.recipientEmail}`
    );
  }

  lines.push(
    `Fecha: ${new Date(transaction.createdAt).toISOString()}`,
    `Referencia: ${transaction.transferId ?? transaction.id}`,
    "",
    "Podés consultar el detalle en tu historial de movimientos.",
    "",
    "Gracias por utilizar VIAGEM.",
    "",
    "VIAGEM | Tu billetera multidivisa",
    "Este correo corresponde a una operación simulada."
  );

  return lines.join("\n");
}

// Separar los envíos para respetar el límite de SES Sandbox.
let emailQueue: Promise<void> = Promise.resolve();

function enqueueEmail(
  data: Parameters<typeof sendEmail>[0]
): Promise<void> {
  const task = emailQueue.then(async () => {
    try {
      await sendEmail(data);
    } finally {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 1100);
      });
    }
  });

  emailQueue = task.catch(() => undefined);

  return task;
}

// Notificar una operación financiera confirmada.
export async function notifyTransaction(
  userId: string,
  transaction: TransactionNotification
): Promise<void> {
  if (
    process.env.NODE_ENV === "test" ||
    process.env.EMAIL_NOTIFICATIONS_ENABLED !== "true"
  ) {
    return;
  }

  try {
    const user = await getUser(userId);

    if (!user) {
      console.warn(
        "[Notifications] Usuario no encontrado"
      );

      return;
    }

    const title =
      OPERATION_TITLES[transaction.operation] ??
      "Operación confirmada";

    // Notificar al usuario que realizó la operación.
    await enqueueEmail({
      to: user.email,
      subject: `VIAGEM - ${title}`,
      text: buildMessage(
        user.first_name,
        transaction
      ),
    });

    // En las transferencias, notificar también al receptor.
    if (
      transaction.operation === "transfer_sent" &&
      transaction.recipientEmail
    ) {
      await enqueueEmail({
        to: transaction.recipientEmail,
        subject: "VIAGEM - Transferencia recibida",
        text: [
          "Hola:",
          "",
          "Recibiste una transferencia en tu billetera VIAGEM.",
          "",
          `Remitente: ${user.email}`,
          `Importe: ${formatAmount(transaction.amount)} ${transaction.to}`,
          `Fecha: ${new Date(transaction.createdAt).toISOString()}`,
          `Referencia: ${transaction.transferId ?? transaction.id}`,
          "",
          "El importe ya está disponible en tu billetera.",
          "",
          "Gracias por utilizar VIAGEM.",
          "",
          "VIAGEM | Tu billetera multidivisa",
          "Este correo corresponde a una operación simulada.",
        ].join("\n"),
      });
    }

  } catch (error) {
    console.error(
      "[Notifications] Error al generar la notificación:",
      error instanceof Error
        ? error.name
        : "Error desconocido"
    );
  }
}

