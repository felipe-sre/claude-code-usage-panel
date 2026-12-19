/** One fixed color per tool, validated on light and dark backgrounds. */
export const HUE = {
  claude: '#d97757',
  codex: '#338ced',
  ergo: '#e76624',
  agy: '#9b6bd6',
  deepseek: '#4d6bfe',
  others: '#00a888',
} as const
const MUTED = '#8a8a8a'

export type Slice = { name: string; value: number; color: string }

const W = 320
const H = 84
const PAD = 5

/** Value per day with a dashed reference. Holds no text, so the app colors all of it. */
export const lineSvg = (days: readonly number[], lastDay: number, reference: number): string => {
  const top = Math.max(reference, ...days) || 1
  const x = (day: number) => PAD + ((day - 1) / Math.max(1, lastDay - 1)) * (W - 2 * PAD)
  const y = (value: number) => H - PAD - (value / top) * (H - 2 * PAD)
  const at = (value: number, index: number) => `${x(index + 1).toFixed(1)},${y(value).toFixed(1)}`
  const today = days.length - 1
  const [cx, cy] = at(days[today] ?? 0, today).split(',')
  const base = `M${PAD} ${H - PAD}H${W - PAD}`

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    `<path d="${base}" stroke="${MUTED}" stroke-opacity="0.45" fill="none"/>`,
    `<path d="M${PAD} ${y(reference).toFixed(1)}H${W - PAD}" stroke="${MUTED}" stroke-dasharray="4 4" fill="none"/>`,
    `<polyline points="${days.map(at).join(' ')}" fill="none" stroke="${HUE.ergo}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
    `<circle cx="${cx}" cy="${cy}" r="4" fill="${HUE.ergo}"/>`,
    '</svg>',
  ].join('')
}

const SIZE = 88
const RADIUS = 34
const RING = 2 * Math.PI * RADIUS
const GAP = 2

/** Donut with a gap between slices; a tiny slice still shows. */
export const donutSvg = (slices: readonly Slice[]): string => {
  const shown = slices.filter(slice => slice.value > 0)
  const total = shown.reduce((sum, slice) => sum + slice.value, 0)
  const gap = shown.length > 1 ? GAP : 0
  let start = 0
  const arcs = shown.map(slice => {
    const span = (slice.value / total) * RING
    const length = Math.max(1.5, span - gap)
    const arc = `<circle cx="${SIZE / 2}" cy="${SIZE / 2}" r="${RADIUS}" fill="none" stroke="${slice.color}" stroke-width="14" stroke-dasharray="${length.toFixed(2)} ${(RING - length).toFixed(2)}" stroke-dashoffset="${(-start).toFixed(2)}" transform="rotate(-90 ${SIZE / 2} ${SIZE / 2})"/>`
    start += span

    return arc
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}">${arcs.join('')}</svg>`
}

/** The same line as text, for the terminal. */
export const sparkline = (days: readonly number[]): string => {
  const top = Math.max(...days) || 1

  return days
    .map(value => '▁▂▃▄▅▆▇█'[Math.min(7, Math.round((value / top) * 7))])
    .join('')
}
