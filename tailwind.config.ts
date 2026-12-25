import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  // hover só em aparelho com mouse: no celular o "hover" ficava grudado depois do toque
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      colors: {
        // cores dos painéis por variável CSS: a casa pode ter as dela (ver [data-casa] em globals.css)
        carvao: "rgb(var(--c-carvao) / <alpha-value>)",
        papel: "rgb(var(--c-papel) / <alpha-value>)",
        pedra: "rgb(var(--c-pedra) / <alpha-value>)",
        grafite: "rgb(var(--c-grafite) / <alpha-value>)",
        areia: "rgb(var(--c-areia) / <alpha-value>)",
        menu: "rgb(var(--c-menu) / <alpha-value>)",
        "areia-escura": "rgb(var(--c-areia-escura) / <alpha-value>)",
        estado: {
          verde: "#23995A",
          laranja: "#E2A12B",
          vermelho: "#E04646",
          azul: "#4F73A0",
        },
        // cores do estabelecimento (white-label), definidas por variável CSS
        marca: {
          DEFAULT: "rgb(var(--cor-primaria) / <alpha-value>)",
          texto: "rgb(var(--cor-primaria-texto) / <alpha-value>)",
          sec: "rgb(var(--cor-secundaria) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["'Geist Variable'", "system-ui", "sans-serif"],
        display: ["'Outfit Variable'", "system-ui", "sans-serif"],
        serif: ["'Instrument Serif'", "Georgia", "serif"],
      },
      borderRadius: { xl2: "18px" },
      boxShadow: { suave: "0 1px 2px rgba(14,17,22,.04), 0 8px 24px rgba(14,17,22,.06)" },
      keyframes: {
        pulsar: { "0%,100%": { boxShadow: "0 0 0 0 rgba(254,105,59,.55)" }, "50%": { boxShadow: "0 0 0 10px rgba(254,105,59,0)" } },
      },
      animation: { pulsar: "pulsar 1.4s ease-in-out infinite" },
    },
  },
  plugins: [],
} satisfies Config;
