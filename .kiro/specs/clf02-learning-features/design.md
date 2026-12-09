# Design Document

## Overview

Spec ini menambahkan tujuh fitur belajar pada `clf02-practice` tanpa mengubah model data inti. Fondasinya adalah pemuatan lazy bank soal (Requirement 7). Enam fitur lain dibangun di atas layanan soal asinkron dan di atas satu sumber kebenaran, yaitu `data.answers`.

### Hasil riset kode yang memengaruhi desain

- `src/lib/questionService.ts` memakai `import.meta.glob(..., { eager: true })`, sehingga seluruh 1142 soal (1.772.033 byte JSON minified) masuk ke bundel utama 2.264.777 byte. Sisa kode aplikasi sekitar 493 KB, termasuk `DevDashboard.tsx` (2192 baris).
- Konsumen `allQuestions`: `stats.ts`, `Dashboard`, `PracticeSetup`, `ExamIntro`, `Browse`, `DevReview`, `DevDashboard`, `AuthModal`, serta `getQuestion` di `PracticeSession`, `ExamRun`, `Results`, `MistakeBank`. Dua berkas tes (`reviewPanel.test.tsx`, `exploration/helpers.tsx`) juga memakainya.
- `answers[qid]` sudah menyimpan `{ts, selected, correct, mode}`. Riwayat ini cukup untuk akurasi, jadwal ulang, dan streak.
- `PracticeSession` mencatat jawaban saat sesi diselesaikan, dengan `ts` saat selesai. `Navigate to="/practice"` terjadi bila `questions.length === 0`, sehingga saat pemuatan asinkron kondisi ini harus dibedakan dari "soal tidak ada".
- `computeStreak` yang ada mengurangi `86400000` ms per hari. Pada hari DST 23 jam, pengurangan ini dapat melewati satu hari kalender. Desain baru memakai aritmetika tanggal kalender.
- `POST /api/user/sync` menimpa `settings` dan `confusing` dengan nilai default bila bidang itu tidak dikirim. `toggleConfusing` mengirim `{ confusing }` saja, sehingga mengosongkan `settings` di server. Pengaturan baru (`dailyGoal`, `showIndonesian`) akan hilang tanpa perbaikan ini, jadi perbaikannya masuk ruang lingkup.
- `recordAnswersBatch` mengirim `fetch` tanpa antrean ulang, dan `syncWithDatabase` mengganti `data.answers` dengan data server. Jawaban yang dibuat saat offline hilang pada sinkronisasi berikutnya. Karena jadwal ulang, peta kelemahan, dan streak diturunkan dari `answers`, kehilangan ini harus ditutup dengan Outbox.
- `PracticeSession.recordAnswersBatch` tidak mencatat `ts` per soal, sehingga seluruh jawaban sesi bercap waktu sama. Ini sesuai kebutuhan, karena sesi dihitung pada satu Local_Day.
- `translationEntrySchema` mewajibkan `question` dan `options`. Soal dan opsi tidak diterjemahkan, sehingga skema dilonggarkan: keduanya menjadi opsional.
- `src/lib/hash.ts` berisi SHA-256 sinkron yang berjalan di Node dan peramban. Modul ini dipakai untuk `translatedFromVersion`.
- Nginx memakai `try_files $uri $uri/ /index.html` untuk semua jalur. Chunk lama yang hilang setelah deploy akan dijawab dengan `index.html`, yang menggagalkan `import()` dengan galat MIME yang sulit dibaca.

### Keputusan utama

| Keputusan | Pilihan | Alternatif | Alasan dan trade-off |
|---|---|---|---|
| Cara memuat soal | `import.meta.glob` tanpa `eager`, satu chunk per domain | `fetch` JSON dari `public/` | `import()` memberi nama berhash dan cache `immutable` yang sudah ada di Nginx, dan bekerja di vitest. `fetch` perlu strategi cache sendiri. Trade-off: perubahan data soal mengubah hash chunk. |
| Metadata ringan | `questionIndex.json` hasil generasi (sekitar 30 KB) di Main_Chunk | Memuat semua domain untuk menghitung | Dashboard, peta kelemahan, dan jadwal ulang perlu memetakan `qid` ke Task_Statement tanpa memuat 1,7 MB. Trade-off: berkas harus di-regenerasi, dijaga oleh Validator. |
| Jadwal ulang | Diturunkan dari `data.answers` | Tabel `srs_state` | Lihat bagian "Perbandingan penyimpanan SRS". |
| Interval SRS | 1, 3, 7, 21 hari, lalu Learned | Berhenti di 7 hari | Satu langkah tambahan 21 hari menguatkan memori jangka menengah dengan biaya satu konstanta. Persiapan CLF-C02 umumnya 4 sampai 8 minggu, sehingga interval lebih panjang dari 21 hari tidak berguna. |
| Flashcard | Jadwal terpisah, mesin sama | Satu jadwal bersama | Lihat bagian "Flashcard dan jadwal". |
| Tabel terjemahan | Berkas per domain, 3 bidang saja | Duplikasi `question` dan `options` | Menghindari menggandakan teks Inggris di data. Trade-off: skema Translation_Entry dilonggarkan. |
| Streak | Diturunkan dari `answers` dengan target saat ini | Menyimpan riwayat target dan streak | Tanpa penyimpanan baru dan konvergen antar perangkat. Trade-off: mengubah target mengubah streak lama. |
| Konsistensi sinkronisasi | Outbox dan penggabungan idempoten | Last-write-wins penuh | Union dengan dedupe bersifat komutatif dan idempoten, sehingga dua perangkat konvergen tanpa aturan konflik khusus. |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    Main[Main_Chunk: App, router, stats, srs, goal, index]
    QS[Question_Service]
    TS[Translation_Service]
    CS[Comparison_Service]
    D1[Domain_Chunk d1..d4]
    T1[Translation chunk d1..d4]
    C1[Comparison chunk]
    Ctx[AppContext + Outbox]
    LS[(localStorage)]
  end
  Main --> QS
  QS -.import().-> D1
  Main --> TS
  TS -.import().-> T1
  Main --> CS
  CS -.import().-> C1
  Main --> Ctx
  Ctx --> LS
  Ctx -->|answers/batch, flash/batch, settings, full-state| API[Express /api/user]
  API --> PG[(PostgreSQL user_progress)]
```

### Alur data

```mermaid
flowchart TD
  A[data.answers] --> W[weakness.ts: akurasi per task statement]
  A --> S[srs.ts: jadwal soal]
  A --> G[goal.ts: jumlah harian dan streak]
  F[data.flashReviews] --> SF[srs.ts: jadwal kartu]
  I[Question_Index] --> W
  I --> S
  Set[data.settings.dailyGoal] --> G
  W --> UIW[WeaknessMap page + Dashboard card]
  S --> UIM[MistakeBank tab + Dashboard due card]
  SF --> UIF[Flashcards page]
  G --> UID[Dashboard goal card]
