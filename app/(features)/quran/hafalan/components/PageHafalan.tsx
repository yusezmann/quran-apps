"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, Eye, EyeOff, Pause, Play } from "lucide-react"
import { fetchPage, fetchPageAudio, juzOfPage, type ChapterInfo } from "@/lib/quran/mushaf"
import { HAFALAN_QARI } from "@/lib/belajar/recitation"
import { useBelajarProgress } from "@/lib/belajar/progress"
import { dueLabel, statusOf, useHifz, type Grade, type SurahHifz } from "@/lib/belajar/hifz"

const DAY = 24 * 60 * 60 * 1000
const REPEATS = [1, 3, 5]

/** Tingkat pudar teks: makin tinggi makin banyak kata disembunyikan (kata pertama tetap jadi pancingan s/d "Kata awal"). */
const FADES = [
  { label: "Penuh", frac: 0 },
  { label: "Pudar 1", frac: 0.3 },
  { label: "Pudar 2", frac: 0.6 },
  { label: "Kata awal", frac: 1 },
  { label: "Kosong", frac: 1 },
]

/** Angka acak tetap (0..1) per kata, supaya kata yang hilang tidak berganti-ganti dan tingkat berikutnya menambah, bukan mengacak. */
function wordRank(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}

/** Indeks kata yang disembunyikan pada tingkat pudar tertentu. */
export function hiddenWords(verseKey: string, wordCount: number, fade: number): Set<number> {
  if (fade <= 0) return new Set()
  if (fade >= FADES.length - 1) return new Set(Array.from({ length: wordCount }, (_, i) => i))
  // kata pertama selalu tampil; sisanya disembunyikan menurut urutan acak tetap
  const rest = Array.from({ length: wordCount - 1 }, (_, i) => i + 1).sort(
    (a, b) => wordRank(`${verseKey}|${a}`) - wordRank(`${verseKey}|${b}`),
  )
  return new Set(rest.slice(0, Math.ceil(rest.length * FADES[fade].frac)))
}

const GRADES: Array<{ grade: Grade; label: string; desc: string; cls: string }> = [
  { grade: "lancar", label: "Lancar", desc: "Tanpa / hampir tanpa salah", cls: "bg-green-600 text-white" },
  { grade: "ragu", label: "Ragu", desc: "Beberapa kali tersendat", cls: "bg-amber-400 text-amber-950" },
  { grade: "lupa", label: "Lupa", desc: "Banyak lupa / terhenti", cls: "bg-rose-500 text-white" },
]

/**
 * Hafalan satu halaman mushaf:
 * - "Hafalkan": dengar per ayat / seluruh halaman (diulang 1×/3×/5× per ayat), sembunyikan teks untuk menguji diri.
 * - "Setoran": baca dari hafalan; penyimak (atau diri sendiri) mengetuk kata yang salah lalu menilai
 *   Lancar / Ragu / Lupa → jadwal murāja'ah halaman ini.
 */
