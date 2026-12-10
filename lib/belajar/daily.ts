import type { SurahHifz } from "./hifz"

/**
 * Rencana hafalan harian anak, mengikuti pola pesantren:
 * - sabaq   ("baru")      : surat yang sedang dihafal — dengar & tirukan sampai akhir surat
 * - sabqi   ("ulang-baru"): hafalan yang masih baru (tingkat 0–2) & sudah waktunya diulang
 * - manzil  ("ulang-lama"): hafalan lama (tingkat 3+) yang sudah waktunya diulang
 * Murāja'ah dianggap selesai bila sudah disetor hari ini; sabaq selesai bila sudah dilatih sampai akhir atau disetor.
 */
export type PlanKind = "baru" | "ulang-baru" | "ulang-lama"

export interface PlanItem {
  surah: number
  kind: PlanKind
  done: boolean
}

export const MAX_SABQI = 3
export const MAX_MANZIL = 2

const lastSetoran = (h: SurahHifz | undefined) => h?.history[h.history.length - 1]?.date

export function dailyPlan(
  order: number[],
  memorized: number[],
  hifz: Record<number, SurahHifz>,
  practiced: Record<number, string>,
  on: string,
): PlanItem[] {
  const sabaq = currentSabaq(order, memorized, hifz, practiced)

  // Surat yang perlu diulang hari ini (tetap tampil — dicentang — setelah disetor hari ini)
  const review = order
    .filter((n) => n !== sabaq && hifz[n])
    .map((n) => ({ n, h: hifz[n], done: lastSetoran(hifz[n]) === on }))
    .filter(({ h, done }) => done || h.due <= on)
    // yang sudah selesai dulu (kuota harian), lalu yang paling lama terlambat
    .sort((a, b) => Number(b.done) - Number(a.done) || a.h.due.localeCompare(b.h.due))

  const sabqi = review.filter(({ h }) => h.level <= 2).slice(0, MAX_SABQI)
  const manzil = review.filter(({ h }) => h.level > 2).slice(0, MAX_MANZIL)

  const plan: PlanItem[] = []
  if (sabaq !== undefined)
    plan.push({ surah: sabaq, kind: "baru", done: practiced[sabaq] === on || lastSetoran(hifz[sabaq]) === on })
  for (const { n, done } of sabqi) plan.push({ surah: n, kind: "ulang-baru", done })
  for (const { n, done } of manzil) plan.push({ surah: n, kind: "ulang-lama", done })
  return plan
}

/**
 * Surat yang sedang dihafal: surat belum-hafal yang terakhir dilatih/disetor (anak boleh mulai dari surat mana saja);
 * bila belum ada, surat pertama yang belum hafal sesuai urutan.
 */
export function currentSabaq(
  order: number[],
  memorized: number[],
  hifz: Record<number, SurahHifz>,
  practiced: Record<number, string>,
): number | undefined {
  let best: number | undefined
  let bestDate = ""
  for (const n of order) {
    if (memorized.includes(n)) continue
    const date = [practiced[n] ?? "", lastSetoran(hifz[n]) ?? ""].sort().pop()!
    if (date > bestDate) {
      best = n
      bestDate = date
    }
  }
  return best ?? order.find((n) => !memorized.includes(n))
}

export type MapStatus = "belum" | "sedang" | "ulang" | "hafal"

/** Status satu surat di peta hafalan Juz 30. */
export function mapStatus(n: number, memorized: number[], hifz: Record<number, SurahHifz>, on: string, sabaq?: number): MapStatus {
  const h = hifz[n]
  if (h && h.due <= on) return "ulang"
  if (memorized.includes(n)) return "hafal"
  if (n === sabaq || h) return "sedang"
  return "belum"
}