```

Semua perhitungan di atas adalah fungsi murni dari `AppData`, `Question_Index`, dan `now`. Tidak ada keadaan turunan yang disimpan, sehingga penghapusan sesi, impor cadangan, dan sinkronisasi perangkat lain otomatis tercermin.

### Perbandingan penyimpanan SRS

| Kriteria | Diturunkan dari `data.answers` (dipilih) | Tabel `srs_state` |
|---|---|---|
| Tabel atau migrasi baru | Tidak ada | Tabel baru, `initDb`, `init.sql` |
| Sinkron guest ke login | Gratis lewat `/sync` yang ada | Perlu endpoint dan migrasi data |
| Konflik antar perangkat | Konvergen: gabungan Answer_Record menghasilkan jadwal yang sama | Perlu aturan gabung (mana step yang menang) |
| Hapus sesi dan discard | Jadwal ikut benar | Harus dikurangi manual, rawan selisih |
| Riwayat lama | Diputar ulang, langsung berlaku | Perlu backfill |
| Biaya hitung | O(jumlah record), sekitar 10^3 sampai 10^4 per render | O(1) baca |
| Fleksibilitas ubah interval | Mengubah konstanta langsung mengubah semua jadwal | Perlu migrasi |
| Kelemahan | Aturan "jawaban dini tidak memajukan" harus dipahami dari riwayat | Status eksplisit mudah di-query SQL |

Biaya hitung dapat diabaikan: 1142 soal dengan beberapa catatan per soal. Fungsi dibungkus `useMemo` pada `data.answers`. Backend tidak perlu mengetahui jadwal. Bila di masa depan notifikasi server dibutuhkan, tabel dapat ditambahkan tanpa mengubah klien.

### Flashcard dan jadwal

Jadwal kartu dipisahkan dari jadwal soal, dengan SRS_Engine yang sama.

- Kartu menguji pengenalan konsep, sedangkan soal menguji penerapan. "Belum tahu" pada kartu bukan jawaban salah pada soal.
- Bila "Belum tahu" menulis Answer_Record salah, akurasi Weakness_Map, Daily_Goal, dan Mistake_Bank akan tercemar oleh data yang bukan jawaban.
- Bila kartu dan soal berbagi satu jadwal, satu soal dapat jatuh tempo karena salah satu sumber dan sulit dijelaskan kepada pengguna.
- Biaya: satu kolom baru `flash_reviews` dan satu endpoint. Mesin pengulangan tidak diduplikasi, karena `srs.ts` menerima daftar peristiwa `{ts, ok}` dari sumber mana pun.

### Pemuatan lazy dan anggaran bundel

Perkiraan anggaran Main_Chunk (batas 460.800 byte mentah):

| Komponen | Perkiraan mentah |
|---|---|
| Sisa kode saat ini | 493 KB |
| Dikurangi `DevDashboard` dan `DevReview` (lazy rute) | sekitar 130 KB |
| Dikurangi halaman lain yang di-lazy bila perlu (`Browse`, `History`, `Settings`) | sekitar 30 KB |
| Ditambah `questionIndex.json`, `srs`, `weakness`, `goal`, komponen baru | sekitar 60 KB |
| Perkiraan | 390 KB |

Perkiraan ini belum terukur. Tugas pertama mengukur baseline sebenarnya dan `scripts/check-bundle.ts` menjadi pagar. Bila angka melebihi batas, rute tambahan dipecah dengan `React.lazy` sampai batas terpenuhi. Pustaka `zod` hanya diimpor lewat tipe di kode aplikasi, dan skema yang dieksekusi hanya ada di skrip Node.

## Components and Interfaces

### Frontend: modul `src/lib`

| Modul | Fungsi utama | Catatan |
|---|---|---|
| `questionService.ts` | `loadDomain(d)`, `loadAllQuestions()`, `loadQuestionsByIds(ids)`, `getQuestion(id)`, `getQuestionSync(id)`, `questionIndex`, `indexCounts`, `prefetchAll()`, `localize(q, lang, entry?)` | Cache `Map<DomainId, Question[]>`, `Map<DomainId, Promise>` untuk permintaan berjalan. Kegagalan menghapus entri promise. |
| `questionIndex.ts` | `indexById`, `taskStatementOf(qid)`, `domainOf(qid)` | Membaca `src/data/questionIndex.json`. |
| `dates.ts` | `localDay(ts, tz?)`, `addDays(day, n)`, `dayToYmd(day)` | `localDay` memakai `Intl.DateTimeFormat` dengan `timeZone` opsional agar dapat diuji di banyak zona. Hasilnya `Date.UTC(y, m, d) / 86400000` dari tanggal kalender lokal. |
| `srs.ts` | `INTERVALS_DAYS`, `replay(events, tz?)`, `questionSchedule(data, now, tz?)`, `flashSchedule(data, now, tz?)`, `dueItems(schedule, now)` | Mesin murni. |
| `weakness.ts` | `MIN_ATTEMPTS`, `WEAK_PCT`, `taskStatementStats(data)`, `domainStats(data)`, `weakest(stats)`, `pickPracticeSet(questions, data, n, rng)` | `taskStatementStats` memakai Question_Index. |
| `goal.ts` | `answersPerDay(data, now, tz?)`, `dayMet(count, goal)`, `computeStreak(data, goal, now, tz?)`, `todayProgress(...)` | Menggantikan `computeStreak` lama di `stats.ts`. |
| `outbox.ts` | `enqueue(userId, item)`, `drain(userId, send)`, `pending(userId)` | `localStorage` key `clf02:outbox:<userId>`. |
| `mergeRecords.ts` | `mergeAnswerRecords(a, b)`, `mergeFlashRecords(a, b)`, `recordKey(r)` | Dipakai klien dan didupliasi sebagai padanan JS di backend. |
| `translationService.ts` | `loadTranslations(domain)`, `getTranslationSync(id)`, `useTranslation(question)` | Cache per domain. |
| `comparisonService.ts` | `loadComparisons()`, `cardsForQuestion(qid)`, `cardById(id)` | Membangun indeks balik `qid -> cardIds` sekali. |
| `flashcards.ts` | `buildDeck(questions, data, filter, now, rng)` | Mengurutkan kartu. |

#### Antarmuka inti

```ts
// srs.ts
export const INTERVALS_DAYS = [1, 3, 7, 21] as const
export interface SrsEvent { ts: number; ok: boolean }
export type SrsStatus = 'none' | 'scheduled' | 'learned'
export interface SrsState {
  status: SrsStatus
  step: number            // 0 bila none, 1..4 bila scheduled
  dueDay: number | null   // Local_Day, null bila none atau learned
  lastDay: number | null
}
export function replay(events: SrsEvent[], tz?: string): SrsState
```

Aturan `replay`, dengan peristiwa diurutkan menaik menurut `ts` (urutan input dipertahankan bila `ts` sama), `d = localDay(ts)`:

```
state = none
FOR EACH e IN sorted(events):
  d = localDay(e.ts)
  IF NOT e.ok:                                   // salah selalu mereset
    state = scheduled(step=1, dueDay=d + 1)
  ELSE IF state.status = scheduled AND d >= state.dueDay:
    IF state.step = 4: state = learned           // 21 hari sudah lulus
    ELSE: state = scheduled(step+1, dueDay = d + INTERVALS[step])
  // none, learned, atau jawaban benar sebelum dueDay: tidak berubah
