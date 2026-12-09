import colors from 'tailwindcss/colors';
import plugin from 'tailwindcss/plugin';

// Palettes that flip in dark mode. Every shade is a CSS variable: light values are
// Tailwind's defaults, dark values mirror the scale (50 <-> 950, 100 <-> 900, ...).
const FLIP = ['stone', 'slate', 'amber', 'emerald', 'rose', 'sky', 'blue', 'violet', 'yellow', 'teal', 'purple'];
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const toRgb = (hex) => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');
};
const flipColors = Object.fromEntries(
  FLIP.map((name) => [
    name,
    Object.fromEntries(STEPS.map((s) => [s, `rgb(var(--c-${name}-${s}) / <alpha-value>)`])),
  ]),
);
const themeVars = plugin(({ addBase }) => {
  const light = {};
  const dark = {};
  for (const name of FLIP) {
    STEPS.forEach((s, i) => {
      light[`--c-${name}-${s}`] = toRgb(colors[name][s]);
      dark[`--c-${name}-${s}`] = toRgb(colors[name][STEPS[STEPS.length - 1 - i]]);
    });
  }
  // Dark surfaces: low-chroma warm greys instead of the mirrored saturated browns,
  // so panels, borders and text separate cleanly.
  const darkSurface = {
    amber: { 50: '#1d1a15', 100: '#292520', 200: '#3b362d', 300: '#58503f' },
    stone: { 50: '#1b1814', 100: '#25211c', 200: '#34302a', 300: '#4a443b' },
    slate: { 50: '#1b1814', 100: '#25211c', 200: '#34302a', 300: '#4a443b' },
  };
  for (const [name, steps] of Object.entries(darkSurface)) {
    for (const [step, hex] of Object.entries(steps)) dark[`--c-${name}-${step}`] = toRgb(hex);
  }
  addBase({ ':root': light, '.dark': dark });
});

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Poppins',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
        display: ['Poppins', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        ...flipColors,
        brand: {
          50: '#fffdf5',
          100: '#fef6dc',
          200: '#fde8ae',
          300: '#fbd574',
          400: '#f5be3d',
          500: '#df9518',
          600: '#c07410',
          700: '#9a570d',
          800: '#78430d',
          900: '#4f2c09',
        },
        sidlak: {
          ivory: '#fffbf0',
          cream: '#fef5da',
          gold: '#e59e1c',
          amber: '#c47812',
          bronze: '#7a440b',
          espresso: '#3b2108',
        },
      },
      boxShadow: {
        card: '0 2px 8px -2px rgb(120 67 13 / 0.08), 0 1px 3px -1px rgb(120 67 13 / 0.05)',
        'card-hover':
          '0 10px 24px -6px rgb(180 106 11 / 0.16), 0 4px 10px -4px rgb(120 67 13 / 0.08)',
        glow: '0 0 24px -4px rgb(229 158 28 / 0.35)',
      },
      keyframes: {
        'backdrop-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'modal-in': {
          from: { opacity: '0', transform: 'translateY(8px) scale(0.97)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'dropdown-in': {
          from: { opacity: '0', transform: 'translateY(-4px) scale(0.98)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'step-in': {
          from: { opacity: '0', transform: 'translateX(10px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        'toast-in': {
          from: { opacity: '0', transform: 'translateX(16px) scale(0.98)' },
          to: { opacity: '1', transform: 'translateX(0) scale(1)' },
        },
      },
      animation: {
        'backdrop-in': 'backdrop-in 200ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'modal-in': 'modal-in 220ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'dropdown-in': 'dropdown-in 160ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'step-in': 'step-in 220ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'toast-in': 'toast-in 220ms cubic-bezier(0.16, 1, 0.3, 1) both',
      },
    },
  },
  plugins: [themeVars],
};
