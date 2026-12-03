export const SEGMENT_PALETTE = [
  "#E11D48", // Carmesí mineral
  "#2563EB", // Cobalto estudio
  "#059669", // Esmeralda profundo
  "#D97706", // Ámbar cálido
  "#7C3AED", // Amatista
  "#0891B2", // Cian pizarra
  "#DB2777", // Rubí
  "#4F46E5", // Índigo
] as const;

export function pickSegmentColor(index: number): string {
  const normalized = ((index % SEGMENT_PALETTE.length) + SEGMENT_PALETTE.length) % SEGMENT_PALETTE.length;
  return SEGMENT_PALETTE[normalized] ?? SEGMENT_PALETTE[0];
}
