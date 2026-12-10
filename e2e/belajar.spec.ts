import { test, expect, devices } from "@playwright/test"

test.use({ ...devices["Pixel 7"], channel: "chrome" })

test("Belajar: tab di Al-Qur'an, pelajaran terkunci berurutan, kuis memberi bintang & membuka pelajaran 2", async ({ page }) => {
  // Kuis sengaja lambat: tebakan salah memutar 2 bunyi sebelum kartu terbuka lagi
  test.setTimeout(240_000)
  await page.goto("/quran")
  await page.getByRole("navigation", { name: "Al-Qur'an" }).getByRole("link", { name: "Belajar" }).click()
  await expect(page).toHaveURL(/\/quran\/belajar/)
  await expect(page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: /Al.Qur'an/ })).toHaveAttribute("aria-current", "page")

  await expect(page.getByRole("button", { name: "Pelajaran 2 (terkunci)" })).toBeDisabled()
  await page.getByRole("button", { name: "Pelajaran 1" }).click()
  await page.getByRole("button", { name: "Kuis" }).click()

  // Kartu terkunci selama bunyi soal diputar (mencegah anak asal ketuk)
  await expect(page.getByText("Soal 1 dari 6")).toBeVisible()
  await expect(page.getByRole("button", { name: /^Pilih / }).first()).toBeDisabled()

  // Jawab dengan mencoba kartu satu per satu; soal yang salah diulang di akhir
  const finished = page.getByText("MasyaAllah, hebat!")
  const openCard = page.locator('button[aria-label^="Pilih "]:not([disabled])').first()
  for (let attempt = 0; attempt < 40; attempt++) {
    // Tunggu kartu terbuka (bunyi selesai) atau kuis selesai
    await expect(openCard.or(finished)).toBeVisible({ timeout: 15_000 })
    if (await finished.isVisible()) break
    await openCard.click().catch(() => {})
    await page.waitForTimeout(300)
  }
  await expect(finished).toBeVisible({ timeout: 15_000 })
  await page.getByRole("button", { name: "Ke peta belajar" }).click()
  await expect(page.getByRole("button", { name: "Pelajaran 2", exact: true })).toBeEnabled()
})

test("Belajar: hafalan surat pendek bisa ditandai hafal", async ({ page }) => {
  await page.goto("/quran/belajar")
  await page.getByRole("button", { name: "An-Nas 6 ayat" }).click()
  await expect(page.getByText("Ayat 1 dari 6")).toBeVisible({ timeout: 30_000 })
  // Qari bisa dipilih & tersimpan
  await expect(page.getByRole("button", { name: "Qari Misyari Rasyid Al-Afasi" })).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("button", { name: "Qari Abdurrahman As-Sudais" }).click()
  await expect(page.getByRole("button", { name: "Qari Abdurrahman As-Sudais" })).toHaveAttribute("aria-pressed", "true")
  await page.screenshot({ path: "test-results/qari.png", fullPage: true })
  await page.getByRole("button", { name: "Tandai hafal" }).click()
  await page.getByRole("button", { name: "Daftar surat" }).click()
  await expect(page.getByText("1 surat sudah hafal")).toBeVisible()
})

test("Hafalan: lompat ke ayat lewat penanda & ulangi dari ayat 1 di ayat terakhir", async ({ page }) => {
  await page.goto("/quran/belajar")
  await page.getByRole("button", { name: "An-Nas 6 ayat" }).click()
  await expect(page.getByText("Ayat 1 dari 6")).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("button", { name: "Ulangi dari ayat 1" })).toHaveCount(0)
  await page.getByRole("button", { name: "Ayat 6", exact: true }).click()
  await expect(page.getByText("Ayat 6 dari 6")).toBeVisible()
  await page.screenshot({ path: "test-results/hafalan-akhir.png", fullPage: true })
  await page.getByRole("button", { name: "Ulangi dari ayat 1" }).click()
  await expect(page.getByText("Ayat 1 dari 6")).toBeVisible()
})