```

`INTERVALS[step]` dengan indeks mulai 0 adalah interval langkah berikutnya: dari step 1 ke 2 memakai 3 hari, 2 ke 3 memakai 7, 3 ke 4 memakai 21.

```mermaid
stateDiagram-v2
  [*] --> none
  none --> step1: salah (due +1 hari)
  step1 --> step2: benar pada/setelah due (due +3)
  step2 --> step3: benar pada/setelah due (due +7)
  step3 --> step4: benar pada/setelah due (due +21)
  step4 --> learned: benar pada/setelah due
  step1 --> step1: salah (reset, due +1)
  step2 --> step1: salah
  step3 --> step1: salah
  step4 --> step1: salah
  learned --> step1: salah
```

Pemetaan jadwal soal: untuk setiap `qid` pada `data.answers`, `events = records.map(r => ({ ts: r.ts, ok: r.correct }))`. Soal yang tidak ada di Question_Index diabaikan. Jadwal kartu: `events = flashReviews[qid].map(r => ({ ts: r.ts, ok: r.knew }))`.

```ts
// weakness.ts
export const MIN_ATTEMPTS = 5
export const WEAK_PCT = 70
export interface AreaStat {
  id: string                 // '1.1'
  domain: DomainId
  title: string
  attempts: number
  correct: number
  uniqueAnswered: number
  totalQuestions: number
  pct: number | null         // null bila attempts = 0
  status: 'insufficient' | 'weak' | 'ok'
}
```

`status = attempts < MIN_ATTEMPTS ? 'insufficient' : pct < WEAK_PCT ? 'weak' : 'ok'`. `weakest(stats)` memilih area bersampel cukup dengan `pct` terendah. Seri dipecahkan oleh `attempts` terbanyak, lalu `id` menaik.

`pickPracticeSet(questions, data, n, rng)` membagi soal Task_Statement menjadi tiga kelompok: `wrong` (jawaban terakhir salah), `unseen`, dan `rest` (diurutkan menurut `ts` jawaban terakhir menaik). Setiap kelompok `wrong` dan `unseen` diacak dengan `rng`, lalu hasil adalah `[...wrong, ...unseen, ...rest].slice(0, n)`.

```ts
// goal.ts
export function answersPerDay(data: AppData, now: number, tz?: string): Map<number, number>
export function dayMet(count: number, goal: number): boolean   // goal 0 => count >= 1
export function computeStreak(data: AppData, goal: number, now: number, tz?: string): number
```

```
today = localDay(now)
cursor = dayMet(counts[today]) ? today : today - 1
streak = 0
WHILE dayMet(counts[cursor]): streak++; cursor = cursor - 1
```

`answersPerDay` hanya menghitung `mode` `practice` dan `exam` dengan `ts <= now + 5 menit`.

```ts
// questionService.ts
export function loadDomain(d: DomainId): Promise<Question[]>
export function loadAllQuestions(): Promise<Question[]>
export function loadQuestionsByIds(ids: string[]): Promise<Question[]>
export function getQuestion(id: string): Promise<Question | undefined>
export function getQuestionSync(id: string): Question | undefined
export function prefetchAll(): void
export function localize(q: Question, lang?: 'id', entry?: TranslationEntry): LocalizedQuestion
```

`localize` memakai bidang terjemahan bila entri ada dan nilainya tidak kosong. `question` dan teks opsi selalu Inggris. Bidang `translated` bernilai true bila setidaknya satu bidang terjemahan dipakai. `missingTranslation` bernilai true bila `lang` diminta tetapi `entry` tidak ada.

### Frontend: hook dan komponen

| Berkas | Tanggung jawab |
|---|---|
| `src/hooks/useQuestions.ts` | `useQuestions(source)` dengan `source` berupa `{domains}`, `'all'`, atau `{ids}`. Mengembalikan `{ status, questions, error, retry }`. Membatalkan hasil saat unmount. |
| `src/components/LoadState.tsx` | `<LoadingState />` (`role="status"`) dan `<ErrorState onRetry />` (`role="alert"`) dipakai semua halaman. |
| `src/components/DailyGoalCard.tsx` | Bilah kemajuan, streak, dan pengubah target. |
| `src/components/DueReviewCard.tsx` | Jumlah jatuh tempo dan tombol "Review sekarang". |
| `src/components/WeakestAreaCard.tsx` | Area terlemah dan tautan ke `/weakness`. |
| `src/components/TranslationToggle.tsx` | Tombol "Tampilkan dalam Bahasa Indonesia". |
| `src/components/ComparisonLink.tsx` | Tautan kartu perbandingan di `ReviewPanel`. |
| `src/components/Flashcard.tsx` | Kartu balik, gestur sentuh, dan pintasan keyboard. |
| `src/pages/WeaknessMap.tsx` | Halaman `/weakness`. |
| `src/pages/Flashcards.tsx` dan `FlashcardRun.tsx` | Pilihan deck dan sesi kartu. |
| `src/pages/Compare.tsx` dan `CompareCard.tsx` | Daftar dan detail kartu perbandingan. |
| `src/lib/reviewSession.ts` | `startSession(ids, setActivePractice, navigate)` yang dipakai Mistake Bank, Weakness_Map, dan Dashboard. |

### Penempatan UI dan navigasi

- **Navigasi atas** (`Layout.tsx`, desktop dan menu mobile): tambah "Weakness", "Flashcards", dan "Compare". Tautan `Browse` dan `Mistakes` tetap seperti sekarang.
- **Rute baru** pada `App.tsx`: `/weakness`, `/flashcards`, `/flashcards/run`, `/compare`, `/compare/:id`. Semuanya terbuka untuk Guest (data lokal). `/mistakes` dan `/browse` tetap `RequireAuth` (asumsi A7).
- **Dashboard**: tiga kartu baru di bawah statistik, yaitu DailyGoalCard (menggantikan kartu streak lama), DueReviewCard, dan WeakestAreaCard. Teks "{n} exam-accurate scenario questions" memakai `indexCounts.total`.
- **Mistake Bank**: dua tab, "Perlu diulang" (jadwal SRS, termasuk soal yang jawaban terakhirnya sudah benar tetapi masih terjadwal) dan "Semua kesalahan" (perilaku `latestWrongIds` yang ada). Tombol "Practice All" memakai `reviewSession.startSession`.
- **Review_Panel**: `TranslationToggle` di kepala bagian "Explanation" dan `ComparisonLink` di bawah bagian `keyConcept`. Tautan membuka `/compare/:id` pada tab yang sama. Sesi aktif tersimpan di `localStorage`, sehingga pengguna dapat kembali.
- **Settings**: tab baru "Study" berisi Daily_Goal dan nilai bawaan `showIndonesian`.
- **Rute lazy**: `DevDashboard`, `DevReview`, `WeaknessMap`, `Flashcards`, `FlashcardRun`, `Compare`, `CompareCard` memakai `React.lazy` dengan `Suspense` yang menampilkan `LoadingState`.

### Backend

| Berkas | Perubahan |
|---|---|
| `services/progress.js` | Tambah `recordKey(r)`, `mergeAnswerRecords(existing, incoming)` yang mengembalikan `{ merged, added }`, `mergeFlashRecords`, `mergeSettings(current, patch)`, dan `validateSettingsPatch(patch)`. |
| `routes/user.js` `POST /answers/batch` | Dalam satu transaksi: `SELECT answers FROM user_progress WHERE user_id = $1 FOR UPDATE`, gabungkan per `qid` dengan dedupe, tulis kembali, lalu `times_wrong = countWrong(merged)` bagi setiap `qid` yang berubah dan `> 0`. Menggantikan penambahan `times_wrong + 1`. |
| `routes/user.js` `POST /answer` | Memakai jalur gabung yang sama dengan satu record. |
| `routes/user.js` `PATCH /settings` (baru) | Validasi allowlist, `settings = COALESCE(settings,'{}') || $patch`, mengembalikan `{ settings }`. |
| `routes/user.js` `POST /flash/batch` (baru) | Validasi, `FOR UPDATE`, gabung idempoten ke `flash_reviews`, maksimum 200 catatan. |
| `routes/user.js` `POST /sync` | Bidang `settings` dan `confusing` hanya menimpa bila ada di body (`settings` digabung dengan `||`). `flashReviews` digabung bila ada. |
| `routes/user.js` `GET /full-state` | Menambahkan `progress.flashReviews`. |
| `db/pool.js` `initDb` dan `docker/postgres/init.sql` | `ALTER TABLE user_progress ADD COLUMN IF NOT EXISTS flash_reviews JSONB NOT NULL DEFAULT '{}'`. |

Kontrak API:

```
PATCH /api/user/settings
  body  { dailyGoal?: int 0..200, showIndonesian?: boolean, theme?: 'light'|'dark'|'system', palette?: string }
  200   { settings: {...seluruh settings tersimpan} }
  400   { error } bila kunci tidak dikenal atau nilai tidak valid

