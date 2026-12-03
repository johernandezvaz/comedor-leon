import { formatInt } from '@comedor/shared'

export function StatCard({ label, value, stripe, caption }: { label: string; value: number; stripe: string; caption?: string }) {
  return (
    <div className={`rounded-lg border border-l-4 border-hairline bg-canvas p-xl shadow-level-1 ${stripe}`}>
      <p className="text-micro-cap uppercase text-ink-mute">{label}</p>
      <p className="mt-sm font-mono text-display-md text-primary">{formatInt(value)}</p>
      {caption && <p className="mt-xs text-caption text-ink-mute">{caption}</p>}
    </div>
  )
}

export function visitorsCaption(n: number): string {
  return `de ellos, ${formatInt(n)} ${n === 1 ? 'visitante' : 'visitantes'}`
}

export function TotalsCards({ totals }: { totals: { total: number; desayuno: number; comida: number; cena: number; visitors: number } }) {
  return (
    <div className="grid grid-cols-2 gap-lg xl:grid-cols-4">
      <StatCard label="Total" value={totals.total} stripe="border-l-primary" caption={visitorsCaption(totals.visitors)} />
      <StatCard label="Desayunos" value={totals.desayuno} stripe="border-l-shift-desayuno" />
      <StatCard label="Comidas" value={totals.comida} stripe="border-l-shift-comida" />
      <StatCard label="Cenas" value={totals.cena} stripe="border-l-shift-cena" />
    </div>
  )
}