test("Hafalan: kata yang sedang dibaca menyala mengikuti audio qari", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/quran/belajar")
  await page.getByRole("button", { name: "An-Nas 6 ayat" }).click()
  await expect(page.getByText("Ayat 1 dari 6")).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("button", { name: /^Kata \d+$/ })).toHaveCount(4) // قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ
  await page.getByRole("button", { name: "Ulangi tiap ayat" }).first().waitFor({ state: "detached" }).catch(() => {})
  await page.getByRole("button", { name: "1×" }).click()
  await page.getByRole("button", { name: "Putar" }).click()

  // Catat kata yang menyala selama ±6 detik
  const seen = new Set<string>()
  for (let i = 0; i < 40; i++) {
    const lit = await page.locator("button.bg-amber-200").getAttribute("aria-label", { timeout: 200 }).catch(() => null)
    if (lit) seen.add(lit)
    await page.waitForTimeout(150)
  }
  console.log("RESULT kata yang menyala:", Array.from(seen).join(", "))
  expect(seen.size).toBeGreaterThanOrEqual(3) // berpindah dari kata ke kata
  await page.screenshot({ path: "test-results/hafalan-highlight.png" })
})

test("Hafalan: mode 'Dengar lalu tirukan' memberi giliran anak setelah tiap ayat", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/quran/belajar")
  await page.getByRole("button", { name: "An-Nas 6 ayat" }).click()
  await expect(page.getByText("Ayat 1 dari 6")).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("button", { name: "Dengar lalu tirukan 🎤" })).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("button", { name: "1×" }).click()
  await page.getByRole("button", { name: "Putar" }).click()
  await expect(page.getByText("Giliranmu! 🎤 Tirukan ayat ini")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText("Ayat 1 dari 6")).toBeVisible() // belum pindah selama giliran anak
  await page.screenshot({ path: "test-results/talaqqi.png" })
  await page.getByRole("button", { name: "Sudah, lanjut ➜" }).click()
  await expect(page.getByText("Ayat 2 dari 6")).toBeVisible()
})

test("Game Sambung Ayat: dengar ayat, pilih ayat berikutnya sampai selesai", async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto("/quran/belajar")
  await page.getByRole("button", { name: /Sambung Ayat/ }).click()
  const finished = page.getByText("MasyaAllah, hebat!")
  let shot = false
  for (let attempt = 0; attempt < 30 && !(await finished.isVisible()); attempt++) {
    const open = page.locator('button[aria-label^="Pilih "]:not([disabled])').first()
    await expect(open.or(finished)).toBeVisible({ timeout: 40_000 })
    if (await finished.isVisible()) break
    if (!shot) {
      await page.screenshot({ path: "test-results/sambung-ayat.png", fullPage: true })
      shot = true
    }
    await open.click()
    await page.waitForTimeout(500)
  }
  await expect(finished).toBeVisible({ timeout: 40_000 })
})

test("Setoran hafalan: tandai kata salah, nilai, lalu jadwal murāja'ah tampil di daftar surat", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/quran/belajar")
  await page.getByRole("button", { name: "An-Nas 6 ayat" }).click()
  await page.getByRole("button", { name: "🎤 Setoran" }).click()
  await expect(page.getByRole("button", { name: "Ayat 2 kata 1" })).toBeVisible({ timeout: 30_000 })
  await page.getByRole("button", { name: "Ayat 2 kata 1" }).click()
  await expect(page.getByText("1 kata ditandai salah.")).toBeVisible()
  await page.screenshot({ path: "test-results/setoran.png" })
  await page.getByRole("button", { name: /^Ragu/ }).click()
  await expect(page.getByText("Murāja'ah berikutnya:")).toContainText("besok")
  await page.getByRole("button", { name: "Selesai" }).click()
  await page.getByRole("button", { name: "Daftar surat" }).click()
  await expect(page.getByRole("button", { name: /An-Nas.*ulang besok/ })).toBeVisible()

  // An-Nas sekarang jadi "Hafalan baru" di Hafalan Hari Ini (sudah disetor hari ini → dicentang)
  await expect(page.getByRole("button", { name: "Hafalan baru: An-Nas (selesai)" })).toBeVisible()

  // Besoknya (jadwal jatuh tempo) → tetap tampil "ulang hari ini" di daftar surat
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("quran-apps:hafalan")!)
    raw.state.surahs[114].due = "2000-01-01"
    localStorage.setItem("quran-apps:hafalan", JSON.stringify(raw))
  })
  await page.reload()
  await expect(page.getByRole("button", { name: /An-Nas.*ulang hari ini/ })).toBeVisible()
})
