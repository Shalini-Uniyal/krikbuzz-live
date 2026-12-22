/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        pitch: {
          950: '#070d18',
          900: '#0b1220',
          850: '#111a2e',
          800: '#16223c',
        },
      },
      keyframes: {
        pop: { '0%': { transform: 'scale(0.9)', opacity: '0' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        pulseRing: { '0%': { boxShadow: '0 0 0 0 rgba(34,197,94,.5)' }, '100%': { boxShadow: '0 0 0 12px rgba(34,197,94,0)' } },
      },
      animation: { pop: 'pop .18s ease-out', pulseRing: 'pulseRing 1.6s ease-out infinite' },
    },
  },
  plugins: [],
};
