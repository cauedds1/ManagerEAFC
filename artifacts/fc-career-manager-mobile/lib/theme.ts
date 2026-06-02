export const Colors = {
  bg: "#09090f",
  card: "rgba(10,10,20,0.92)",
  green: "#00e676",
  greenDim: "rgba(0,230,118,0.12)",
  greenBorder: "rgba(0,230,118,0.25)",
  greenGlow: "rgba(0,230,118,0.18)",
  border: "rgba(255,255,255,0.07)",
  borderMid: "rgba(255,255,255,0.1)",
  borderFocus: "rgba(245,158,11,0.55)",
  text: "#f0f0ff",
  textMuted: "rgba(255,255,255,0.45)",
  textDim: "rgba(255,255,255,0.25)",
  error: "#fca5a5",
  errorBg: "rgba(239,68,68,0.08)",
  errorBorder: "rgba(239,68,68,0.2)",
  surface: "rgba(255,255,255,0.04)",
  surfaceMid: "rgba(255,255,255,0.07)",
} as const;

export const Radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 24,
  full: 999,
} as const;

export const Font = {
  body: "DMSans_400Regular",
  bodyMedium: "DMSans_500Medium",
  bodySemiBold: "DMSans_600SemiBold",
  bodyBold: "DMSans_700Bold",
  display: "BebasNeue_400Regular",
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;
