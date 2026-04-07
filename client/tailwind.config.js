/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        panel: "#252526",
        surface: "#1e1e1e",
        border: "#3c3c3c",
        accent: "#0e639c",
      },
    },
  },
  plugins: [],
};
