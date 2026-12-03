/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
        display: ['Cinzel', 'Georgia', 'Cambria', 'Times New Roman', 'serif'],
      },
      colors: {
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
    },
  },
  plugins: [],
};
