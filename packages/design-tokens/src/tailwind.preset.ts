/**
 * Preset de Tailwind con TODOS los tokens de design/DESIGN.md.
 * Es la única fuente de colores/tamaños para admin/ y kiosk/:
 * los componentes solo usan estos nombres, nunca hex sueltos.
 */
import type { Config } from 'tailwindcss'

export const colors = {
  primary: '#0e254e',
  'primary-deep': '#0a1b3a',
  'primary-raise': '#16336a',
  action: '#1d559a',
  'action-press': '#174780',
  'action-hover': '#2563b0',
  'action-tint': '#e8eef7',
  'on-primary': '#ffffff',
  'on-primary-mute': '#a9b6cc',
  ink: '#111827',
  'ink-mute': '#5b6474',
  'ink-faint': '#8b93a1',
  canvas: '#ffffff',
  'canvas-steel': '#dfe1e7',
  'canvas-soft': '#f3f4f7',
  hairline: '#d4d7de',
  'hairline-strong': '#b9bec8',
  'semantic-success': '#15803d',
  'semantic-success-tint': '#e7f5ec',
  'semantic-error': '#b42318',
  'semantic-error-tint': '#fdecea',
  'semantic-warning': '#b45309',
  'semantic-warning-tint': '#fdf3e4',
  'shift-desayuno': '#b45309',
  'shift-comida': '#1d559a',
  'shift-cena': '#4338ca',
  visitor: '#0e7490',
  'visitor-tint': '#e3f3f6',
  // El ticket térmico es blanco y negro puro (sin grises).
  'ticket-black': '#000000',
  'ticket-white': '#ffffff'
} as const

type FontSizeToken = [string, { lineHeight: string; letterSpacing: string; fontWeight: string }]
const t = (size: string, weight: number, lineHeight: number, letterSpacing: string): FontSizeToken => [
  size,
  { lineHeight: String(lineHeight), letterSpacing, fontWeight: String(weight) }
]

export const fontSize = {
  'kiosk-giant': t('120px', 800, 1.0, '-2.4px'),
  'kiosk-display': t('64px', 800, 1.05, '-1.28px'),
  'kiosk-title': t('40px', 700, 1.15, '-0.6px'),
  'kiosk-body': t('26px', 500, 1.35, '0px'),
  'keypad-digit': t('44px', 700, 1.0, '0px'),
  // Variantes compactas (DESIGN.md › Responsive: 1366×768)
  'kiosk-giant-compact': t('96px', 800, 1.0, '-1.92px'),
  'kiosk-display-compact': t('52px', 800, 1.05, '-1.04px'),
  'display-md': t('32px', 700, 1.2, '-0.4px'),
  'heading-lg': t('22px', 700, 1.3, '-0.2px'),
  'heading-md': t('18px', 600, 1.4, '-0.1px'),
  'heading-sm': t('15px', 600, 1.4, '0px'),
  'body-md': t('14px', 400, 1.5, '0px'),
  'body-strong': t('14px', 600, 1.5, '0px'),
  'table-cell': t('13px', 400, 1.4, '0px'),
  'mono-data': t('13px', 500, 1.4, '0px'),
  'button-md': t('14px', 600, 1.0, '0.1px'),
  caption: t('12px', 400, 1.4, '0.1px'),
  'micro-cap': t('11px', 700, 1.0, '0.88px')
} as const

export const borderRadius = {
  none: '0px',
  xs: '2px',
  sm: '4px',
  md: '6px',
  lg: '8px',
  xl: '12px',
  kiosk: '20px',
  pill: '999px'
} as const

export const spacing = {
  xs: '4px',
  sm: '8px',
  md: '12px',
  lg: '16px',
  xl: '20px',
  xxl: '24px',
  huge: '32px',
  kiosk: '48px'
} as const

export const boxShadow = {
  'level-0': 'none',
  'level-1': '0 1px 2px rgba(14,37,78,0.06)',
  'level-2': '0 8px 24px rgba(14,37,78,0.12)',
  'level-3': '0 24px 64px rgba(14,37,78,0.28)',
  focus: '0 0 0 3px rgba(29,85,154,0.35)'
} as const

/** Medidas fijas de layout descritas en DESIGN.md › Layout / Components. */
export const layout = {
  'kiosk-bar': '96px',
  'kiosk-input': '160px',
  // button-kiosk-confirm: padding 28px 48px
  'confirm-y': '28px',
  key: '96px',
  'key-compact': '80px',
  'status-icon': '160px',
  progress: '6px',
  sidebar: '248px',
  'sidebar-collapsed': '72px',
  topbar: '64px',
  'button-md': '36px',
  'table-row': '40px',
  'printer-dot': '10px',
  'stat-stripe': '4px',
  'modal-sm': '480px',
  'modal-lg': '640px',
  'ticket-logo': '48mm',
  'ticket-paper': '80mm'
} as const

const preset: Partial<Config> = {
  theme: {
    extend: {
      colors,
      fontSize,
      borderRadius,
      spacing: { ...spacing, ...layout },
      boxShadow,
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace']
      },
      transitionDuration: {
        key: '120ms'
      },
      // Barra de progreso del panel de estado: se vacía en el tiempo restante (duración inline).
      keyframes: {
        drain: { from: { transform: 'scaleX(1)' }, to: { transform: 'scaleX(0)' } }
      },
      animation: {
        drain: 'drain linear forwards'
      },
      screens: {
        // Kiosko a 1366×768 y menor → tamaños compactos.
        'kiosk-full': { raw: '(min-width: 1600px) and (min-height: 900px)' },
        portrait: { raw: '(orientation: portrait)' },
        // Administración < 1280px → barra lateral colapsada.
        'admin-wide': '1280px'
      }
    }
  }
}

export default preset
