import preset from '@comedor/design-tokens/tailwind.preset'
import type { Config } from 'tailwindcss'

export default {
  presets: [preset as Config],
  content: ['./index.html', './src/**/*.{ts,tsx}']
} satisfies Config
