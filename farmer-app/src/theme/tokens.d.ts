// Type surface for the plain-CJS ./tokens.js shared with tailwind.config.js.
declare const tokens: {
  colors: Record<string, string>;
  ocean: {
    gradient: [string, string, string];
    deep: string;
    navBar: string;
    text: string;
    textDim: string;
    textFaint: string;
    glassFill: string;
    glassFillStrong: string;
    glassBorder: string;
    fieldFill: string;
  };
  spacing: Record<string, number>;
  radius: Record<string, number>;
  fontFamily: Record<string, string>;
  typeScale: Record<string, { fontSize: number; lineHeight: number }>;
};
export default tokens;
