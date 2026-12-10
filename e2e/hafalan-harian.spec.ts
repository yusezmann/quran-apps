import { test, expect, type Page } from "@playwright/test"

// Tablet anak (potret)
test.use({ channel: "chrome", viewport: { width: 800, height: 1280 }, hasTouch: true })

const ago = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** Al-Fatihah (hafalan lama, tingkat 4) & An-Nas (baru, tingkat 1) sudah waktunya diulang; Al-Falaq sedang dihafal. */
async function seed(page: Page) {
  const state = {
    belajar: { state: { stars: { 0: 3 }, memorized: [1, 114], gameStars: 0, stickers: 0, qari: "05" }, version: 2 },
    hafalan: {
      state: {
        surahs: {
          1: { level: 4, due: ago(2), history: [{ date: ago(16), grade: "lancar", mistakes: 0 }] },
          114: { level: 1, due: ago(0), history: [{ date: ago(1), grade: "lancar", mistakes: 0 }] },
        },
        pages: {},
        juz: 30,
        mistakes: { "114:2:0": { surah: 114, ayah: 2, word: 0, text: "مَلِكِ", count: 2 } },
        practiced: { 113: ago(1) },
        dailyReward: "",
      },
      version: 1,
    },
  }
  await page.addInitScript((s) => {
    if (!localStorage.getItem("quran-apps:belajar")) {
      localStorage.setItem("quran-apps:belajar", JSON.stringify(s.belajar))
      localStorage.setItem("quran-apps:hafalan", JSON.stringify(s.hafalan))
    }
  }, state)
}

test("Hafalan Hari Ini: sabaq + murāja'ah di beranda anak; selesai semua → +3 bintang sekali sehari", async ({ page }) => {
  test.setTimeout(120_000)
  await seed(page)
  await page.goto("/anak")
  const card = page.getByRole("region", { name: "🌟 Hafalan Hari Ini" })
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByRole("button", { name: "Hafalan baru: Al-Falaq" })).toBeVisible()
  await expect(card.getByRole("button", { name: "Murāja'ah: An-Nas" })).toBeVisible()
  await expect(card.getByRole("button", { name: "Hafalan lama: Al-Fatihah" })).toBeVisible()
  await expect(card.getByLabel("0 dari 3 selesai")).toBeVisible()
  await page.screenshot({ path: "test-results/hafalan-harian-anak.png" })

  // Ketuk item → membuka latihan surat itu
  await card.getByRole("button", { name: "Hafalan baru: Al-Falaq" }).click()
  await expect(page.getByRole("button", { name: /Tandai hafal|Sudah hafal/ })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText("Al-Falaq").first()).toBeVisible()

  // Semua diselesaikan (latihan sampai akhir + setoran hari ini) → 3/3 & hadiah bintang
  await page.evaluate(() => {
    const t = new Date()
    const on = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`
    const raw = JSON.parse(localStorage.getItem("quran-apps:hafalan")!)
    raw.state.practiced[113] = on
    for (const n of [1, 114]) {
      raw.state.surahs[n].history.push({ date: on, grade: "lancar", mistakes: 0 })
      raw.state.surahs[n].due = "2999-01-01"
    }
    localStorage.setItem("quran-apps:hafalan", JSON.stringify(raw))
  })
  await page.goto("/anak")
  await expect(card.getByLabel("3 dari 3 selesai")).toBeVisible({ timeout: 30_000 })
  await expect(card.getByText("MasyaAllah, hafalan hari ini selesai!")).toBeVisible()
  await expect(card.getByText("Hadiah: +3 ⭐")).toBeVisible()
  await expect(page.getByText("6 bintang")).toBeVisible() // 3 pelajaran + 3 hadiah
  await page.screenshot({ path: "test-results/hafalan-harian-selesai.png" })

  // Hadiah hanya sekali sehari
  await page.reload()
  await expect(card.getByLabel("3 dari 3 selesai")).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText("6 bintang")).toBeVisible()
})

test("Laporan orang tua: peta hafalan Juz 30 & kata yang sering salah", async ({ page }) => {
  await seed(page)
  await page.goto("/quran/belajar")
  await page.getByRole("button", { name: /Laporan untuk Orang Tua/ }).click()
  const map = page.getByRole("list", { name: "Peta hafalan Juz 30" })
  await expect(map.getByRole("listitem")).toHaveCount(38)
  await expect(map.getByLabel("Al-Fatihah: Perlu diulang")).toBeVisible()
  await expect(map.getByLabel("An-Nas: Perlu diulang")).toBeVisible()
  await expect(map.getByLabel("Al-Falaq: Sedang dihafal")).toBeVisible()
  await expect(map.getByLabel("An-Naba': Belum")).toBeVisible()
  await expect(page.getByText("2 dari 38 surat sudah dihafal · 2 perlu diulang hari ini")).toBeVisible()
  await expect(page.getByText("An-Nas 2 · 2×")).toBeVisible()
  await map.scrollIntoViewIfNeeded()
  await page.screenshot({ path: "test-results/peta-hafalan.png" })
})
