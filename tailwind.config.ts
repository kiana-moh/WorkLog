import type { Config } from "tailwindcss";

/*
 * Semantic token mapping. Utilities are split across backgroundColor /
 * textColor / borderColor so each stays unambiguous (bg-surface, text-secondary,
 * border-subtle) and never pollutes the others. Values point at the CSS custom
 * properties defined in globals.css — components use these utilities, never hex.
 */
const config: Config = {
  content: [
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      backgroundColor: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        "surface-raised": "var(--bg-surface-raised)",
        "surface-active": "var(--bg-surface-active)",
        accent: "var(--accent)",
        "accent-hover": "var(--accent-hover)",
        "accent-pressed": "var(--accent-pressed)",
        brand: "var(--brand)",
        "brand-hover": "var(--brand-hover)",
        "brand-pressed": "var(--brand-pressed)",
        "status-critical": "var(--status-critical)",
        "status-warning": "var(--status-warning)",
        "status-success": "var(--status-success)",
        "status-info": "var(--status-info)",
      },
      textColor: {
        primary: "var(--text-primary)",
        secondary: "var(--text-secondary)",
        tertiary: "var(--text-tertiary)",
        disabled: "var(--text-disabled)",
        accent: "var(--accent)",
        brand: "var(--brand)",
        "on-accent": "#ffffff",
        /* Dark text for use on light-valued status fills (warning/success). */
        inverse: "var(--bg-canvas)",
        "status-critical": "var(--status-critical)",
        "status-warning": "var(--status-warning)",
        "status-success": "var(--status-success)",
        "status-info": "var(--status-info)",
      },
      borderColor: {
        DEFAULT: "var(--border-default)",
        subtle: "var(--border-subtle)",
        default: "var(--border-default)",
        accent: "var(--accent)",
        brand: "var(--brand)",
        "status-critical": "var(--status-critical)",
        "status-warning": "var(--status-warning)",
        "status-success": "var(--status-success)",
      },
      ringColor: {
        DEFAULT: "var(--accent)",
        accent: "var(--accent)",
      },
      fontFamily: {
        sans: [
          '"Segoe UI"',
          '"Segoe UI Web (West European)"',
          "-apple-system",
          "BlinkMacSystemFont",
          "system-ui",
          "sans-serif",
        ],
      },
      fontSize: {
        caption: ["12px", { lineHeight: "1.4" }],
        body: ["14px", { lineHeight: "1.4" }],
        subheading: ["16px", { lineHeight: "1.2" }],
        heading: ["20px", { lineHeight: "1.2" }],
        title: ["28px", { lineHeight: "1.2" }],
      },
      // Compact operations-tool spacing scale.
      spacing: {
        1: "4px",
        2: "8px",
        3: "12px",
        4: "16px",
        6: "24px",
      },
      height: {
        topbar: "48px",
        control: "32px",
        "control-sm": "24px",
        row: "36px",
      },
      minHeight: {
        control: "32px",
      },
      width: {
        sidebar: "240px",
        "sidebar-collapsed": "48px",
      },
      // Squared geometry: 2px maximum everywhere; 4px only for outermost cards.
      // Every radius scale is capped at 2px so no accidental pills/circles form.
      borderRadius: {
        none: "0px",
        px: "2px",
        sm: "2px",
        DEFAULT: "2px",
        md: "2px",
        lg: "2px",
        xl: "2px",
        "2xl": "2px",
        "3xl": "2px",
        full: "2px",
        card: "4px",
      },
      // Shadows only for genuinely floating elements (dropdowns, dialogs, toasts).
      boxShadow: {
        flyout: "0 4px 12px rgba(0, 0, 0, 0.4)",
      },
      // Skeleton pulses between two background VALUES (not opacity) so it stays
      // flat and non-translucent, per the design constraints.
      keyframes: {
        skeleton: {
          "0%, 100%": { backgroundColor: "var(--bg-surface-raised)" },
          "50%": { backgroundColor: "var(--bg-surface-active)" },
        },
      },
      animation: {
        skeleton: "skeleton 1.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
export default config;
