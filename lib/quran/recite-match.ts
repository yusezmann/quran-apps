/**
 * Mencocokkan hasil pengenalan suara (ejaan Arab biasa, tanpa harakat) dengan kata-kata ayat (rasm Utsmani).
 * Hanya kata yang dinilai — bukan harakat/tajwid.
 */

// harakat, tanda waqaf & tanda kecil Utsmani, tatwil, alif kecil
const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g

export function normalizeArabic(s: string): string {
  return s
    .replace(MARKS, "")
    .replace(/[ٱأإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ء/g, "")
    .replace(/[^ء-ي\s]/g, "")
    .trim()
}

/** Kerangka kata tanpa huruf mad (ا و ي) — rasm Utsmani & ejaan biasa sering beda di sini. */
const skeleton = (w: string) => (w.length > 2 ? w[0] + w.slice(1).replace(/[اوي]/g, "") : w)

function levenshtein(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]
}

/** Skor kecocokan: 1 = persis, 0.9 = mirip (beda rasm/ejaan), 0 = beda. Persis diutamakan saat ada beberapa kemungkinan. */
const similar = (a: string, b: string) => {
  if (!a || !b) return 0
  if (a === b) return 1
  if (skeleton(a) === skeleton(b)) return 0.9
  const len = Math.max(a.length, b.length)
  if (len <= 3) return 0
  return 1 - levenshtein(a, b) / len >= 0.7 ? 0.9 : 0
}

/**
 * Indeks kata ayat yang terucap. Penyelarasan berurutan (seperti LCS) yang juga menerima
 * satu kata ayat = dua kata ucapan ("يايها" ↔ "يا ايها") dan sebaliknya.
 */
export function matchRecitation(ayahWords: string[], transcript: string): Set<number> {
  const t = ayahWords.map(normalizeArabic)
  const s = normalizeArabic(transcript).split(/\s+/).filter(Boolean)
  const n = t.length
  const m = s.length
  // dp[i][j] = skor kecocokan terbaik (≈ jumlah kata ayat cocok) memakai i kata ayat pertama & j kata ucapan pertama
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  const step = Array.from({ length: n + 1 }, () => new Array<string>(m + 1).fill(""))
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= m; j++) {
      if (i === 0 && j === 0) continue
      let best = -1
      let how = ""
      const take = (v: number, h: string) => {
        if (v > best) {
          best = v
          how = h
        }
      }
      let sc = 0
      if (i > 0 && j > 0 && (sc = similar(t[i - 1], s[j - 1]))) take(dp[i - 1][j - 1] + sc, "11")
      if (i > 0 && j > 1 && (sc = similar(t[i - 1], s[j - 2] + s[j - 1]))) take(dp[i - 1][j - 2] + sc, "12")
      if (i > 1 && j > 0 && (sc = similar(t[i - 2] + t[i - 1], s[j - 1]))) take(dp[i - 2][j - 1] + 2 * sc, "21")
      if (i > 0) take(dp[i - 1][j], "skipT")
      if (j > 0) take(dp[i][j - 1], "skipS")
      dp[i][j] = best
      step[i][j] = how
    }
  const matched = new Set<number>()
  let i = n
  let j = m
  while (i > 0 || j > 0) {
    const h = step[i][j]
    if (h === "11") {
      matched.add(i - 1)
      i--
      j--
    } else if (h === "12") {
      matched.add(i - 1)
      i--
      j -= 2
    } else if (h === "21") {
      matched.add(i - 1)
      matched.add(i - 2)
      i -= 2
      j--
    } else if (h === "skipT") i--
    else j--
  }
  return matched
}

/* ---------- Web Speech API ---------- */

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SRConstructor = new () => SpeechRecognitionLike

export function getSpeechRecognition(): SRConstructor | null {
  if (typeof window === "undefined") return null
  const w = window as unknown as { SpeechRecognition?: SRConstructor; webkitSpeechRecognition?: SRConstructor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export type { SpeechRecognitionLike }
