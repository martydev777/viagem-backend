import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

import { sendEmail } from "./email.service";

const fetchMock = vi.fn<typeof fetch>();

const functionUrl =
  "https://viagem-frontend.vercel.app/api/send-email";

const functionSecret = "test-secret-viagem";

const emailData = {
  to: "usuario@example.com",
  subject: "VIAGEM - Prueba",
  text: "OperaciÃ³n realizada correctamente.",
};

describe("Servicio de correos mediante Vercel Function", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    vi.stubGlobal("fetch", fetchMock);

    vi.stubEnv("EMAIL_FUNCTION_URL", functionUrl);
    vi.stubEnv("EMAIL_FUNCTION_SECRET", functionSecret);

    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("devuelve true cuando la funciÃ³n responde HTTP 200", async () => {
    fetchMock.mockResolvedValue(
      new Response(null, { status: 200 })
    );

    const result = await sendEmail(emailData);

    expect(result).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("utiliza la URL configurada y el mÃ©todo POST", async () => {
    fetchMock.mockResolvedValue(
      new Response(null, { status: 200 })
    );

    await sendEmail(emailData);

    expect(fetchMock).toHaveBeenCalledWith(
      functionUrl,
      expect.objectContaining({
        method: "POST",
      })
    );
  });

  it("envÃ­a los headers de autenticaciÃ³n y contenido correctos", async () => {
    fetchMock.mockResolvedValue(
      new Response(null, { status: 200 })
    );

    await sendEmail(emailData);

    expect(fetchMock).toHaveBeenCalledWith(
      functionUrl,
      expect.objectContaining({
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${functionSecret}`,
        },
      })
    );
  });

  it("envÃ­a el destinatario, asunto y texto en formato JSON", async () => {
    fetchMock.mockResolvedValue(
      new Response(null, { status: 200 })
    );

    await sendEmail(emailData);

    expect(fetchMock).toHaveBeenCalledWith(
      functionUrl,
      expect.objectContaining({
        body: JSON.stringify(emailData),
      })
    );
  });

  it("devuelve false si falta la URL de la funciÃ³n", async () => {
    vi.stubEnv("EMAIL_FUNCTION_URL", "");

    const result = await sendEmail(emailData);

    expect(result).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("devuelve false si falta la clave compartida", async () => {
    vi.stubEnv("EMAIL_FUNCTION_SECRET", "");

    const result = await sendEmail(emailData);

    expect(result).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [400, "datos invÃ¡lidos"],
    [401, "autenticaciÃ³n incorrecta"],
    [429, "lÃ­mite de solicitudes"],
    [500, "error interno de Vercel"],
    [502, "error o rechazo de AWS SES"],
    [201, "respuesta distinta de HTTP 200"],
  ])(
    "devuelve false ante HTTP %i: %s",
    async (status) => {
      fetchMock.mockResolvedValue(
        new Response(null, { status })
      );

      const result = await sendEmail(emailData);

      expect(result).toBe(false);
      expect(console.error).toHaveBeenCalled();
    }
  );

  it("controla errores de conexiÃ³n con la funciÃ³n", async () => {
    fetchMock.mockRejectedValue(
      new TypeError("fetch failed")
    );

    const result = await sendEmail(emailData);

    expect(result).toBe(false);
  });

  it("controla errores por tiempo de espera", async () => {
    fetchMock.mockRejectedValue(
      Object.assign(
        new Error("Tiempo de espera agotado"),
        { name: "TimeoutError" }
      )
    );

    const result = await sendEmail(emailData);

    expect(result).toBe(false);
  });

  it("configura un lÃ­mite de espera y rechaza redirecciones", async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");

    fetchMock.mockResolvedValue(
      new Response(null, { status: 200 })
    );

    await sendEmail(emailData);

    expect(timeoutSpy).toHaveBeenCalledWith(10000);

    expect(fetchMock).toHaveBeenCalledWith(
      functionUrl,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        redirect: "error",
      })
    );
  });
});
