import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

import sesClient from "../config/ses";
import { sendEmail } from "./email.service";

vi.mock("../config/ses", () => ({
  default: {
    send: vi.fn(),
  },
}));

const sendMock = vi.mocked(sesClient.send);

const emailData = {
  to: "usuario@example.com",
  subject: "VIAGEM - Prueba",
  text: "Operación realizada correctamente.",
};

describe("Servicio de correos AWS SES", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    vi.stubEnv(
      "SES_FROM_EMAIL",
      "viagem@example.com"
    );

    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("envía un correo correctamente", async () => {
    sendMock.mockResolvedValue({
      MessageId: "test-message-123",
    } as never);

    const result = await sendEmail(emailData);

    expect(result).toBe(true);
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("utiliza el remitente configurado", async () => {
    sendMock.mockResolvedValue({} as never);

    await sendEmail(emailData);

    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          Source: "viagem@example.com",
        }),
      }),
      expect.any(Object)
    );
  });

  it("utiliza el destinatario correcto", async () => {
    sendMock.mockResolvedValue({} as never);

    await sendEmail(emailData);

    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          Destination: {
            ToAddresses: ["usuario@example.com"],
          },
        }),
      }),
      expect.any(Object)
    );
  });

  it("envía el asunto y contenido correctos", async () => {
    sendMock.mockResolvedValue({} as never);

    await sendEmail(emailData);

    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          Message: {
            Subject: {
              Data: emailData.subject,
              Charset: "UTF-8",
            },
            Body: {
              Text: {
                Data: emailData.text,
                Charset: "UTF-8",
              },
            },
          },
        }),
      }),
      expect.any(Object)
    );
  });

  it("no envía correos si falta el remitente", async () => {
    vi.stubEnv("SES_FROM_EMAIL", "");

    const result = await sendEmail(emailData);

    expect(result).toBe(false);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("controla una caída de AWS SES", async () => {
    sendMock.mockRejectedValue(
      new Error("AWS SES no disponible")
    );

    const result = await sendEmail(emailData);

    expect(result).toBe(false);
  });

  it("controla el rechazo de un destinatario", async () => {
    sendMock.mockRejectedValue(
      Object.assign(
        new Error("Destinatario no verificado"),
        { name: "MessageRejected" }
      )
    );

    const result = await sendEmail(emailData);

    expect(result).toBe(false);
  });

  it("controla errores de permisos", async () => {
    sendMock.mockRejectedValue(
      Object.assign(
        new Error("Acceso denegado"),
        { name: "AccessDeniedException" }
      )
    );

    const result = await sendEmail(emailData);

    expect(result).toBe(false);
  });

  it("controla errores por límite de envíos", async () => {
    sendMock.mockRejectedValue(
      Object.assign(
        new Error("Límite de envío alcanzado"),
        { name: "ThrottlingException" }
      )
    );

    const result = await sendEmail(emailData);

    expect(result).toBe(false);
  });

  it("controla errores por tiempo de espera", async () => {
    sendMock.mockRejectedValue(
      Object.assign(
        new Error("Tiempo de espera agotado"),
        { name: "TimeoutError" }
      )
    );

    const result = await sendEmail(emailData);

    expect(result).toBe(false);
  });
});
