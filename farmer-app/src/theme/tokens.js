/**
 * Matsya Sathi — Farmer App design tokens (single source of truth).
 *
 * Plain CommonJS so it can be consumed by BOTH:
 *   - `tailwind.config.js` (via require) — powers NativeWind utility classes,
 *     so the same `className="bg-primary px-md"` mental model from the Stitch
 *     "Immersive Ocean" HTML mock-ups works in React Native components.
 *   - `src/theme/index.ts` — a typed JS theme object for `style={}` props and
 *     places where a raw value is needed (nav themes, gradients, status bar…).
 *
 * Palette is Material 3 (light) matching the Stitch mock-ups' `tailwind.config`
 * (primary #006876 teal, secondary #00629e). The screens themselves render on a
 * deep-ocean gradient with white text, so `ocean.*` holds the gradient stops and
 * the white-on-glass scale the mock-ups use everywhere.
 */

const colors = {
  // Primary
  primary: "#006876",
  onPrimary: "#ffffff",
  primaryContainer: "#00bcd4",
  onPrimaryContainer: "#004650",
  primaryFixedDim: "#44d8f1",
  inversePrimary: "#44d8f1",

  // Secondary
  secondary: "#00629e",
  onSecondary: "#ffffff",
  secondaryContainer: "#62b4fe",
  onSecondaryContainer: "#004470",

  // Tertiary (aquaculture green accent)
  tertiary: "#1b6d24",
  onTertiary: "#ffffff",
  tertiaryContainer: "#6dbd69",
  onTertiaryContainer: "#004b0f",
  tertiaryFixedDim: "#88d982",

  // Status
  error: "#ba1a1a",
  onError: "#ffffff",
  errorContainer: "#ffdad6",
  onErrorContainer: "#93000a",
  success: "#2e6b3f",
  successContainer: "#b2f1c1",
  whatsapp: "#25D366",

  // Neutrals / surfaces
  background: "#f4fbfd",
  onBackground: "#161d1e",
  surface: "#f4fbfd",
  onSurface: "#161d1e",
  surfaceVariant: "#dde4e6",
  onSurfaceVariant: "#3c494c",
  surfaceContainerLowest: "#ffffff",
  surfaceContainerLow: "#eef5f7",
  surfaceContainer: "#e8eff1",
  surfaceContainerHigh: "#e2e9eb",
  surfaceContainerHighest: "#dde4e6",
  inverseSurface: "#2a3233",
  inverseOnSurface: "#ebf2f4",

  outline: "#6c797c",
  outlineVariant: "#bbc9cc",
  scrim: "#000000",
};

/**
 * The "Immersive Ocean" backdrop. WebGL shaders from the mock-ups are dropped for
 * battery/perf — screens render `ocean.gradient` via expo-linear-gradient instead.
 */
const ocean = {
  // top -> bottom
  gradient: ["#2BBFD4", "#0E7C95", "#084B63"],
  deep: "#084B63",
  navBar: "rgba(8, 75, 99, 0.92)",
  // white-on-glass text scale used across every ocean screen
  text: "#ffffff",
  textDim: "rgba(255,255,255,0.8)",
  textFaint: "rgba(255,255,255,0.6)",
  // glassmorphism (no backdrop-filter in RN — a translucent fill reads the same)
  glassFill: "rgba(255,255,255,0.1)",
  glassFillStrong: "rgba(255,255,255,0.2)",
  glassBorder: "rgba(255,255,255,0.2)",
  fieldFill: "rgba(255,255,255,0.08)",
};

// Spacing scale — mirrors the mock-ups' tailwind config (note sm = 12, base = 8).
const spacing = {
  none: 0,
  xs: 4,
  base: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  "2xl": 48,
  "3xl": 64,
  touch: 48,
};

const radius = {
  none: 0,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
};

// Font family keys map to the exact face names loaded from @expo-google-fonts.
const fontFamily = {
  // Headlines / titles — Plus Jakarta Sans
  display: "PlusJakartaSans_700Bold",
  headline: "PlusJakartaSans_600SemiBold",
  title: "PlusJakartaSans_600SemiBold",
  // Body / labels — Manrope
  body: "Manrope_400Regular",
  "body-medium": "Manrope_500Medium",
  label: "Manrope_600SemiBold",
};

// MD3-ish type scale (fontSize + lineHeight pairs) from the mock-ups.
const typeScale = {
  displayLarge: { fontSize: 40, lineHeight: 48 },
  headlineLarge: { fontSize: 32, lineHeight: 40 },
  headlineMobile: { fontSize: 28, lineHeight: 36 },
  titleLarge: { fontSize: 22, lineHeight: 28 },
  titleMedium: { fontSize: 16, lineHeight: 24 },
  bodyLarge: { fontSize: 18, lineHeight: 28 },
  bodyMedium: { fontSize: 16, lineHeight: 24 },
  labelLarge: { fontSize: 14, lineHeight: 20 },
  labelMedium: { fontSize: 12, lineHeight: 16 },
};

module.exports = { colors, ocean, spacing, radius, fontFamily, typeScale };