export default function PageHafalan({
  page,
  chapters,
  onExit,
}: {
  page: number
  chapters: ChapterInfo[]
  onExit: () => void
}) {
  const [mode, setMode] = useState<"hafalkan" | "setoran">("hafalkan")
  const [fade, setFade] = useState(0)
  /** ayat yang dibuka penuh ("s:a") & kata yang diintip ("s:a|i") */
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set())
  const [peeked, setPeeked] = useState<Set<string>>(() => new Set())
  const changeFade = (f: number) => {
    setFade(f)
    setRevealed(new Set())
    setPeeked(new Set())
  }
  const [repeat, setRepeat] = useState(3)
  const [playing, setPlaying] = useState<string | null>(null)
  const [wrong, setWrong] = useState<Set<string>>(() => new Set())
  const [result, setResult] = useState<{ entry: SurahHifz; grade: Grade } | null>(null)
  const qariId = useBelajarProgress((s) => s.hafalanQari)
  const setQariId = useBelajarProgress((s) => s.setHafalanQari)
  const record = useHifz((s) => s.pages[page])
  const recordPageSetoran = useHifz((s) => s.recordPageSetoran)

  const versesQ = useQuery({ queryKey: ["mushaf-page", page], queryFn: () => fetchPage(page), staleTime: 30 * DAY })
  const audioQ = useQuery({
    queryKey: ["mushaf-page-audio", qariId, page],
    queryFn: () => fetchPageAudio(qariId, page),
    staleTime: 30 * DAY,
  })
  const verses = useMemo(() => versesQ.data ?? [], [versesQ.data])

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const session = useRef(0)

  const stop = () => {
    session.current++
    audioRef.current?.pause()
    setPlaying(null)
  }
  useEffect(() => () => stop(), [])
  useEffect(() => stop(), [qariId, mode])

  /** Putar satu ayat `times` kali; resolve false bila dihentikan. */
  const playKey = (key: string, times: number, id: number) =>
    new Promise<boolean>((resolve) => {
      const url = audioQ.data?.[key]
      if (!url) return resolve(true)
      let left = times
      const el = audioRef.current ?? new Audio()
      audioRef.current = el
      setPlaying(key)
      const once = () => {
        if (session.current !== id) return resolve(false)
        el.src = url
        el.onended = () => {
          left -= 1
          if (session.current !== id) return resolve(false)
          if (left > 0) once()
          else resolve(true)
        }
        el.play().catch(() => resolve(false))
      }
      once()
    })

  const playFrom = async (startIndex: number, onlyOne: boolean) => {
    stop()
    const id = session.current
    for (let i = startIndex; i < verses.length; i++) {
      const ok = await playKey(verses[i].key, repeat, id)
      if (!ok || onlyOne) break
    }
    if (session.current === id) setPlaying(null)
  }

  const toggleWrong = (key: string) =>
    setWrong((w) => {
      const next = new Set(w)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const suggested: Grade = wrong.size === 0 ? "lancar" : wrong.size <= 3 ? "ragu" : "lupa"

  const save = (grade: Grade) => {
    const wrongWords = Array.from(wrong).map((k) => {
      const [verseKey, word] = k.split("|")
      return { verseKey, word: Number(word), text: verses.find((v) => v.key === verseKey)?.words[Number(word)] ?? "" }
    })
    setResult({ entry: recordPageSetoran(page, grade, wrongWords), grade })
  }

  const surahName = (n: number) => chapters.find((c) => c.id === n)?.name ?? `Surat ${n}`

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            stop()
            onExit()
          }}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-gray-700 shadow hover:bg-gray-50"
        >
          <ArrowLeft className="h-4 w-4" /> Daftar halaman
        </button>
        <p className="text-sm font-semibold text-white">
          Halaman {page} · Juz {juzOfPage(page)}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-full bg-white p-1 shadow">
        {(
          [
            ["hafalkan", "🎧 Hafalkan"],
            ["setoran", "🎤 Setoran"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => {
              setMode(value)
              setResult(null)
            }}
            className={`rounded-full py-2 font-semibold ${mode === value ? "bg-green-600 text-white shadow" : "text-gray-600 hover:bg-gray-50"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {result ? (
        <div className="space-y-3 rounded-3xl bg-white p-6 text-center shadow-lg" role="status">
          <p className="text-2xl font-bold text-gray-900">
            {result.grade === "lancar" ? "MasyaAllah, lancar! 🎉" : result.grade === "ragu" ? "Bagus, terus diulang 💪" : "Ulangi besok, insyaAllah lancar 🤲"}
          </p>
          <span className={`inline-block rounded-full px-4 py-1.5 font-bold ${GRADES.find((g) => g.grade === result.grade)!.cls}`}>
            {GRADES.find((g) => g.grade === result.grade)!.label}
          </span>
          <p className="text-gray-700">
            Murāja&apos;ah halaman {page} berikutnya: <b>{dueLabel(result.entry.due)}</b>
          </p>
          <button type="button" onClick={onExit} className="rounded-full bg-green-600 px-6 py-3 font-semibold text-white hover:bg-green-700">
            Selesai
          </button>
        </div>
      ) : (
        <>
          {/* Kontrol */}
          <div className="space-y-3 rounded-3xl bg-white p-4 text-sm shadow">
            {mode === "hafalkan" ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => (playing ? stop() : playFrom(0, false))}
                  disabled={!audioQ.data}
                  className="inline-flex items-center gap-2 rounded-full bg-green-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />} {playing ? "Hentikan" : "Putar halaman"}
                </button>
                <span className="ml-1 text-gray-600">Ulangi tiap ayat</span>
                {REPEATS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={repeat === n}
                    onClick={() => setRepeat(n)}
                    className={`rounded-full px-3 py-1.5 font-semibold ${repeat === n ? "bg-green-600 text-white" : "bg-gray-100 text-gray-700"}`}
                  >
                    {n}×
                  </button>
                ))}
              </div>
            ) : null}
            {mode === "hafalkan" ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-gray-600">
                  <EyeOff className="h-4 w-4" /> Pudarkan teks bertahap
                </div>
                <div className="grid grid-cols-5 gap-1 rounded-full bg-gray-100 p-1" role="group" aria-label="Tingkat pudar teks">
                  {FADES.map((f, i) => (
                    <button
                      key={f.label}
                      type="button"
                      aria-pressed={fade === i}
                      onClick={() => changeFade(i)}
                      className={`rounded-full px-1 py-1.5 text-xs font-semibold leading-tight ${fade === i ? "bg-amber-400 text-amber-950 shadow" : "text-gray-600"}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs leading-snug text-gray-500">
                  {fade === 0
                    ? "Dengar & baca dulu, lalu naikkan tingkatnya: kata-kata hilang sedikit demi sedikit."
                    : "Baca dari hafalan. Ketuk kotak abu-abu untuk mengintip satu kata, atau ikon mata untuk membuka ayat."}
                </p>
              </div>
            ) : (
              <p className="leading-snug text-gray-700">
                Baca halaman ini <b>dari hafalan</b>. Penyimak (atau Anda sendiri sambil mencocokkan) mengetuk kata yang{" "}
                <b>salah atau terlewat</b>, lalu beri nilai di bawah.
                {record && (
                  <>
                    {" "}
                    Status: {statusOf(record) === "ulang" ? "waktunya diulang" : `kuat, ulang ${dueLabel(record.due)}`}.
                  </>
                )}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-gray-600">Qari</span>
              <select
                value={qariId}
                onChange={(e) => setQariId(Number(e.target.value))}
                className="rounded-full border border-gray-300 bg-white px-3 py-1.5 text-gray-800"
                aria-label="Pilih qari"
              >
                {HAFALAN_QARI.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Teks halaman */}
          <div className="rounded-3xl bg-white p-4 shadow-lg">
            {versesQ.isLoading && <p className="p-6 text-center text-gray-500">Memuat halaman...</p>}
            {versesQ.error && <p className="p-6 text-center text-red-600">Gagal memuat halaman. Periksa internet.</p>}
            <div className="divide-y divide-gray-100">
              {verses.map((v, i) => {
                const isPlaying = playing === v.key
                const hide = mode === "hafalkan" && !revealed.has(v.key) ? hiddenWords(v.key, v.words.length, fade) : new Set<number>()
                const anyHidden = Array.from(hide).some((wi) => !peeked.has(`${v.key}|${wi}`))
                return (
                  <div key={v.key} className={`py-2 ${isPlaying ? "rounded-xl bg-amber-50" : ""}`}>
                    {v.ayah === 1 && (
                      <p className="my-2 rounded-xl bg-green-50 py-2 text-center font-semibold text-green-800">
                        Surat {surahName(v.surah)}
                      </p>
                    )}
                    <div className="flex items-start gap-2">
                      {mode === "hafalkan" && (
                        <div className="mt-4 flex shrink-0 flex-col items-center gap-2">
                          <button
                            type="button"
                            aria-label={`Putar ayat ${v.key}`}
                            onClick={() => (isPlaying ? stop() : playFrom(i, true))}
                            className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-green-600 text-green-700"
                          >
                            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                          </button>
                          {anyHidden && (
                            <button
                              type="button"
                              aria-label={`Lihat ayat ${v.key}`}
                              onClick={() => setRevealed((r) => new Set(r).add(v.key))}
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      )}
                        <p dir="rtl" className="font-tertiary flex-1 pb-[0.3em] pt-[0.5em] text-right text-3xl leading-[2.2] text-gray-900">
                          {v.words.map((w, wi) => {
                            const key = `${v.key}|${wi}`
                            const isWrong = wrong.has(key)
                            if (hide.has(wi) && !peeked.has(key))
                              return (
                                <span key={key}>
                                  <button
                                    type="button"
                                    onClick={() => setPeeked((p) => new Set(p).add(key))}
                                    aria-label={`Intip ayat ${v.key} kata ${wi + 1}`}
                                    className="inline-block rounded-lg bg-gray-200 px-1 align-middle leading-[1.1] text-transparent hover:bg-gray-300"
                                  >
                                    {w}
                                  </button>{" "}
                                </span>
                              )
                            return mode === "setoran" ? (
                              <span key={key}>
                                <button
                                  type="button"
                                  onClick={() => toggleWrong(key)}
                                  aria-pressed={isWrong}
                                  aria-label={`Ayat ${v.key} kata ${wi + 1}${isWrong ? " (salah)" : ""}`}
                                  className={`rounded-lg px-1 ${isWrong ? "bg-rose-100 text-rose-700 line-through decoration-2" : "hover:bg-gray-100"}`}
                                >
                                  {w}
                                </button>{" "}
                              </span>
                            ) : (
                              <span key={key}>{w} </span>
                            )
                          })}
                          <span className="text-green-700">﴿{v.end}﴾</span>
                        </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {mode === "setoran" && verses.length > 0 && (
            <div className="space-y-2 rounded-3xl bg-white p-4 shadow-lg">
              <p className="text-center text-sm font-semibold text-gray-700">
                {wrong.size === 0 ? "Belum ada kata yang ditandai salah." : `${wrong.size} kata ditandai salah.`} Nilai setoran:
              </p>
              <div className="grid grid-cols-3 gap-2">
                {GRADES.map((g) => (
                  <button
                    key={g.grade}
                    type="button"
                    onClick={() => save(g.grade)}
                    className={`flex flex-col items-center rounded-2xl px-2 py-3 font-bold shadow ${g.cls} ${
                      suggested === g.grade ? "ring-4 ring-amber-300 ring-offset-2" : "opacity-80"
                    }`}
                  >
                    <span className="text-lg">{g.label}</span>
                    <span className="text-[11px] font-medium opacity-90">{g.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