POST /api/user/flash/batch
  body  { records: [{ qid: string, knew: boolean, ts: number }] }   // 1..200
  200   { ok: true, count: n, added: m }
  400   bila bentuk salah

POST /api/user/answers/batch
  200   { ok: true, count: n, added: m }     // added < count bila ada duplikat

GET /api/user/full-state
  progress: { answers, confusing, settings, flashReviews }
```

`ts` dari klien divalidasi: bilangan bulat positif dan tidak lebih dari `Date.now() + 24 jam`. Nilai di luar itu menghasilkan 400. Ini mencegah catatan masa depan yang merusak streak.

### Alur sinkronisasi dan Outbox

```mermaid
sequenceDiagram
  participant UI
  participant Ctx as AppContext
  participant OB as Outbox (localStorage)
  participant API as /api/user
  UI->>Ctx: recordAnswersBatch(records)
  Ctx->>Ctx: setData(append answers)
  Ctx->>API: POST /answers/batch
  alt jaringan gagal atau 5xx
    Ctx->>OB: enqueue({kind:'answers', records})
  end
  Note over Ctx,API: saat login, peristiwa online, atau syncWithDatabase
  Ctx->>OB: drain()
  OB->>API: kirim item satu per satu
  Ctx->>API: GET /full-state
  Ctx->>Ctx: data.answers = merge(server, sisa Outbox)
