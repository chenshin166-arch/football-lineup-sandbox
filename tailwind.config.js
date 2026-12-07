/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        stadium: {
          night: '#060c09',
          panel: '#0b1611',
          elevated: '#11221a',
          turf: '#0a3622',
          turfLight: '#0f472d',
          chalk: '#f2f7f4',
        },
        champ: {
          gold: '#f59e0b',
          crimson: '#e11d48',
          deep: '#2b0b15',
        },
        chall: {
          cyan: '#06b6d4',
          cobalt: '#2563eb',
          deep: '#071829',
        },
      },
      fontFamily: {
        display: ['"Chakra Petch"', '"Rajdhani"', '"PingFang SC"', '"Microsoft YaHei"', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', '"PingFang SC"', '"Hiragino Sans GB"', '"Microsoft YaHei"', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Mono"', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
