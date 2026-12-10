import { create } from "zustand"
import { persist } from "zustand/middleware"
import { today } from "./progress"

/**
 * Jadwal murāja'ah hafalan per surat (sabaq → sabqi → manzil) dengan pengulangan berjeda.
 * Setiap setoran dinilai orang tua: Lancar / Ragu / Lupa. Penilaian menentukan kapan surat diulang lagi.
 */
export type Grade = "lancar" | "ragu" | "lupa"

/** Jeda (hari) per tingkat kekuatan 0..5. Lancar = naik satu tingkat; Ragu = tetap; Lupa = kembali ke 0. */
export const INTERVALS = [1, 1, 3, 7, 14, 30]
export const MAX_LEVEL = INTERVALS.length - 1

export interface SetoranLog {
  date: string
  grade: Grade
  /** jumlah kata yang ditandai salah / terlewat */
  mistakes: number
}

export interface SurahHifz {
  level: number
  /** tanggal harus diulang lagi (YYYY-MM-DD) */
  due: string
  history: SetoranLog[]
}

export interface WordMistake {
  surah: number
  ayah: number
  /** indeks kata dalam ayat (0..) */
  word: number
  text: string
  count: number
}

interface HifzState {
  surahs: Record<number, SurahHifz>
  /** hafalan dewasa per halaman mushaf (1–604) */
  pages: Record<number, SurahHifz>
  /** juz yang terakhir dipilih di tab Hafalan */
  juz: number
  setJuz: (juz: number) => void
  recordPageSetoran: (page: number, grade: Grade, wrongWords: Array<{ verseKey: string; word: number; text: string }>) => SurahHifz
  /** Tes sambung ayat salah → halaman (yang sudah disetor) langsung masuk murāja'ah hari ini. Tingkat tidak berubah. */
  flagPageForReview: (page: number) => void
  /** catat kata yang salah (mis. dari tes sambung ayat) ke daftar kata yang sering salah */
  addMistakes: (wrongWords: Array<{ verseKey: string; word: number; text: string }>) => void
  /** kunci "surat:ayat:kata" */
  mistakes: Record<string, WordMistake>
  recordSetoran: (
    surah: number,
    grade: Grade,
    wrongWords: Array<{ ayah: number; word: number; text: string }>,
  ) => SurahHifz
  /** surat → tanggal terakhir dilatih sampai akhir surat (sabaq harian) */
  practiced: Record<number, string>
  markPracticed: (surah: number) => void
  /** tanggal terakhir hadiah "Hafalan Hari Ini selesai" diberikan */
  dailyReward: string
  /** true bila hadiah hari ini baru saja diklaim (sekali sehari) */
  claimDailyReward: () => boolean
  resetHifz: () => void
}

export function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number)
  const dt = new Date(y, m - 1, d + days)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`
}

/** Tingkat & jadwal baru setelah setoran. */
export function nextSchedule(prev: SurahHifz | undefined, grade: Grade, on: string) {
  const level = grade === "lancar" ? Math.min(MAX_LEVEL, (prev ? prev.level : 0) + 1) : grade === "ragu" ? Math.max(1, prev?.level ?? 1) : 0
  // Ragu & Lupa: diulang besok; Lancar: sesuai tingkat
  const days = grade === "lancar" ? INTERVALS[level] : 1
  return { level, due: addDays(on, days) }
}

export const useHifz = create<HifzState>()(
  persist(
    (set, get) => ({
      surahs: {},
      pages: {},
      juz: 30,
      setJuz: (juz) => set({ juz }),
      recordPageSetoran: (page, grade, wrongWords) => {
        const on = today()
        const prev = get().pages[page]
        const { level, due } = nextSchedule(prev, grade, on)
        const entry: SurahHifz = {
          level,
          due,
          history: [...(prev?.history ?? []), { date: on, grade, mistakes: wrongWords.length }].slice(-30),
        }
        const mistakes = { ...get().mistakes }
        for (const w of wrongWords) {
          const [surah, ayah] = w.verseKey.split(":").map(Number)
          const key = `${surah}:${ayah}:${w.word}`
          mistakes[key] = { surah, ayah, word: w.word, text: w.text, count: (mistakes[key]?.count ?? 0) + 1 }
        }
        set({ pages: { ...get().pages, [page]: entry }, mistakes })
        return entry
      },
      addMistakes: (wrongWords) => {
        const mistakes = { ...get().mistakes }
        for (const w of wrongWords) {
          const [surah, ayah] = w.verseKey.split(":").map(Number)
          const key = `${surah}:${ayah}:${w.word}`
          mistakes[key] = { surah, ayah, word: w.word, text: w.text, count: (mistakes[key]?.count ?? 0) + 1 }
        }
        set({ mistakes })
      },
      flagPageForReview: (page) => {
        const prev = get().pages[page]
        const on = today()
        if (!prev || prev.due <= on) return
        set({ pages: { ...get().pages, [page]: { ...prev, due: on } } })
      },
      mistakes: {},
      recordSetoran: (surah, grade, wrongWords) => {
        const on = today()
        const prev = get().surahs[surah]
        const { level, due } = nextSchedule(prev, grade, on)
        const entry: SurahHifz = {
          level,
          due,
          history: [...(prev?.history ?? []), { date: on, grade, mistakes: wrongWords.length }].slice(-30),
        }
        const mistakes = { ...get().mistakes }
        for (const w of wrongWords) {
          const key = `${surah}:${w.ayah}:${w.word}`
          mistakes[key] = { surah, ayah: w.ayah, word: w.word, text: w.text, count: (mistakes[key]?.count ?? 0) + 1 }
        }
        set({ surahs: { ...get().surahs, [surah]: entry }, mistakes })
        return entry
      },
      practiced: {},
      markPracticed: (surah) => set({ practiced: { ...get().practiced, [surah]: today() } }),
      dailyReward: "",
      claimDailyReward: () => {
        const on = today()
        if (get().dailyReward === on) return false
        set({ dailyReward: on })
        return true
      },
      resetHifz: () => set({ surahs: {}, pages: {}, mistakes: {}, practiced: {} }),
    }),
    { name: "quran-apps:hafalan", version: 1 },
  ),
)

export type HifzStatus = "baru" | "ulang" | "kuat"

/** Status surat: belum pernah disetor / harus diulang (jatuh tempo) / kuat (belum waktunya). */
export function statusOf(h: SurahHifz | undefined, on = today()): HifzStatus {
  if (!h) return "baru"
  return h.due <= on ? "ulang" : "kuat"
}

/** Format tanggal singkat Indonesia, mis. "12 Des". */
export const shortDate = (date: string) => {
  const [y, m, d] = date.split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", { day: "numeric", month: "short" })
}

/** Kapan diulang, dalam kata-kata ("besok", "3 hari lagi"). */
export function dueLabel(due: string, on = today()) {
  const [y1, m1, d1] = on.split("-").map(Number)
  const [y2, m2, d2] = due.split("-").map(Number)
  const diff = Math.round((new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime()) / 86400000)
  if (diff <= 0) return "hari ini"
  if (diff === 1) return "besok"
  return `${diff} hari lagi`
}
