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
  // Hafalkan: sembunyikan teks, ketuk untuk melihat, putar satu ayat
  await page.getByRole("button", { name: "Sembunyikan teks" }).click()
  await page.getByRole("button", { name: "Lihat ayat 114:1" }).click()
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
