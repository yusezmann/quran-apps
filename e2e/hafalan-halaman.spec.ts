import { test, expect, devices } from "@playwright/test"

test.use({ ...devices["Pixel 7"], channel: "chrome" })

test("Hafalan per halaman: pilih halaman, hafalkan (sembunyikan teks, dengar), setoran, lalu jadwal murāja'ah", async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto("/quran")
  await page.getByRole("navigation", { name: "Al-Qur'an" }).getByRole("link", { name: "Hafalan" }).click()
  await expect(page).toHaveURL(/\/quran\/hafalan/)
  await expect(page.getByRole("heading", { name: "Juz 30" })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("button", { name: /^Halaman \d+$/ })).toHaveCount(23) // hal. 582–604
  await expect(page.getByRole("button", { name: "Halaman 604" })).toContainText("An-Nas")
  await page.screenshot({ path: "test-results/hafalan-juz.png" })

  await page.getByRole("button", { name: "Halaman 604" }).click()
  await expect(page.getByText("Surat An-Nas")).toBeVisible({ timeout: 30_000 })
  // Hafalkan: teks memudar bertahap — kata pertama tetap tampil, makin tinggi makin banyak kata tersembunyi
  const hiddenCount = () => page.getByRole("button", { name: /^Intip ayat / }).count()
  await expect(page.getByRole("button", { name: /^Intip ayat / })).toHaveCount(0)
  await page.getByRole("button", { name: "Pudar 1" }).click()
  const pudar1 = await hiddenCount()
  await page.getByRole("button", { name: "Pudar 2" }).click()
  const pudar2 = await hiddenCount()
  await page.getByRole("group", { name: "Tingkat pudar teks" }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: "test-results/hafalan-pudar.png" })
  await page.getByRole("button", { name: "Kata awal" }).click()
  const awal = await hiddenCount()
  expect(pudar1).toBeGreaterThan(0)
  expect(pudar2).toBeGreaterThan(pudar1)
  expect(awal).toBeGreaterThan(pudar2)
  await expect(page.getByRole("button", { name: "Intip ayat 114:1 kata 1" })).toHaveCount(0) // pancingan
  await page.getByRole("button", { name: "Kosong" }).click()
  await page.getByRole("button", { name: "Intip ayat 114:1 kata 1" }).click() // intip satu kata
  await expect(page.getByRole("button", { name: "Intip ayat 114:1 kata 1" })).toHaveCount(0)
  await page.getByRole("button", { name: "Lihat ayat 114:1" }).click() // buka satu ayat
  await expect(page.getByRole("button", { name: /^Intip ayat 114:1 / })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^Intip ayat 114:2 / })).not.toHaveCount(0)
  const audioReq = page.waitForRequest(/114001\.mp3/, { timeout: 30_000 })
  await page.getByRole("button", { name: "Putar ayat 114:1" }).click()
  await audioReq // audio ayat qari pilihan diminta
  await page.screenshot({ path: "test-results/hafalan-hafalkan.png" })

  // Setoran: tandai satu kata, nilai Ragu → diulang besok
  await page.getByRole("button", { name: "🎤 Setoran" }).click()
  await page.getByRole("button", { name: "Ayat 114:2 kata 1" }).click()
  await page.getByRole("button", { name: /^Ragu/ }).click()
  await expect(page.getByText(/Murāja'ah halaman 604 berikutnya:/)).toContainText("besok")
  await page.getByRole("button", { name: "Selesai" }).click()
  await expect(page.getByRole("button", { name: "Halaman 604" })).toContainText("Ulang besok")

  // Jatuh tempo → muncul di "Murāja'ah hari ini"
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("quran-apps:hafalan")!)
    raw.state.pages[604].due = "2000-01-01"
    localStorage.setItem("quran-apps:hafalan", JSON.stringify(raw))
  })
  await page.reload()
  await expect(page.getByRole("button", { name: "Hal. 604 · Juz 30" })).toBeVisible({ timeout: 30_000 })

  // Pilih juz lain
  await page.getByRole("combobox", { name: "Pilih juz" }).selectOption("1")
  await expect(page.getByRole("button", { name: /^Halaman \d+$/ })).toHaveCount(21) // hal. 1–21
})

