/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      keyframes: {
        toastIn: { '0%': { opacity: '0', transform: 'translateY(12px) scale(.98)' }, '100%': { opacity: '1', transform: 'none' } },
        sheetUp: { '0%': { transform: 'translateY(100%)' }, '100%': { transform: 'none' } },
        fadeIn: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        pageIn: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        dialogIn: { '0%': { opacity: '0', transform: 'scale(.96)' }, '100%': { opacity: '1', transform: 'none' } }
      },
      transitionTimingFunction: {
        // Strong ease-out for UI feedback; the built-in ease-out is too weak to feel immediate.
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
        // iOS-like sheet curve.
        drawer: 'cubic-bezier(0.32, 0.72, 0, 1)'
      },
      animation: {
        // Bottom sheets on phones slide up; on wider screens the same dialog is centred,
        // so it fades and scales in place instead of travelling up from off-screen.
        sheet: 'sheetUp .32s cubic-bezier(0.32, 0.72, 0, 1)',
        dialog: 'dialogIn .2s cubic-bezier(0.23, 1, 0.32, 1)',
        toast: 'toastIn .32s cubic-bezier(0.23, 1, 0.32, 1)',
        fade: 'fadeIn .2s cubic-bezier(0.23, 1, 0.32, 1)',
        page: 'pageIn .15s cubic-bezier(0.23, 1, 0.32, 1)'
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', 'Inter', '"PingFang HK"', '"Noto Sans HK"', '"Noto Sans TC"', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
};
