/**
 * Mushaf Madinah (604 halaman) untuk hafalan per halaman. Data teks & audio dari Quran.com.
 */
export const TOTAL_PAGES = 604

/** Halaman awal setiap juz (Mushaf Madinah standar), indeks 0 = juz 1. */
export const JUZ_START_PAGES = [
  1, 22, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 262, 282, 302, 322, 342, 362, 382, 402, 422, 442, 462, 482, 502,
  522, 542, 562, 582,
]

export function pagesOfJuz(juz: number): number[] {
  const start = JUZ_START_PAGES[juz - 1]
  const end = juz === 30 ? TOTAL_PAGES : JUZ_START_PAGES[juz] - 1
  return Array.from({ length: end - start + 1 }, (_, i) => start + i)
}

export function juzOfPage(page: number): number {
  let juz = 1
  for (let i = 0; i < JUZ_START_PAGES.length; i++) if (page >= JUZ_START_PAGES[i]) juz = i + 1
  return juz
}

export interface ChapterInfo {
  id: number
  name: string
  arabic: string
  pages: [number, number]
}

/** Daftar 114 surat beserta rentang halamannya (satu permintaan, disimpan lama). */
export async function fetchChapters(): Promise<ChapterInfo[]> {
  const res = await fetch("https://api.quran.com/api/v4/chapters?language=id")
  if (!res.ok) throw new Error(`Gagal memuat daftar surat (${res.status})`)
  const data = (await res.json()) as {
    chapters: Array<{ id: number; name_simple: string; name_arabic: string; pages: [number, number] }>
  }
  return data.chapters.map((c) => ({ id: c.id, name: c.name_simple, arabic: c.name_arabic, pages: c.pages }))
}

/** Surat yang (sebagian) ada di halaman ini. */
export const chaptersOnPage = (chapters: ChapterInfo[], page: number) =>
  chapters.filter((c) => page >= c.pages[0] && page <= c.pages[1])

export interface PageVerse {
  /** "78:1" */
  key: string
  surah: number
  ayah: number
  words: string[]
  /** nomor ayat dalam angka Arab */
  end: string
}

/** Ayat-ayat di satu halaman, dipecah per kata (rasm Utsmani). */
export async function fetchPage(page: number): Promise<PageVerse[]> {
  const res = await fetch(
    `https://api.quran.com/api/v4/verses/by_page/${page}?words=true&word_fields=text_uthmani&per_page=50`,
  )
  if (!res.ok) throw new Error(`Gagal memuat halaman (${res.status})`)
  const data = (await res.json()) as {
    verses: Array<{ verse_key: string; words: Array<{ char_type_name: string; text_uthmani: string }> }>
  }
  return data.verses.map((v) => {
    const [surah, ayah] = v.verse_key.split(":").map(Number)
    return {
      key: v.verse_key,
      surah,
      ayah,
      words: v.words.filter((w) => w.char_type_name === "word").map((w) => w.text_uthmani),
      end: v.words.find((w) => w.char_type_name === "end")?.text_uthmani ?? "",
    }
  })
}

/** URL audio per ayat di satu halaman, kunci = "surat:ayat". */
export async function fetchPageAudio(reciterId: number, page: number): Promise<Record<string, string>> {
  const res = await fetch(`https://api.quran.com/api/v4/recitations/${reciterId}/by_page/${page}?per_page=50`)
  if (!res.ok) throw new Error(`Gagal memuat audio (${res.status})`)
  const data = (await res.json()) as { audio_files: Array<{ verse_key: string; url: string }> }
  const full = (u: string) => (u.startsWith("//") ? `https:${u}` : u.startsWith("http") ? u : `https://verses.quran.com/${u}`)
  return Object.fromEntries(data.audio_files.map((f) => [f.verse_key, full(f.url)]))
}
