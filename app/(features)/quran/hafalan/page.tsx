"use client"

import { useEffect, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import Header from "@/components/Header"
import PageBackground from "@/components/PageBackground"
import { Footer } from "@/components/footer"
import QuranTabs from "../components/QuranTabs"
import PageHafalan from "./components/PageHafalan"
import SambungTest from "./components/SambungTest"
import { chaptersOnPage, fetchChapters, juzOfPage, pagesOfJuz } from "@/lib/quran/mushaf"
import { dueLabel, statusOf, useHifz, MAX_LEVEL } from "@/lib/belajar/hifz"

/**
 * Tab "Hafalan" (dewasa): hafalan per halaman Mushaf Madinah dengan setoran & jadwal murāja'ah.
 * Untuk anak, hafalan per surat Juz 30 ada di tab Belajar / aplikasi Belajar Mengaji.
 */
export default function HafalanPage() {
  const juz = useHifz((s) => s.juz)
  const setJuz = useHifz((s) => s.setJuz)
  const pages = useHifz((s) => s.pages)
  const [open, setOpen] = useState<number | null>(null)
  const [test, setTest] = useState<{ pool: number[]; title: string } | null>(null)
  const chaptersQ = useQuery({ queryKey: ["chapters-id"], queryFn: fetchChapters, staleTime: 30 * 24 * 60 * 60 * 1000 })
  const chapters = chaptersQ.data ?? []

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" })
  }, [open, test])

  const due = useMemo(
    () => Object.keys(pages).map(Number).filter((p) => statusOf(pages[p]) === "ulang").sort((a, b) => a - b),
    [pages],
  )
  const memorizedCount = Object.keys(pages).length
  const juzPages = pagesOfJuz(juz)
  const juzDone = juzPages.filter((p) => pages[p]).length

  return (
    <div className="relative min-h-screen">
      <PageBackground />
      <Header />

      <div className="relative z-10 px-4 pb-6 pt-28 text-center">
        <h1 className="mb-1 text-3xl font-bold leading-tight text-white xl:text-4xl">Al-Qur&apos;an</h1>
        <p className="leading-snug text-white/85">Hafalan per halaman · setoran & murāja&apos;ah terjadwal</p>
        <QuranTabs />
      </div>

      <main className="relative z-10 mx-auto max-w-3xl px-4 pb-10">
        {test ? (
          <SambungTest pool={test.pool} title={test.title} chapters={chapters} onExit={() => setTest(null)} />
        ) : open !== null ? (
          <PageHafalan page={open} chapters={chapters} onExit={() => setOpen(null)} />
        ) : (
          <div className="space-y-5">
            {/* Murāja'ah hari ini */}
            <section className="rounded-3xl bg-white p-5 shadow-lg" aria-labelledby="muraja-ah">
              <h2 id="muraja-ah" className="text-xl font-bold text-gray-900">
                Murāja&apos;ah hari ini
              </h2>
              <p className="text-sm text-gray-500">
                {memorizedCount} halaman dalam jadwal hafalan · {due.length} perlu diulang hari ini
              </p>
              {due.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {due.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setOpen(p)}
                      className="rounded-full bg-amber-400 px-4 py-1.5 text-sm font-semibold text-amber-950 shadow hover:bg-amber-300"
                    >
                      Hal. {p} · Juz {juzOfPage(p)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-3 rounded-2xl bg-green-50 px-4 py-3 text-sm text-green-800">
                  {memorizedCount ? "Tidak ada yang perlu diulang hari ini. MasyaAllah! 🎉" : "Mulai dengan memilih halaman di bawah, lalu lakukan setoran."}
                </p>
              )}
            </section>

            {/* Tes sambung ayat */}
            <section className="rounded-3xl bg-white p-5 shadow-lg" aria-labelledby="tes-sambung">
              <h2 id="tes-sambung" className="text-xl font-bold text-gray-900">
                🎯 Tes Sambung Ayat
              </h2>
              <p className="text-sm leading-snug text-gray-500">
                Seperti diuji ustadz: satu ayat acak dibacakan, Anda lanjutkan ayat berikutnya dari hafalan. Yang salah langsung
                masuk murāja&apos;ah hari ini.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={memorizedCount === 0}
                  onClick={() => setTest({ pool: Object.keys(pages).map(Number), title: "Hafalan saya" })}
                  className="rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-green-700 disabled:opacity-40"
                >
                  Dari halaman yang disetor ({memorizedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTest({ pool: juzPages, title: `Juz ${juz}` })}
                  className="rounded-full border-2 border-green-600 px-4 py-2 text-sm font-semibold text-green-700 hover:bg-green-50"
                >
                  Dari Juz {juz}
                </button>
              </div>
            </section>

            {/* Pilih juz & halaman */}
            <section className="rounded-3xl bg-white p-5 shadow-lg" aria-labelledby="pilih-halaman">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="pilih-halaman" className="text-xl font-bold text-gray-900">
                  Juz {juz}
                </h2>
                <select
                  value={juz}
                  onChange={(e) => setJuz(Number(e.target.value))}
                  aria-label="Pilih juz"
                  className="rounded-full border border-gray-300 bg-white px-4 py-2 text-gray-800"
                >
                  {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => (
                    <option key={j} value={j}>
                      Juz {j}
                    </option>
                  ))}
                </select>
              </div>
              <p className="mt-1 text-sm text-gray-500">
                {juzDone} dari {juzPages.length} halaman sudah disetor
              </p>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                <div className="h-full rounded-full bg-green-500" style={{ width: `${(juzDone / juzPages.length) * 100}%` }} />
              </div>

              <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {juzPages.map((p) => {
                  const rec = pages[p]
                  const st = statusOf(rec)
                  const names = chaptersOnPage(chapters, p).map((c) => c.name)
                  return (
                    <li key={p}>
                      <button
                        type="button"
                        onClick={() => setOpen(p)}
                        aria-label={`Halaman ${p}`}
                        className={`flex w-full flex-col rounded-2xl border-2 px-3 py-2 text-left transition-colors ${
                          st === "ulang"
                            ? "border-amber-300 bg-amber-50"
                            : st === "kuat"
                              ? "border-green-300 bg-green-50"
                              : "border-gray-200 bg-white hover:border-green-300"
                        }`}
                      >
                        <span className="font-bold text-gray-900">Hal. {p}</span>
                        <span className="truncate text-xs text-gray-500">{names.join(", ") || "…"}</span>
                        <span
                          className={`mt-1 text-[11px] font-semibold ${
                            st === "ulang" ? "text-amber-700" : st === "kuat" ? "text-green-700" : "text-gray-400"
                          }`}
                        >
                          {st === "ulang" ? "Ulang hari ini" : st === "kuat" && rec ? `Ulang ${dueLabel(rec.due)}` : "Belum disetor"}
                        </span>
                        {rec && (
                          <span className="mt-1 flex gap-0.5" aria-label={`Kekuatan ${rec.level} dari ${MAX_LEVEL}`}>
                            {Array.from({ length: MAX_LEVEL }, (_, i) => (
                              <span key={i} className={`h-1.5 flex-1 rounded-full ${i < rec.level ? "bg-green-500" : "bg-gray-200"}`} />
                            ))}
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          </div>
        )}
      </main>

      <div className="relative z-10">
        <Footer />
      </div>
    </div>
  )
}
