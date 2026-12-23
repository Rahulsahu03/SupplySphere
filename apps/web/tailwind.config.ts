import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          900: '#0B192C',
          800: '#0F233F',
          700: '#163156',
        },
      },
    },
  },
  plugins: [],
};

export default config;