test("Tes Sambung Ayat: buka kata demi kata, suara (dicek otomatis), penyimak; yang salah masuk murāja'ah hari ini", async ({ page }) => {
  test.setTimeout(180_000)
  // Halaman 604 sudah disetor & baru jatuh tempo 30 hari lagi
  await page.addInitScript(() => {
    if (!localStorage.getItem("quran-apps:hafalan"))
      localStorage.setItem(
        "quran-apps:hafalan",
        JSON.stringify({
          state: { surahs: {}, pages: { 604: { level: 5, due: "2999-01-01", history: [] } }, juz: 30, mistakes: {} },
          version: 1,
        }),
      )
    // Pengenal suara palsu: "membaca" jawaban tetapi melewatkan kata ke-2
    class FakeSR {
      lang = ""
      continuous = false
      interimResults = false
      onresult: ((e: unknown) => void) | null = null
      onend: (() => void) | null = null
      onerror: ((e: unknown) => void) | null = null
      start() {
        setTimeout(() => {
          const words = Array.from(document.querySelectorAll('[data-testid="jawaban"] button')).map((b) => b.textContent!.trim())
          const said = words.filter((_, i) => i !== 1).join(" ")
          this.onresult?.({ results: [[{ transcript: said }]] })
        }, 300)
      }
      stop() {
        setTimeout(() => this.onend?.(), 50)
      }
      abort() {}
    }
    const w = window as unknown as { webkitSpeechRecognition: unknown; SpeechRecognition: unknown }
    w.webkitSpeechRecognition = FakeSR
    w.SpeechRecognition = FakeSR
  })
  await page.goto("/quran/hafalan")
  await page.getByRole("button", { name: "Dari halaman yang disetor (1)" }).click()
  const prompt = page.getByText(/Lanjutkan ayat \d+ dari hafalan Anda/)

  // Soal 1: buka kata demi kata, lalu semua benar
  await expect(prompt).toBeVisible({ timeout: 30_000 })
  const boxes = page.getByRole("button", { name: /^Buka sampai kata / })
  const n = await boxes.count()
  await page.getByRole("button", { name: "Buka 1 kata" }).click()
  await expect(boxes).toHaveCount(n - 1)
  await page.screenshot({ path: "test-results/hafalan-tes-soal.png" })
  await page.getByRole("button", { name: "Lihat jawaban" }).click()
  await page.getByRole("button", { name: /Benar semua, lanjut/ }).click()

  // Soal 2: baca dengan suara → kata ke-2 tidak terdengar, otomatis ditandai salah
  await expect(prompt).toBeVisible({ timeout: 30_000 })
  await page.getByRole("button", { name: /Baca dengan suara/ }).click()
  await expect(page.getByText(/Mendengarkan/)).toBeVisible()
  await page.waitForTimeout(600)
  await page.getByRole("button", { name: "Selesai membaca" }).click()
  await expect(page.getByRole("button", { name: /\(salah\)/ })).toHaveCount(1)
  await expect(page.getByText("Terdengar:")).toBeVisible()
  await page.screenshot({ path: "test-results/hafalan-tes-suara.png" })
  await page.getByRole("button", { name: "Simpan · 1 kata salah" }).click()

  // Soal 3–5: penyimak (jawaban langsung terlihat), tandai 2 kata di soal 3
  await page.getByRole("button", { name: "👂 Ada penyimak" }).click()
  await expect(page.getByText(/Untuk penyimak · ayat \d+/)).toBeVisible({ timeout: 30_000 })
  await page.getByRole("button", { name: "Kata 1", exact: true }).click()
  await page.getByRole("button", { name: "Kata 2", exact: true }).click()
  await page.screenshot({ path: "test-results/hafalan-tes-penyimak.png" })
  await page.getByRole("button", { name: "Simpan · 2 kata salah" }).click()
  for (let i = 0; i < 2; i++) {
    await expect(page.getByText(/Untuk penyimak · ayat \d+/)).toBeVisible({ timeout: 30_000 })
    await page.getByRole("button", { name: /Benar semua, lanjut/ }).click()
  }

  await expect(page.getByText("Benar 3 dari 5")).toBeVisible()
  await expect(page.getByText("· 1 kata salah")).toBeVisible()
  await expect(page.getByText("· 2 kata salah")).toBeVisible()
  await expect(page.getByText("Masuk murāja'ah hari ini: Hal. 604")).toBeVisible()
  await page.screenshot({ path: "test-results/hafalan-tes-hasil.png" })
  const mistakes = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("quran-apps:hafalan")!).state.mistakes).length)
  expect(mistakes).toBe(3)
  await page.getByRole("button", { name: "Selesai" }).click()
  await expect(page.getByRole("button", { name: "Hal. 604 · Juz 30" })).toBeVisible()
})
