/** @type {import('tailwindcss').Config} */
// Matsya Sathi admin console — Material Design 3 token set taken from the
// design reference in docs/design-reference/admin/*.html. These are local to the
// admin dashboard; the farmer app keeps its own brand tokens.
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#005dac',
          container: '#1976d2',
          fixed: '#d4e3ff',
          'fixed-dim': '#a5c8ff',
          tint: '#005faf',
        },
        'on-primary': '#ffffff',
        'on-primary-container': '#fffdff',
        'on-primary-fixed': '#001c3a',
        'on-primary-fixed-variant': '#004786',

        secondary: {
          DEFAULT: '#5d5f5f',
          container: '#dfe0e0',
          fixed: '#e2e2e2',
          'fixed-dim': '#c6c6c7',
        },
        'on-secondary': '#ffffff',
        'on-secondary-container': '#616363',
        'on-secondary-fixed': '#1a1c1c',
        'on-secondary-fixed-variant': '#454747',

        tertiary: {
          DEFAULT: '#00695c',
          container: '#2d8274',
          fixed: '#a0f2e1',
          'fixed-dim': '#84d5c5',
        },
        'on-tertiary': '#ffffff',
        'on-tertiary-container': '#f8fffc',
        'on-tertiary-fixed': '#00201b',
        'on-tertiary-fixed-variant': '#005046',

        error: {
          DEFAULT: '#ba1a1a',
          container: '#ffdad6',
        },
        'on-error': '#ffffff',
        'on-error-container': '#93000a',

        background: '#f7f9fb',
        'on-background': '#191c1e',
        surface: {
          DEFAULT: '#f7f9fb',
          dim: '#d8dadc',
          bright: '#f7f9fb',
          variant: '#e0e3e5',
          'container-lowest': '#ffffff',
          'container-low': '#f2f4f6',
          container: '#eceef0',
          'container-high': '#e6e8ea',
          'container-highest': '#e0e3e5',
        },
        'on-surface': '#191c1e',
        'on-surface-variant': '#414752',
        'inverse-surface': '#2d3133',
        'inverse-on-surface': '#eff1f3',
        'inverse-primary': '#a5c8ff',
        outline: {
          DEFAULT: '#717783',
          variant: '#c1c6d4',
        },
      },
      spacing: {
        xs: '4px',
        sm: '8px',
        base: '8px',
        md: '16px',
        lg: '24px',
        xl: '32px',
        'sidebar-width': '280px',
        'container-max': '1440px',
      },
      borderRadius: {
        lg: '0.5rem',
        xl: '0.75rem',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        'label-md': ['12px', { lineHeight: '16px', letterSpacing: '0.5px', fontWeight: '500' }],
        'label-lg': ['14px', { lineHeight: '20px', letterSpacing: '0.1px', fontWeight: '500' }],
        'body-md': ['14px', { lineHeight: '20px', letterSpacing: '0.25px' }],
        'body-lg': ['16px', { lineHeight: '24px', letterSpacing: '0.5px' }],
        'title-md': ['16px', { lineHeight: '24px', letterSpacing: '0.15px', fontWeight: '600' }],
        'title-lg': ['22px', { lineHeight: '28px' }],
        'headline-md': ['28px', { lineHeight: '36px', fontWeight: '500' }],
        'headline-lg': ['32px', { lineHeight: '40px', fontWeight: '600' }],
        'display-lg': ['57px', { lineHeight: '64px', letterSpacing: '-0.25px' }],
      },
    },
  },
  plugins: [],
};
