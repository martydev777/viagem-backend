// Calcula una conversión con precisión decimal.
// La tasa utiliza 10 decimales y el importe final utiliza 2.

export function calculateConversion(
  amount: string,
  rate: number
): string {
  const [amountInteger, amountDecimals = ""] = amount.split(".");

  const amountCents = BigInt(
    amountInteger + amountDecimals.padEnd(2, "0")
  );

  const rateText = rate.toFixed(10);

  const [rateInteger, rateDecimals] = rateText.split(".");

  const scaledRate = BigInt(rateInteger + rateDecimals);

  const scale = 10_000_000_000n;

  // Redondeo half-up para importes positivos.
  const convertedCents =
    (amountCents * scaledRate + scale / 2n) / scale;

  const integerPart = convertedCents / 100n;

  const decimalPart = (convertedCents % 100n)
    .toString()
    .padStart(2, "0");

  return `${integerPart}.${decimalPart}`;
}

