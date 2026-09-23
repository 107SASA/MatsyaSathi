// Typed re-export of the shared design tokens (see ./tokens.js for the why).
// Use this in `style={}` props, navigation themes, gradients, and anywhere a raw
// value is needed; use NativeWind `className` for everything else.
import tokens from "./tokens";

export const colors = tokens.colors;
export const ocean = tokens.ocean;
export const spacing = tokens.spacing;
export const radius = tokens.radius;
export const fontFamily = tokens.fontFamily;
export const typeScale = tokens.typeScale;

export const theme = { colors, ocean, spacing, radius, fontFamily, typeScale };
export type AppTheme = typeof theme;
export default theme;
