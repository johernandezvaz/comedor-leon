import preset from '@comedor/design-tokens/tailwind.preset'
import type { Config } from 'tailwindcss'

export default {
  presets: [preset as Config],
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}']
} satisfies Config
