export function formatDocumentNumber(
  prefix: string | null | undefined,
  sequence: number,
  suffix: string | null | undefined
) {
  const formattedPrefix = prefix ? (prefix.endsWith("-") ? prefix : `${prefix}-`) : "";
  const formattedSuffix = suffix ? (suffix.startsWith("-") ? suffix : `-${suffix}`) : "";
  return `${formattedPrefix}${sequence}${formattedSuffix}`;
}