```

`drain` menghapus item hanya pada respons 2xx. Respons 4xx membuang item dengan peringatan. Karena server idempoten, pengiriman ulang aman. Penggabungan di klien memakai `mergeAnswerRecords` yang sama sehingga hasilnya tidak bergantung pada urutan.

### Pembangkitan data dan Validator

| Skrip | Fungsi |
|---|---|
| `scripts/gen-index.ts` (`npm run gen:index`) | Menulis `src/data/questionIndex.json` dari bank soal. |
| `scripts/check-bundle.ts` (`npm run check:bundle`) | Membaca `dist/assets`, menentukan Main_Chunk dari `dist/index.html`, mencetak ukuran mentah dan gzip, keluar nonzero bila melebihi batas. |
| `scripts/translate-extract.ts` | Menulis teks Inggris satu batch (rentang `id`) ke `scripts/out/translate/<batch>.json` untuk diterjemahkan. |
| `scripts/translate-merge.ts` | Memvalidasi berkas batch hasil terjemahan, menghitung `translatedFromVersion`, dan menggabungkannya ke `src/data/translations/id/dN.json`. |
| `scripts/lib/translation.ts` | Fungsi murni: `sourceHash(q)`, `checkTranslationEntry(q, entry, glossary)` yang mengembalikan daftar pesan galat. |
| `scripts/lib/comparison.ts` | Fungsi murni: `checkComparisonCard(card, questionIds)`. |
| `scripts/suggest-related.ts` | Mengusulkan `relatedQuestionIds` dari `tags` dan kata kunci layanan untuk ditinjau manusia. |
| `scripts/check-links.ts` (opsional, `npm run check:links`) | Memeriksa kode HTTP sumber Comparison_Card lewat jaringan. Tidak masuk `npm run validate` agar validasi tetap deterministik. |
| `scripts/validate.ts` | Ditambah: pemeriksaan Question_Index, cakupan dan isi terjemahan, dan Comparison_Card. |

`translatedFromVersion` adalah 12 karakter hex pertama dari SHA-256 atas `JSON.stringify({ explanation, optionExplanations (kunci terurut), keyConcept })` teks Inggris. Bila teks Inggris berubah, Validator gagal sampai terjemahan diperbarui.

Cakupan dikunci per domain lewat Translation_Manifest (`complete.json`, bentuk `{ "domains": [] }`). Validator selalu memeriksa validitas setiap entri yang ada. Cakupan penuh hanya diwajibkan untuk domain yang tercantum, sehingga `npm run validate` tetap keluar 0 selama batch dikerjakan satu per satu. Tugas finalisasi mengisinya dengan `[1,2,3,4]`.

Aturan glosarium: untuk setiap istilah `g` pada `glossary.json` dan setiap bidang `f` (`explanation`, setiap `optionExplanations[k]`, `keyConcept`), bila teks Inggris `f` memuat `g` sebagai kata utuh dengan huruf besar-kecil sama, terjemahan `f` harus memuat `g` persis. Glosarium berisi nama layanan (misalnya `Amazon S3`, `Amazon EC2`, `AWS Lambda`, `IAM`) dan istilah teknis (misalnya `Region`, `Availability Zone`, `Shared Responsibility Model`, `Savings Plans`, `Reserved Instances`). Daftar awal diturunkan dari `tags` bank soal dan ditinjau pada tugas glosarium.

### Pengaturan dan tipe

```ts
// types/progress.ts (tambahan)
export interface Settings {
  lang: Lang
  showEnglish: boolean
  theme: ThemeSetting
  palette?: string
  dailyGoal: number          // 0..200, bawaan 10
  showIndonesian: boolean    // bawaan false
}
export interface FlashRecord { ts: number; knew: boolean }
export interface AppData {
  version: 1
  settings: Settings
  answers: Record<string, AnswerRecord[]>
  flashReviews: Record<string, FlashRecord[]>   // baru
  bookmarks: string[]
  confusing: string[]
  sessions: Session[]
  activeExam: ActiveExam | null
  activePractice: ActivePractice | null
}
```

`normalizeData` menambahkan `dailyGoal` (bilangan bulat 0 sampai 200, selain itu 10), `showIndonesian` (boolean), dan `flashReviews` (objek, selain itu `{}`) sehingga cadangan lama tetap dapat dibaca. `version` tetap 1 karena perubahan hanya menambah bidang.

## Data Models

### Question_Index

```json
{
  "version": 1,
  "total": 1142,
  "items": [["d1-0001", "1.1", "s", "e"], ["d1-0002", "1.4", "m", "h"]]
}
```

Setiap tuple: `[id, taskStatement, type (s|m), difficulty (e|m|h)]`. Domain diturunkan dari awalan `id`. Perkiraan ukuran 30 KB mentah.

### Translation_Entry dan berkas terjemahan

```ts
export const translationEntrySchema = z.object({
  question: z.string().min(1).optional(),
  options: z.record(z.string(), z.string().min(1)).optional(),
  explanation: z.string().min(1),
  optionExplanations: z.record(z.string(), z.string().min(1)),
  keyConcept: z.string().min(1),
  translatedFromVersion: z.string().min(1),
}).strict()
// src/data/translations/id/d1.json: { "d1-0001": TranslationEntry, ... }
```

### Comparison_Card

```ts
export const comparisonCardSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  title: z.string().min(5),
  summary: z.string().min(20),
  services: z.array(z.object({
    name: z.string().min(2),
    tagline: z.string().min(10),
    useWhen: z.array(z.string().min(5)).min(1),
  })).min(2),
  dimensions: z.array(z.object({
    label: z.string().min(2),
    values: z.record(z.string(), z.string().min(1)),   // kunci = services[].name
  })).min(3),
  tips: z.array(z.string().min(10)).min(1),
  commonMistakes: z.array(z.string().min(10)).min(1),
  relatedQuestionIds: z.array(z.string().regex(/^d[1-4]-\d{4}$/)).min(3),
  sources: z.array(z.object({ title: z.string().min(3), url: z.string().url() })).min(1),
  verifiedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
}).strict()
```

Berkas data: `src/data/comparisons/monitoring-security.json` (batch 1), `integration-storage-db.json` (batch 2), `cost-support.json` (batch 3). Setiap berkas berisi array kartu.

| Batch | Kartu |
|---|---|
| 1. Pemantauan dan keamanan | CloudTrail vs CloudWatch vs Config; Security Groups vs Network ACLs; Shield vs WAF vs GuardDuty vs Inspector |
| 2. Integrasi, penyimpanan, basis data | SQS vs SNS vs EventBridge; kelas penyimpanan S3; EBS vs EFS vs S3; RDS vs Aurora vs DynamoDB |
| 3. Biaya dan dukungan | Budgets vs Cost Explorer vs Cost and Usage Report vs Pricing Calculator; paket Support; Savings Plans vs Reserved Instances vs Spot |

Verifikasi: setiap fakta dicocokkan dengan dokumentasi resmi AWS (halaman produk, FAQ, atau docs) yang dicantumkan di `sources`, dan tanggal pemeriksaan ditulis di `verifiedAt`.

### Data Flash_Review dan pengaturan di server

```sql
ALTER TABLE user_progress ADD COLUMN IF NOT EXISTS flash_reviews JSONB NOT NULL DEFAULT '{}';
-- flash_reviews: { "<qid>": [ { "ts": 1760000000000, "knew": true }, ... ] }
-- settings (JSONB yang sudah ada) memuat dailyGoal dan showIndonesian
```

### Rencana batch terjemahan

| Batch | Berkas | Rentang `id` | Jumlah |
|---|---|---|---|
| T1 | d1 | d1-0001 sampai d1-0055 | 55 |
| T2 | d1 | d1-0056 sampai d1-0110 | 55 |
| T3 | d1 | d1-0111 sampai d1-0166 | 56 |
| T4 | d2 | d2-0001 sampai d2-0056 | 56 |
| T5 | d2 | d2-0057 sampai d2-0112 | 56 |
| T6 | d2 | d2-0113 sampai d2-0168 | 56 |
| T7 | d2 | d2-0169 sampai d2-0224 | 56 |
| T8 | d2 | d2-0225 sampai d2-0280 | 56 |
| T9 | d2 | d2-0281 sampai d2-0334 | 54 |
| T10 | d3 | d3-0001 sampai d3-0058 | 58 |
| T11 | d3 | d3-0059 sampai d3-0116 | 58 |
| T12 | d3 | d3-0117 sampai d3-0174 | 58 |
| T13 | d3 | d3-0175 sampai d3-0232 | 58 |
| T14 | d3 | d3-0233 sampai d3-0290 | 58 |
| T15 | d3 | d3-0291 sampai d3-0348 | 58 |
| T16 | d3 | d3-0349 sampai d3-0404 | 56 |
| T17 | d4 | d4-0001 sampai d4-0060 | 60 |
| T18 | d4 | d4-0061 sampai d4-0120 | 60 |
| T19 | d4 | d4-0121 sampai d4-0180 | 60 |
| T20 | d4 | d4-0181 sampai d4-0238 | 58 |

Total 1142 soal dan sekitar 887.000 karakter teks sumber, rata-rata sekitar 44.000 karakter per batch. Setiap batch diterjemahkan dengan panduan: nama layanan dan istilah glosarium tetap Inggris, nada belajar yang jelas untuk pemula, dan `id` serta kunci opsi tidak diubah. Tinjau satu batch lewat `git diff` pada berkas domain.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Refleksi redundansi: kriteria 2.15 (hitung ulang setelah penghapusan) dan 6.14 sudah tercakup oleh sifat bahwa jadwal dan streak adalah fungsi murni dari `answers`, jadi keduanya dilebur ke Property 8 dan Property 14. Kriteria 6.1 dan 6.2 dilebur dengan 6.15 sampai 6.16 dan 8.7 ke Property 20. Kriteria 5.7 dan 5.8 dilebur dengan 5.6 ke Property 10.

### Property 1: Pemuat lazy setara dengan bank soal

*For any* daftar `ids` (termasuk id duplikat dan id yang tidak ada), `loadAllQuestions()` SHALL sama persis dengan gabungan berkas `src/data/questions/d1..d4.json` menurut urutan domain, dan `loadQuestionsByIds(ids)` SHALL sama dengan `ids` yang disaring ke soal yang ada, dengan urutan masukan dipertahankan dan hanya memuat domain yang diperlukan.

**Validates: Requirements 7.3, 7.4, 7.5**

### Property 2: Semantik cache dan kegagalan pemuat

*For any* urutan pemanggilan `loadDomain` dengan kegagalan impor yang disisipkan, setiap domain yang berhasil dimuat SHALL mengembalikan referensi array yang sama pada pemanggilan berikutnya dengan satu pemanggilan impor per domain, pemanggilan bersamaan SHALL berbagi satu impor, dan domain yang gagal SHALL dapat dimuat ulang dengan berhasil pada pemanggilan sesudahnya.

**Validates: Requirements 7.6, 7.7, 7.8**

### Property 3: Question_Index sama dengan proyeksi bank soal

*For any* bank soal yang valid, hasil `buildIndex(bank)` SHALL memuat tepat satu entri per soal dengan `id`, `taskStatement`, `type`, dan `difficulty` yang sama, `total` sama dengan jumlah soal, dan jumlah per domain dan per Task_Statement sama dengan hitungan langsung pada bank.

**Validates: Requirements 7.9, 7.10**

### Property 4: Agregasi akurasi konsisten

*For any* `data.answers` yang berisi `qid` di dalam dan di luar Question_Index, jumlah `attempts` dan `correct` seluruh Task_Statement SHALL sama dengan jumlah Answer_Record untuk `qid` yang ada di indeks, `attempts` dan `correct` setiap domain SHALL sama dengan jumlah Task_Statement di domain itu, `pct` SHALL sama dengan `round(correct / attempts * 100)` bila `attempts > 0`, dan `pct` SHALL `null` bila `attempts = 0`.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.7, 1.14**

### Property 5: Status area, urutan, dan area terlemah

*For any* daftar `AreaStat`, status SHALL `insufficient` bila dan hanya bila `attempts < 5`, SHALL `weak` bila dan hanya bila `attempts >= 5` dan `pct < 70`, urutan tampilan SHALL menempatkan area bersampel cukup menurut `pct` menaik (seri: `attempts` menurun) sebelum semua area `insufficient`, dan `weakest` SHALL mengembalikan area bersampel cukup dengan `pct` terendah atau `undefined` bila tidak ada.

**Validates: Requirements 1.5, 1.6, 1.8, 1.9, 1.11**

### Property 6: Pemilih soal latihan

*For any* kumpulan soal sebuah Task_Statement, `data.answers`, dan batas `n`, `pickPracticeSet` SHALL mengembalikan soal tanpa duplikat, seluruhnya dari Task_Statement itu, berjumlah `min(n, jumlah soal)`, dengan semua soal berjawaban terakhir salah mendahului semua soal yang belum pernah dijawab, dan keduanya mendahului soal lain.

**Validates: Requirements 1.10, 1.12**

### Property 7: Transisi SRS mengikuti model acuan

*For any* daftar peristiwa `{ts, ok}` dan zona waktu, `replay` SHALL menghasilkan keadaan yang sama dengan implementasi acuan sederhana: soal tanpa jawaban salah berstatus `none`; jawaban salah menghasilkan `scheduled` step 1 dengan `dueDay` hari lokal ditambah 1; jawaban benar pada atau setelah `dueDay` memajukan step dengan interval 3, 7, lalu 21 hari dan menghasilkan `learned` setelah step 4; jawaban benar sebelum `dueDay` tidak mengubah keadaan; jawaban salah pada status `scheduled` atau `learned` mengembalikan ke step 1; dan nilai `mode` tidak memengaruhi hasil.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.9**

### Property 8: Jadwal deterministik dan konvergen

*For any* kumpulan Answer_Record yang dibagi menjadi dua perangkat, jadwal dari `merge(a, b)` SHALL sama dengan jadwal dari `merge(b, a)`, SHALL tidak bergantung pada urutan penyimpanan record yang `ts`-nya berbeda, dan SHALL sama dengan jadwal yang dihitung langsung dari record yang tersisa setelah record sebuah sesi dihapus.

**Validates: Requirements 2.8, 2.15, 2.17**

### Property 9: Pemilihan soal jatuh tempo dan urutan sesi review

*For any* jadwal soal dan waktu `now`, himpunan soal jatuh tempo SHALL sama dengan soal berstatus `scheduled` yang `dueDay`-nya kurang dari atau sama dengan hari lokal `now`, himpunan itu SHALL bertambah secara monoton terhadap `now` bila tidak ada jawaban baru, dan sesi review SHALL berisi paling banyak 20 soal dengan keterlambatan terbesar lebih dulu.

**Validates: Requirements 2.10, 2.11**

### Property 10: Flashcard terisolasi dari jawaban

*For any* `AppData` dan sekumpulan Flash_Review tambahan, akurasi Weakness_Map, jumlah jawaban harian, streak, jadwal soal, dan daftar `latestWrongIds` SHALL tidak berubah, dan jadwal kartu SHALL sama dengan `replay` atas peristiwa `{ts, ok: knew}` kartu itu.

**Validates: Requirements 5.6, 5.7, 5.8**

### Property 11: Urutan dan keanggotaan deck flashcard

*For any* kumpulan soal, filter domain atau Task_Statement, dan `data`, `buildDeck` SHALL memuat setiap soal yang cocok filter tepat satu kali dan tidak ada soal lain, dengan kartu jatuh tempo mendahului kartu belum pernah dinilai, dan keduanya mendahului kartu lain.

**Validates: Requirements 5.2, 5.9**

### Property 12: Aritmetika hari lokal

*For any* zona waktu IANA (termasuk zona dengan DST dan selisih setengah jam) dan `ts`, `localDay` SHALL non-menurun terhadap `ts`, dan untuk tengah hari lokal tanggal kalender `D` dan `k` bilangan bulat, `localDay` tengah hari lokal tanggal `D + k` hari kalender SHALL sama dengan `localDay(D) + k`, termasuk melintasi hari DST 23 jam dan 25 jam.

**Validates: Requirements 6.11, 6.12**

### Property 13: Jumlah jawaban harian dan pemenuhan target

*For any* `data` dan zona waktu, `answersPerDay` SHALL sama dengan hitungan langsung Answer_Record bermode `practice` atau `exam` per hari lokal yang `ts`-nya tidak lebih dari 5 menit setelah `now`, dan `dayMet(count, goal)` SHALL benar bila dan hanya bila `count >= goal` untuk `goal > 0` atau `count >= 1` untuk `goal = 0`.

**Validates: Requirements 6.3, 6.4, 6.6, 6.7**

### Property 14: Streak sesuai acuan kalender

*For any* kumpulan hari berjawaban, `goal` 0 sampai 200, `now`, dan zona waktu, `computeStreak` SHALL sama dengan hitungan acuan yang menelusuri hari kalender mundur dari hari ini (atau kemarin bila hari ini belum memenuhi target), SHALL 0 bila kemarin dan hari ini sama-sama tidak memenuhi target dan bila tidak ada jawaban, SHALL tidak menurun bila `goal` diturunkan, dan SHALL tidak naik bila `goal` dinaikkan.

**Validates: Requirements 6.8, 6.9, 6.10, 6.13, 6.14, 6.17**

### Property 15: Lokalisasi dengan fallback ke Inggris

*For any* soal dan Translation_Entry yang dapat memiliki bidang kosong atau tidak ada (atau entri yang tidak ada sama sekali), `localize(q, 'id', entry)` SHALL mengembalikan teks soal dan teks opsi yang sama dengan Inggris asli, untuk setiap bidang `explanation`, `optionExplanations[k]`, dan `keyConcept` SHALL mengembalikan terjemahan bila tidak kosong atau teks Inggris bila kosong atau tidak ada, dan `missingTranslation` SHALL benar bila dan hanya bila entri tidak ada.

**Validates: Requirements 3.2, 3.6, 3.7**

### Property 16: Validator terjemahan mendeteksi setiap pelanggaran

*For any* soal, glosarium, dan Translation_Entry valid yang dibangun dari soal itu, `checkTranslationEntry` SHALL mengembalikan daftar kosong, dan setiap mutasi tunggal (nilai kosong atau spasi, kunci `optionExplanations` hilang atau berlebih, istilah glosarium dihapus dari terjemahan, `translatedFromVersion` salah, atau terjemahan yang sama persis dengan Inggris pada teks lebih dari 30 karakter) SHALL menghasilkan sedikitnya satu pesan galat yang menyebut bidang terkait.

**Validates: Requirements 3.12, 3.13, 3.14, 3.15, 3.16, 3.17**

### Property 17: Validator Comparison_Card mendeteksi setiap pelanggaran

*For any* Comparison_Card valid dan himpunan `id` soal, `checkComparisonCard` SHALL mengembalikan daftar kosong, dan setiap mutasi tunggal (host sumber bukan AWS, tidak ada sumber, nilai dimensi hilang untuk sebuah layanan, `relatedQuestionIds` yang tidak ada atau kurang dari 3, atau `verifiedAt` bukan `YYYY-MM-DD`) SHALL menghasilkan sedikitnya satu pesan galat.

**Validates: Requirements 4.3, 4.4, 4.5, 4.6**

### Property 18: Indeks balik kartu perbandingan

*For any* kumpulan Comparison_Card dan `id` soal `q`, `cardsForQuestion(q)` SHALL berisi kartu `c` bila dan hanya bila `q` ada pada `c.relatedQuestionIds`, dan SHALL kosong bila `q` tidak tercantum pada kartu mana pun.

**Validates: Requirements 4.10, 4.11**

### Property 19: Penggabungan catatan bersifat idempoten dan komutatif

*For any* tiga kumpulan catatan jawaban `a`, `b`, `c` untuk satu `qid` (dan analoginya untuk Flash_Review), `merge(a, a)` SHALL sama dengan `a`, `merge(a, b)` SHALL sama dengan `merge(b, a)`, `merge(merge(a, b), c)` SHALL sama dengan `merge(a, merge(b, c))`, hasilnya SHALL terurut menurut `ts` tanpa dua catatan berkunci sama, dan `times_wrong` hasil SHALL sama dengan jumlah catatan salah pada hasil gabungan.

**Validates: Requirements 8.5, 8.6, 8.14**

### Property 20: Penggabungan dan validasi pengaturan

*For any* pengaturan tersimpan dan patch yang valid, `mergeSettings` SHALL mempertahankan semua kunci yang tidak ada di patch, penerapan patch yang sama dua kali SHALL sama dengan satu kali, dua patch dengan kunci berbeda SHALL menghasilkan hasil sama pada kedua urutan, patch dengan kunci yang sama SHALL menghasilkan nilai dari patch terakhir yang diterapkan, dan `validateSettingsPatch` SHALL menolak `dailyGoal` bukan bilangan bulat atau di luar 0 sampai 200, `showIndonesian` bukan boolean, dan kunci yang tidak diizinkan.

**Validates: Requirements 6.1, 6.2, 6.15, 6.16, 8.7**

### Property 21: Outbox mengirim tepat sekali dan berurutan

*For any* urutan item dan urutan hasil pengiriman acak (2xx, 4xx, kegagalan jaringan, 5xx), `drain` SHALL mengirim item menurut urutan antre, menghapus item pada 2xx dan 4xx, mempertahankan item pada kegagalan jaringan dan 5xx, dan setelah semua pengiriman akhirnya berhasil, setiap item SHALL telah diterima tepat satu kali oleh penerima idempoten.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4**

### Property 22: Round trip cadangan

*For any* `AppData` valid (termasuk `flashReviews`, `dailyGoal`, dan `showIndonesian`), `parseBackup(JSON.stringify(makeBackup(data)))` SHALL menghasilkan data yang sama dengan `normalizeData(data)`, dan cadangan lama tanpa bidang baru SHALL dimuat dengan nilai bawaan `dailyGoal = 10`, `showIndonesian = false`, dan `flashReviews = {}`.

**Validates: Requirements 8.12**

## Error Handling

| Situasi | Penanganan |
|---|---|
| Impor Domain_Chunk gagal (offline, chunk hilang) | `loadDomain` menolak dan menghapus entri promise. `useQuestions` mengembalikan `status: 'error'`. Halaman menampilkan `ErrorState` (`role="alert"`) dengan "Coba lagi". Bila galat berupa MIME salah atau `SyntaxError` akibat `index.html`, pesan menyarankan "Muat ulang halaman". |
| Chunk lama hilang setelah deploy | Nginx menjawab 404 untuk `/assets/*` yang tidak ada, sehingga galat jelas. Sesi aktif tersimpan di `localStorage`, jadi muat ulang aman. |
| Sesi aktif dipulihkan saat soal masih dimuat | `PracticeSession` dan `ExamRun` menampilkan `LoadingState` dan tidak memanggil `Navigate`. Pengalihan ke `/practice` hanya terjadi bila pemuatan selesai dan hasilnya kosong. Timer ujian memakai `deadline` absolut. |
| Terjemahan tidak ada atau berkas gagal dimuat | `localize` jatuh ke Inggris per bidang. Label "Terjemahan belum tersedia" tampil bila entri tidak ada. Galat berkas menampilkan pesan dan "Coba lagi" tanpa menghalangi review. |
| Data Comparison_Card gagal dimuat | `ComparisonLink` tidak ditampilkan, review lain tetap utuh. |
| Pengiriman jawaban, flashcard, atau pengaturan gagal | Item masuk Outbox. Drain berjalan saat login, peristiwa `online`, dan `syncWithDatabase`. Respons 4xx membuang item dengan peringatan. |
| `localStorage` penuh atau tidak tersedia | `saveData` dan Outbox menelan galat dan tetap berjalan di memori seperti perilaku saat ini. |
| `ts` tidak valid atau di masa depan jauh | Server menjawab 400. Klien mengabaikan record dengan `ts` lebih dari 5 menit di depan untuk hitungan harian. |
| `PATCH /api/user/settings` tidak valid | 400 dengan pesan kunci atau nilai yang salah. Klien menampilkan pesan dan mempertahankan nilai lama. |
| `qid` tidak ada di Question_Index (soal dihapus dari bank) | Diabaikan oleh Weakness_Map, jadwal SRS, dan Mistake_Bank. |
| Konflik dua perangkat | Penggabungan union idempoten pada `answers` dan `flashReviews`. Pengaturan bertipe last-write-wins per kunci. |
| Zona waktu berubah | Hari lokal dihitung ulang dari `ts` dengan zona saat ini. Streak dan jadwal dapat bergeser, sesuai asumsi A4. |
| Riwayat lama membuat banyak soal langsung jatuh tempo | Jumlah jatuh tempo ditampilkan penuh, sesi dibatasi 20 soal dengan keterlambatan terbesar lebih dulu. |
| Validator gagal | Pesan menyebut berkas, `id`, dan bidang, lalu keluar dengan kode 1. Pesan untuk indeks usang menyarankan `npm run gen:index`. |

## Testing Strategy

Pendekatan ganda: unit test untuk contoh konkret, tepi, dan titik integrasi; property test untuk sifat universal. Keduanya saling melengkapi.

### Pustaka dan konfigurasi

- Frontend dan skrip: `vitest` dengan `fast-check` (sudah terpasang). Berkas tes berada di `src/lib/__tests__`, `src/__tests__`, dan `scripts/lib/__tests__`, mengikuti konvensi yang ada (`*.property.test.ts` untuk properti).
- Backend: `vitest`, `supertest`, dan PostgreSQL uji yang sudah ada di `backend/test/helpers/db.js`. Fungsi gabung murni di `services/progress.js` diuji tanpa basis data.
- Setiap property test menjalankan sedikitnya 100 iterasi (`fc.assert(..., { numRuns: 100 })`) dan diimplementasikan sebagai SATU test per properti.
- Setiap test diberi komentar penanda dengan format **Feature: clf02-learning-features, Property {nomor}: {teks properti}**.
- Properti waktu menerima `tz` eksplisit dan memakai generator zona dari daftar tetap (`UTC`, `Asia/Jakarta`, `America/New_York`, `Europe/London`, `Australia/Lord_Howe`, `Pacific/Auckland`, `Asia/Kolkata`). Tidak ada test yang membaca jam sistem.

### Cakupan properti

| Properti | Berkas tes |
|---|---|
| 1, 2, 3 | `src/lib/__tests__/questionService.property.test.ts`, `scripts/lib/__tests__/index.property.test.ts` |
| 4, 5, 6 | `src/lib/__tests__/weakness.property.test.ts` |
| 7, 8, 9 | `src/lib/__tests__/srs.property.test.ts` |
| 10, 11 | `src/lib/__tests__/flashcards.property.test.ts` |
| 12, 13, 14 | `src/lib/__tests__/dates.property.test.ts`, `goal.property.test.ts` |
| 15 | `src/lib/__tests__/localize.property.test.ts` |
| 16 | `scripts/lib/__tests__/translation.property.test.ts` |
| 17, 18 | `scripts/lib/__tests__/comparison.property.test.ts`, `src/lib/__tests__/comparisonService.property.test.ts` |
| 19, 20 | `backend/test/mergeRecords.property.test.js` dan `src/lib/__tests__/mergeRecords.property.test.ts` |
| 21 | `src/lib/__tests__/outbox.property.test.ts` |
| 22 | `src/lib/__tests__/storage.property.test.ts` |

### Unit dan integrasi

- **Komponen** (`@testing-library/react`): keadaan pemuatan, galat, dan coba lagi tiap halaman; tidak ada pengalihan saat memuat `PracticeSession`; tombol "Latih area terlemah" nonaktif tanpa data; tab Mistake Bank; toggle terjemahan dan label fallback; balik kartu dengan Spasi dan klik; tombol "Tahu" dan "Belum tahu" menyimpan satu `FlashRecord`; pengubah target menolak 201 dan 1,5; tautan perbandingan hadir hanya untuk soal terkait.
- **Konteks**: Guest tidak memanggil API; login dengan `fetch` gagal memasukkan item ke Outbox; `syncWithDatabase` menggabungkan Outbox sehingga jawaban offline tidak hilang; logout dan reset menghapus Outbox.
- **Backend**: `answers/batch` dengan record duplikat tidak menambah `times_wrong`; `PATCH /settings` mempertahankan kunci lain; `/sync` tanpa `settings` atau `confusing` mempertahankan nilai tersimpan; `flash/batch` idempoten dan menolak 201 record; `full-state` memuat `flashReviews`; `reset` menghapus `flash_reviews`.
- **Regresi**: tes yang ada (`reviewPanel.test.tsx`, `exploration/helpers.tsx`, tes backend) disesuaikan agar memakai `loadAllQuestions()` dan tetap lulus.

### Pemeriksaan data dan build

- `npm run validate` harus tetap keluar 0 dan kini mencakup Question_Index, cakupan dan isi terjemahan, serta Comparison_Card.
- `npm run build` diikuti `npm run check:bundle` memverifikasi Main_Chunk paling besar 460.800 byte mentah dan 143.360 byte gzip, empat Domain_Chunk terpisah, dan tidak ada teks soal di Main_Chunk (pencarian string `explanation` dari satu soal contoh).
- `npm run lint` dan `npm test` harus bersih. Pemeriksaan tautan (`npm run check:links`) bersifat opsional dan manual.

### Verifikasi manual terpandu

Bagian ini dikerjakan oleh pengembang, bukan agen: membuka aplikasi di ponsel untuk flashcard dan gestur, serta pengecekan visual toggle terjemahan di mode gelap. Bagian ini tidak menjadi tugas kode.
