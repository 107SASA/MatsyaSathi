const { colors, ocean, spacing, radius, fontFamily } = require("./src/theme/tokens");

// camelCase token keys -> kebab-case utility names (bg-on-primary, text-surface-variant…)
const kebab = (obj) =>
  Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase(),
      v,
    ]),
  );

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.tsx", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        ...kebab(colors),
        // white-on-glass ocean scale
        "ocean-deep": ocean.deep,
        "ocean-nav": ocean.navBar,
        glass: ocean.glassFill,
        "glass-strong": ocean.glassFillStrong,
        "glass-border": ocean.glassBorder,
        "glass-field": ocean.fieldFill,
      },
      spacing,
      borderRadius: radius,
      fontFamily: {
        sans: [fontFamily.body],
        body: [fontFamily.body],
        "body-medium": [fontFamily["body-medium"]],
        label: [fontFamily.label],
        title: [fontFamily.title],
        headline: [fontFamily.headline],
        display: [fontFamily.display],
      },
    },
  },
  plugins: [],
};
