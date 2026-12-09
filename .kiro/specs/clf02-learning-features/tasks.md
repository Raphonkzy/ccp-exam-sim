# Implementation Plan: clf02-learning-features

## Overview

Urutan kerja: pemuatan lazy bank soal dikerjakan lebih dulu (tugas 1 sampai 5), karena semua fitur lain membaca soal lewat layanan soal asinkron. Setelah itu fondasi data dan sinkronisasi (6), target harian dan streak (7), spaced repetition (8), peta kelemahan (9), infrastruktur terjemahan (11), 20 batch terjemahan (12 sampai 15), kartu perbandingan (18 dan 19), dan flashcard (20).

Konvensi: bahasa implementasi TypeScript untuk frontend dan skrip, JavaScript (ESM) untuk backend. Konten data (terjemahan dan kartu perbandingan) dibagi menjadi batch yang dapat ditinjau terpisah lewat `git diff`. `npm run validate` harus tetap keluar dengan kode 0 setelah setiap tugas.

## Tasks

- [x] 1. Fondasi pemuatan lazy: pagar ukuran bundel dan Question_Index
  - [x] 1.1 Buat pagar ukuran bundel
    - Buat `scripts/lib/bundle.ts` (fungsi murni `evaluateBundle(sizes, limits)`) dan `scripts/check-bundle.ts` yang membaca `dist/index.html` untuk menentukan Main_Chunk, mencetak ukuran mentah dan gzip Main_Chunk serta tiap chunk di `dist/assets`, dan keluar dengan kode 1 bila Main_Chunk melebihi 460.800 byte mentah atau 143.360 byte gzip
    - Tambah script `check:bundle` di `package.json`
    - Jalankan `npm run build` pada kode saat ini dan catat baseline (2.264.777 byte mentah) di komentar kepala `scripts/check-bundle.ts`
    - _Requirements: 7.1, 7.20_
  - [x] 1.2 Buat Question_Index hasil generasi
    - Buat `scripts/lib/index.ts` (`buildIndex(bank)`), `scripts/gen-index.ts` yang menulis `src/data/questionIndex.json` (format tuple `[id, taskStatement, type, difficulty]`), dan script `gen:index` di `package.json`
    - Buat `src/lib/questionIndex.ts` berisi `questionIndex`, `indexById`, `taskStatementOf`, `domainOf`, dan `indexCounts` (total, per domain, per Task_Statement)
    - Tambah pemeriksaan di `scripts/validate.ts` yang gagal bila indeks tidak sama dengan proyeksi bank soal dan menyarankan `npm run gen:index`
    - Jalankan `npm run gen:index` dan pastikan `npm run validate` keluar 0
    - _Requirements: 7.9, 7.10_
  - [ ]* 1.3 Tulis property test untuk Question_Index
    - **Property 3: Question_Index sama dengan proyeksi bank soal**
    - **Validates: Requirements 7.9, 7.10**

- [x] 2. Question_Service asinkron
  - [x] 2.1 Tulis ulang `src/lib/questionService.ts`
    - Ganti `import.meta.glob(..., { eager: true })` dengan glob lazy; sediakan `loadDomain`, `loadAllQuestions`, `loadQuestionsByIds`, `getQuestion` (Promise), `getQuestionSync`, dan `prefetchAll`
    - Cache hasil per domain dan satu promise berjalan per domain; hapus entri promise saat gagal agar dapat dicoba ulang
    - Hapus ekspor `allQuestions` dan `allTags`; ganti `allTags` dengan fungsi `tagsOf(questions)`
    - Ubah `localize(q, lang?, entry?)` agar menerima `TranslationEntry` opsional dengan fallback per bidang dan flag `translated` dan `missingTranslation`; perilaku tanpa `entry` tidak berubah
    - Pastikan `loadAllQuestions` mempertahankan urutan domain 1 sampai 4
    - _Requirements: 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8_
  - [ ]* 2.2 Tulis property test untuk kesetaraan pemuat dan bank soal
    - **Property 1: Pemuat lazy setara dengan bank soal**
    - **Validates: Requirements 7.3, 7.4, 7.5**
  - [ ]* 2.3 Tulis property test untuk semantik cache dan kegagalan pemuat
    - **Property 2: Semantik cache dan kegagalan pemuat**
    - **Validates: Requirements 7.6, 7.7, 7.8**
  - [x] 2.4 Buat hook `useQuestions` dan komponen status pemuatan
    - Buat `src/hooks/useQuestions.ts` dengan sumber `{ domains }`, `'all'`, atau `{ ids }`, mengembalikan `{ status, questions, error, retry }` dan mengabaikan hasil setelah unmount
    - Buat `src/components/LoadState.tsx` berisi `LoadingState` (`role="status"`) dan `ErrorState` (`role="alert"`, tombol "Coba lagi", dan tombol "Muat ulang halaman" untuk galat chunk usang)
    - Tambah kunci i18n terkait di `src/i18n/en.ts`
    - _Requirements: 7.12, 7.13, 7.18_

- [x] 3. Migrasi seluruh konsumen soal ke akses asinkron
  - [x] 3.1 Ubah `stats.ts`, Dashboard, dan AuthModal agar memakai Question_Index
    - `latestWrongIds`, `domainAccuracy`, dan `overall` memakai `indexById` dan `domainOf` tanpa memuat soal
    - Teks jumlah soal di Dashboard dan AuthModal memakai `indexCounts.total`
    - _Requirements: 7.9, 7.11_
  - [x] 3.2 Ubah PracticeSetup dan ExamIntro
    - PracticeSetup memakai `useQuestions` untuk kumpulan soal dan menampilkan `LoadingState` atau `ErrorState`
    - ExamIntro memanggil `loadAllQuestions()` saat "Mulai ujian" (tombol menampilkan keadaan memuat) lalu `buildExam(bank)`
    - _Requirements: 7.11, 7.12, 7.13, 7.15_
  - [x] 3.3 Ubah PracticeSession, ExamRun, Results, dan MistakeBank
    - Muat soal dari `questionIds` dengan `useQuestions({ ids })`; jangan memanggil `Navigate` selama `status` masih `loading`, pengalihan ke `/practice` hanya bila pemuatan selesai dan hasilnya kosong
    - `deadline` ujian tetap timestamp absolut sehingga waktu pemuatan memakai waktu ujian
    - _Requirements: 7.11, 7.12, 7.13, 7.14_
  - [x] 3.4 Ubah Browse, DevReview, dan DevDashboard
    - Browse dan DevReview memakai `useQuestions('all')` dengan keadaan pemuatan; daftar tag dihitung lewat `tagsOf`
    - DevDashboard mengganti `allQuestions.find` dengan peta `id` ke soal dari `useQuestions('all')`
    - _Requirements: 7.11, 7.12, 7.13_
  - [x] 3.5 Sesuaikan tes yang ada
    - Ubah `src/__tests__/reviewPanel.test.tsx` dan `src/__tests__/exploration/helpers.tsx` agar memuat soal lewat `await loadAllQuestions()` di `beforeAll`
    - Jalankan seluruh tes frontend dan pastikan lulus
    - _Requirements: 7.4, 7.11_
  - [ ]* 3.6 Tulis tes komponen untuk keadaan pemuatan, galat, dan coba lagi
    - Uji PracticeSession: tidak ada pengalihan saat memuat, `role="status"` tampil, galat menampilkan `role="alert"`, tombol "Coba lagi" memuat ulang dan sesi dilanjutkan dengan jawaban yang tersimpan
    - Uji ExamIntro dan Browse untuk keadaan yang sama
    - _Requirements: 7.12, 7.13, 7.14_

- [x] 4. Pemecahan rute, prefetch, dan pagar bundel
  - [x] 4.1 Pecah rute dengan `React.lazy`
    - Di `src/App.tsx`, muat `DevDashboard` dan `DevReview` dengan `React.lazy` dan bungkus `Routes` dengan `Suspense` yang menampilkan `LoadingState`
    - _Requirements: 7.16_
  - [x] 4.2 Tambah prefetch idle dan klasifikasi galat chunk
    - Di `src/main.tsx`, panggil `prefetchAll()` lewat `requestIdleCallback` (fallback `setTimeout`) setelah render pertama, kecuali `navigator.connection?.saveData === true`
    - Di `questionService.ts`, ubah galat impor dengan pesan MIME atau `SyntaxError` menjadi `ChunkLoadError` agar `ErrorState` menampilkan "Muat ulang halaman"
    - _Requirements: 7.17, 7.18_
  - [x] 4.3 Perbaiki konfigurasi Nginx untuk aset hilang
    - Di `docker/frontend/nginx.conf` tambah `location /assets/ { try_files $uri =404; }` sebelum fallback SPA
    - _Requirements: 7.19_
  - [x] 4.4 Ukur dan penuhi anggaran bundel
    - Jalankan `npm run build` lalu `npm run check:bundle`; bila Main_Chunk melebihi 460.800 byte, pecah rute tambahan dengan `React.lazy` (urutan: `History`, `Settings`, `Results`, `Browse`) sampai lulus
    - Pastikan ada empat Domain_Chunk terpisah dan tidak ada teks `explanation` dari soal contoh di Main_Chunk
    - Catat ukuran akhir Main_Chunk dan tiap Domain_Chunk di komentar `scripts/check-bundle.ts`
    - _Requirements: 7.1, 7.2, 7.20_
  - [ ]* 4.5 Tulis unit test untuk prefetch dan klasifikasi galat chunk
    - Uji bahwa prefetch tidak berjalan saat `saveData` bernilai true, berjalan sekali per domain, dan galat MIME dipetakan ke `ChunkLoadError`
    - _Requirements: 7.17, 7.18_

- [x] 5. Checkpoint 1: pemuatan lazy selesai
  - Ensure all tests pass, ask the user if questions arise.
  - Jalankan `npm test`, `npm run lint`, `npm run build`, `npm run check:bundle`, dan `npm run validate`.

- [x] 6. Fondasi data dan sinkronisasi (Requirement 8)
  - [x] 6.1 Perluas tipe dan normalisasi data
    - Di `src/types/progress.ts` tambah `FlashRecord`, `AppData.flashReviews`, dan `Settings.dailyGoal` serta `Settings.showIndonesian`
    - Di `src/lib/storage.ts` perbarui `defaultData` dan `normalizeData` (nilai bawaan `dailyGoal = 10`, `showIndonesian = false`, `flashReviews = {}`; tolak `dailyGoal` di luar bilangan bulat 0 sampai 200); `makeBackup` dan `parseBackup` ikut menyertakan bidang baru
    - _Requirements: 6.1, 8.12_
  - [ ]* 6.2 Tulis property test untuk round trip cadangan
    - **Property 22: Round trip cadangan**
    - **Validates: Requirements 8.12**
  - [x] 6.3 Buat fungsi gabung murni di backend dan frontend
    - Di `backend/src/services/progress.js` tambah `recordKey`, `mergeAnswerRecords` (mengembalikan `{ merged, added }`), `mergeFlashRecords`, `mergeSettings`, dan `validateSettingsPatch` (allowlist `theme`, `palette`, `dailyGoal`, `showIndonesian`)
    - Buat `src/lib/mergeRecords.ts` dengan `recordKey`, `mergeAnswerRecords`, dan `mergeFlashRecords` yang berperilaku identik
    - _Requirements: 8.5, 8.6, 8.7, 8.14_
  - [ ]* 6.4 Tulis property test untuk penggabungan catatan
    - **Property 19: Penggabungan catatan bersifat idempoten dan komutatif**
    - **Validates: Requirements 8.5, 8.6, 8.14**
  - [ ]* 6.5 Tulis property test untuk penggabungan dan validasi pengaturan
    - **Property 20: Penggabungan dan validasi pengaturan**
    - **Validates: Requirements 6.1, 6.2, 6.15, 6.16, 8.7**
  - [x] 6.6 Ubah route backend dan skema
    - `backend/src/db/pool.js` `initDb` dan `docker/postgres/init.sql`: `ALTER TABLE user_progress ADD COLUMN IF NOT EXISTS flash_reviews JSONB NOT NULL DEFAULT '{}'`
    - `routes/user.js`: `POST /answers/batch` dan `POST /answer` memakai `SELECT ... FOR UPDATE`, `mergeAnswerRecords`, dan `times_wrong = countWrong(merged)`; validasi `ts` (bilangan bulat positif, paling jauh 24 jam di depan, selain itu 400); respons `{ ok, count, added }`
    - Tambah `PATCH /api/user/settings` dan `POST /api/user/flash/batch` (maksimum 200, satu transaksi, idempoten)
    - `POST /sync`: `settings` dan `confusing` hanya diubah bila ada di body (`settings` digabung), dan `flashReviews` digabung bila ada; `GET /full-state` mengembalikan `progress.flashReviews`
    - _Requirements: 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11, 8.13_
  - [ ]* 6.7 Tulis tes integrasi backend
    - Duplikat pada `answers/batch` tidak menambah `times_wrong`; `PATCH /settings` mempertahankan kunci lain dan menolak `dailyGoal` 201 dan 1,5; `/sync` tanpa `settings` atau `confusing` mempertahankan nilainya; `flash/batch` idempoten dan menolak 201 catatan; `full-state` memuat `flashReviews`; `DELETE /reset` menghapusnya
    - _Requirements: 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.13_
  - [x] 6.8 Buat Outbox di frontend
    - Buat `src/lib/outbox.ts` dengan `enqueue`, `drain`, dan `pending` per pengguna (`clf02:outbox:<userId>`); item bertipe `answers`, `flash`, atau `settings` (patch digabung); hapus item pada 2xx dan 4xx, pertahankan pada galat jaringan dan 5xx
    - _Requirements: 8.1, 8.3, 8.4_
  - [ ]* 6.9 Tulis property test untuk Outbox
    - **Property 21: Outbox mengirim tepat sekali dan berurutan**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4**
  - [x] 6.10 Integrasikan ke `AppContext`
    - `recordAnswersBatch` memasukkan ke Outbox saat pengiriman gagal; `setSettings` dan `toggleConfusing` memakai `PATCH /api/user/settings` dan `POST /api/user/sync` dengan `confusing` saja
    - Tambah `recordFlashReview(qid, knew)` yang mengirim ke `POST /api/user/flash/batch`, dan ekspos lewat `appCtx.ts` dan `useApp.ts`
    - `syncWithDatabase`: drain Outbox, ambil `full-state`, gabungkan `answers` dan `flashReviews` server dengan sisa Outbox lewat fungsi gabung; dengarkan peristiwa `online` untuk drain
    - `migrateGuestData` mengirim `flashReviews` dan pengaturan; logout dan `resetData` menghapus Outbox
    - _Requirements: 5.14, 5.15, 6.15, 8.1, 8.2, 8.3, 8.11, 8.13_
  - [ ]* 6.11 Tulis tes konteks
    - Guest tidak memanggil API; kegagalan `fetch` memasukkan item ke Outbox; `syncWithDatabase` menggabungkan Outbox sehingga jawaban offline tidak hilang; logout dan reset menghapus Outbox
    - _Requirements: 8.1, 8.2, 8.13_

- [x] 7. Target harian dan streak (Requirement 6)
  - [x] 7.1 Buat `src/lib/dates.ts`
    - `localDay(ts, tz?)` memakai `Intl.DateTimeFormat` dengan `timeZone` opsional dan mengubah tanggal kalender menjadi bilangan hari; `addDays`; `dayToYmd`
    - _Requirements: 6.11, 6.12_
  - [ ]* 7.2 Tulis property test untuk aritmetika hari lokal
    - **Property 12: Aritmetika hari lokal**
    - **Validates: Requirements 6.11, 6.12**
  - [x] 7.3 Buat `src/lib/goal.ts` dan ganti `computeStreak` lama
    - `answersPerDay`, `dayMet`, `computeStreak(data, goal, now, tz?)`, dan `todayProgress`; hapus `dayKey` dan `computeStreak` lama di `stats.ts`
    - _Requirements: 6.3, 6.4, 6.6, 6.7, 6.8, 6.9, 6.10, 6.17_
  - [ ]* 7.4 Tulis property test untuk jumlah jawaban harian
    - **Property 13: Jumlah jawaban harian dan pemenuhan target**
    - **Validates: Requirements 6.3, 6.4, 6.6, 6.7**
  - [ ]* 7.5 Tulis property test untuk streak
    - **Property 14: Streak sesuai acuan kalender**
    - **Validates: Requirements 6.8, 6.9, 6.10, 6.13, 6.14, 6.17**
  - [x] 7.6 Tampilkan target harian di UI
    - Buat `src/components/DailyGoalCard.tsx` (bilah kemajuan hari ini, streak, sisa jawaban, pengubah target dengan validasi 0 sampai 200 bilangan bulat, catatan berlaku surut) dan pasang di Dashboard menggantikan kartu streak lama
    - Tambah tab "Study" di `Settings.tsx` untuk Daily_Goal; simpan lewat `setSettings({ dailyGoal })`
    - Tambah kunci i18n terkait
    - _Requirements: 6.1, 6.2, 6.5, 6.13, 6.15_
  - [ ]* 7.7 Tulis tes komponen untuk DailyGoalCard
    - Nilai 201 dan 1,5 ditolak dengan pesan; kemajuan 0 dari target saat belum ada jawaban; perubahan target menampilkan catatan surut
    - _Requirements: 6.2, 6.13, 6.17_

- [x] 8. Spaced repetition dan integrasi Mistake Bank (Requirement 2)
  - [x] 8.1 Buat `src/lib/srs.ts`
    - `INTERVALS_DAYS = [1, 3, 7, 21]`, `replay(events, tz?)`, `questionSchedule(data, now, tz?)` (mengabaikan `qid` di luar Question_Index), `flashSchedule(data, now, tz?)`, dan `dueItems(schedule, now, tz?)` yang mengurutkan keterlambatan terbesar lebih dulu
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.16_
  - [ ]* 8.2 Tulis property test untuk transisi SRS
    - **Property 7: Transisi SRS mengikuti model acuan**
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.9**
  - [ ]* 8.3 Tulis property test untuk determinisme dan konvergensi jadwal
    - **Property 8: Jadwal deterministik dan konvergen**
    - **Validates: Requirements 2.8, 2.15, 2.17**
  - [x] 8.4 Buat `src/lib/reviewSession.ts`
    - `startSession(ids, { setActivePractice, navigate })` yang membuat `ActivePractice` baru (`newId`, `selections: {}`, `checked: []`, `index: 0`) dan menavigasi ke `/practice/run`; `selectReviewIds(items, max = 20)`
    - _Requirements: 2.11_
  - [ ]* 8.5 Tulis property test untuk pemilihan soal jatuh tempo
    - **Property 9: Pemilihan soal jatuh tempo dan urutan sesi review**
    - **Validates: Requirements 2.10, 2.11**
  - [x] 8.6 Integrasikan ke Mistake Bank dan Dashboard
    - `MistakeBank.tsx`: dua tab "Perlu diulang" (SRS_Step, Due_Day, hari terlambat) dan "Semua kesalahan" (perilaku `latestWrongIds`), satu `ReviewItem` dan satu `startSession`
    - Buat `src/components/DueReviewCard.tsx` (jumlah jatuh tempo, "Review sekarang", tanggal jatuh tempo terdekat saat kosong) dan pasang di Dashboard; berfungsi untuk Guest
    - Tambah kunci i18n terkait
    - _Requirements: 2.10, 2.11, 2.12, 2.13, 2.14, 2.18, 2.19, 2.20_
  - [ ]* 8.7 Tulis tes komponen untuk review jatuh tempo
    - Tombol nonaktif saat tidak ada soal jatuh tempo; riwayat lama menghasilkan soal terlambat; tab Mistake Bank menampilkan soal terjadwal yang jawaban terakhirnya benar
    - _Requirements: 2.12, 2.13, 2.16_

- [x] 9. Peta kelemahan (Requirement 1)
  - [x] 9.1 Buat `src/lib/weakness.ts`
    - `MIN_ATTEMPTS = 5`, `WEAK_PCT = 70`, `taskStatementStats(data)` (19 area dengan judul dari `blueprint.json`), `domainStats(data)`, `weakest(stats)`, `sortAreas(stats)`, dan `pickPracticeSet(questions, data, n, rng)`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.14_
  - [ ]* 9.2 Tulis property test untuk agregasi akurasi
    - **Property 4: Agregasi akurasi konsisten**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.7, 1.14**
  - [ ]* 9.3 Tulis property test untuk status dan urutan area
    - **Property 5: Status area, urutan, dan area terlemah**
    - **Validates: Requirements 1.5, 1.6, 1.8, 1.9, 1.11**
  - [ ]* 9.4 Tulis property test untuk pemilih soal latihan
    - **Property 6: Pemilih soal latihan**
    - **Validates: Requirements 1.10, 1.12**
  - [x] 9.5 Buat halaman dan kartu peta kelemahan
    - `src/pages/WeaknessMap.tsx` di rute `/weakness` (lazy): tabel 19 baris dan 4 domain dengan jumlah sampel, status, tombol latihan per baris, tombol "Latih area terlemah" (nonaktif dengan pesan Min_Attempts bila tidak ada area bersampel cukup), keadaan pemuatan dan galat saat memuat soal domain
    - `src/components/WeakestAreaCard.tsx` di Dashboard dan tautan "Weakness" di `Layout.tsx` (desktop dan mobile)
    - Tambah kunci i18n terkait
    - _Requirements: 1.1, 1.9, 1.11, 1.12, 1.13, 1.15_
  - [ ]* 9.6 Tulis tes komponen untuk WeaknessMap
    - Data kosong menampilkan 19 baris "data belum cukup" tanpa 0 persen; tombol nonaktif tanpa sampel cukup; tombol membuat `activePractice` 10 soal dari Task_Statement terlemah; Guest tidak memanggil `fetch`
    - _Requirements: 1.11, 1.13, 1.14_

- [x] 10. Checkpoint 2: data, target harian, SRS, dan peta kelemahan selesai
  - Ensure all tests pass, ask the user if questions arise.
  - Jalankan `npm test`, `npm run lint`, tes backend, `npm run build`, `npm run check:bundle`, dan `npm run validate`.

- [x] 11. Infrastruktur penjelasan Bahasa Indonesia (Requirement 3)
  - [x] 11.1 Longgarkan skema dan buat fungsi validasi terjemahan
    - Di `src/types/question.ts` jadikan `question` dan `options` pada `translationEntrySchema` opsional
    - Buat `scripts/lib/translation.ts` dengan `sourceHash(q)` (12 karakter hex pertama SHA-256 dari `src/lib/hash.ts` atas JSON kanonis `explanation`, `optionExplanations`, `keyConcept`) dan `checkTranslationEntry(q, entry, glossary)` yang mengembalikan daftar pesan galat
    - Buat `src/data/translations/id/d1.json` sampai `d4.json` berisi `{}` dan `complete.json` berisi `{ "domains": [] }`
    - _Requirements: 3.10, 3.11, 3.13, 3.14, 3.15, 3.16, 3.17_
  - [ ]* 11.2 Tulis property test untuk Validator terjemahan
    - **Property 16: Validator terjemahan mendeteksi setiap pelanggaran**
    - **Validates: Requirements 3.12, 3.13, 3.14, 3.15, 3.16, 3.17**
  - [x] 11.3 Susun glosarium istilah yang tetap Inggris
    - Buat `scripts/suggest-glossary.ts` yang mengekstrak kandidat dari `tags` bank soal dan kata berawalan huruf kapital seperti `Amazon ...`, `AWS ...` dari teks Inggris, lalu tulis `src/data/translations/id/glossary.json` (nama layanan dan istilah teknis seperti Region, Availability Zone, Shared Responsibility Model, Savings Plans) setelah menyaring kandidat yang bukan istilah teknis
    - Tambah script `suggest:glossary` di `package.json`
    - _Requirements: 3.15_
  - [x] 11.4 Integrasikan ke `scripts/validate.ts`
    - Validasi setiap entri pada `d1.json` sampai `d4.json` (id ada, domain cocok berkas, `checkTranslationEntry`), wajibkan cakupan penuh hanya untuk domain yang tercantum di `complete.json`, dan tampilkan jumlah entri per domain di ringkasan
    - _Requirements: 3.12, 3.13, 3.14, 3.15, 3.16, 3.17, 3.20_
  - [x] 11.5 Buat `src/lib/translationService.ts`
    - `loadTranslations(domain)` (glob lazy, cache per domain, tidak menyimpan kegagalan), `getTranslationSync(id)`, dan hook `useTranslation(question)` yang mengembalikan `{ entry, status, retry }`; tidak memuat apa pun saat `showIndonesian` bernilai false
    - _Requirements: 3.4, 3.5, 3.8, 3.9_
  - [ ]* 11.6 Tulis property test untuk lokalisasi
    - **Property 15: Lokalisasi dengan fallback ke Inggris**
    - **Validates: Requirements 3.2, 3.6, 3.7**
  - [x] 11.7 Pasang tombol terjemahan di Review_Panel
    - Buat `src/components/TranslationToggle.tsx` ("Tampilkan dalam Bahasa Indonesia", `aria-pressed`) yang menyimpan `showIndonesian` lewat `setSettings`
    - `ReviewPanel.tsx` memakai `localize(q, 'id', entry)` untuk `explanation`, `optionExplanations`, dan `keyConcept`; teks soal dan opsi tetap Inggris; label "Terjemahan belum tersedia", keadaan memuat, dan galat dengan "Coba lagi"
    - Tambah kontrol nilai bawaan di tab "Study" pada `Settings.tsx` dan kunci i18n terkait
    - _Requirements: 3.1, 3.2, 3.3, 3.6, 3.7, 3.8, 3.9, 3.19_
  - [x] 11.8 Buat skrip alur kerja batch terjemahan
    - `scripts/translate-extract.ts <domain> <dari> <sampai>` menulis `scripts/out/translate/<batch>.source.json` berisi `id`, `explanation`, `optionExplanations`, `keyConcept`, dan istilah glosarium yang muncul
    - `scripts/translate-merge.ts <batch>.json` memvalidasi hasil terjemahan, menghitung `translatedFromVersion`, dan menggabungkannya ke `src/data/translations/id/dN.json` dengan kunci terurut; menolak batch yang gagal validasi
    - Tambah script `translate:extract` dan `translate:merge` di `package.json`
    - _Requirements: 3.10, 3.16, 3.18_
  - [ ]* 11.9 Tulis tes komponen untuk terjemahan
    - Toggle menyimpan pengaturan; saat nonaktif tidak ada impor berkas terjemahan; entri tidak ada menampilkan Inggris dan label; galat pemuatan menampilkan pesan dan "Coba lagi"
    - _Requirements: 3.3, 3.5, 3.6, 3.8_

- [x] 12. Terjemahan domain 1 (166 soal, 3 batch)
  - [x] 12.1 Batch T1: `d1-0001` sampai `d1-0055`
    - Jalankan `translate:extract`, terjemahkan `explanation`, `optionExplanations`, dan `keyConcept` ke Bahasa Indonesia yang jelas untuk pemula dengan istilah glosarium tetap Inggris, jalankan `translate:merge` dan `npm run validate`
    - _Requirements: 3.10, 3.18_
  - [x] 12.2 Batch T2: `d1-0056` sampai `d1-0110`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 12.3 Batch T3: `d1-0111` sampai `d1-0166`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_

- [x] 13. Terjemahan domain 2 (334 soal, 6 batch)
  - [x] 13.1 Batch T4: `d2-0001` sampai `d2-0056`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 13.2 Batch T5: `d2-0057` sampai `d2-0112`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 13.3 Batch T6: `d2-0113` sampai `d2-0168`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 13.4 Batch T7: `d2-0169` sampai `d2-0224`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 13.5 Batch T8: `d2-0225` sampai `d2-0280`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 13.6 Batch T9: `d2-0281` sampai `d2-0334`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_

- [x] 14. Terjemahan domain 3 (404 soal, 7 batch)
  - [x] 14.1 Batch T10: `d3-0001` sampai `d3-0058`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 14.2 Batch T11: `d3-0059` sampai `d3-0116`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 14.3 Batch T12: `d3-0117` sampai `d3-0174`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 14.4 Batch T13: `d3-0175` sampai `d3-0232`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 14.5 Batch T14: `d3-0233` sampai `d3-0290`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 14.6 Batch T15: `d3-0291` sampai `d3-0348`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 14.7 Batch T16: `d3-0349` sampai `d3-0404`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_

- [x] 15. Terjemahan domain 4 (238 soal, 4 batch)
  - [x] 15.1 Batch T17: `d4-0001` sampai `d4-0060`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 15.2 Batch T18: `d4-0061` sampai `d4-0120`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 15.3 Batch T19: `d4-0121` sampai `d4-0180`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_
  - [x] 15.4 Batch T20: `d4-0181` sampai `d4-0238`
    - Alur sama seperti T1
    - _Requirements: 3.10, 3.18_

- [x] 16. Checkpoint 3: seluruh batch terjemahan tergabung
  - Ensure all tests pass, ask the user if questions arise.
  - Jalankan `npm run validate` dan pastikan jumlah entri terjemahan per domain adalah 166, 334, 404, dan 238.

- [x] 17. Finalisasi cakupan terjemahan
  - Isi `src/data/translations/id/complete.json` dengan `{ "domains": [1, 2, 3, 4] }` sehingga Validator mewajibkan cakupan 1142 soal
  - Jalankan `npm run validate`, `npm run build`, dan `npm run check:bundle`; pastikan berkas terjemahan menjadi chunk terpisah per domain dan Main_Chunk tetap di bawah batas
  - _Requirements: 3.12, 3.18, 3.21_

- [x] 18. Kartu perbandingan layanan: infrastruktur (Requirement 4)
  - [x] 18.1 Buat skema, validator, dan berkas data kosong
    - `src/types/comparison.ts` berisi `comparisonCardSchema` sesuai desain; `scripts/lib/comparison.ts` berisi `checkComparisonCard(card, questionIds)` (host sumber AWS, dimensi lengkap untuk setiap layanan, `relatedQuestionIds` ada dan sedikitnya 3, format `verifiedAt`)
    - Buat `src/data/comparisons/monitoring-security.json`, `integration-storage-db.json`, dan `cost-support.json` berisi `[]`
    - Integrasikan ke `scripts/validate.ts` termasuk pemeriksaan id kartu unik dan keberadaan sepuluh kelompok wajib bila ketiga berkas sudah terisi
    - _Requirements: 4.2, 4.3, 4.4, 4.5, 4.6_
  - [ ]* 18.2 Tulis property test untuk Validator Comparison_Card
    - **Property 17: Validator Comparison_Card mendeteksi setiap pelanggaran**
    - **Validates: Requirements 4.3, 4.4, 4.5, 4.6**
  - [x] 18.3 Buat `src/lib/comparisonService.ts`
    - `loadComparisons()` (glob lazy, cache), `cardById(id)`, dan `cardsForQuestion(qid)` memakai indeks balik yang dibangun sekali; kegagalan tidak disimpan
    - _Requirements: 4.10, 4.11, 4.12, 4.13_
  - [ ]* 18.4 Tulis property test untuk indeks balik kartu
    - **Property 18: Indeks balik kartu perbandingan**
    - **Validates: Requirements 4.10, 4.11**
  - [x] 18.5 Buat halaman perbandingan
    - `src/pages/Compare.tsx` (daftar dengan pencarian nama layanan) dan `src/pages/CompareCard.tsx` (tabel dimensi, tips, kesalahan umum, tautan sumber, daftar soal terkait yang membuka soal di Browse atau sesi latihan satu soal) pada rute `/compare` dan `/compare/:id` (lazy); `:id` tidak dikenal menampilkan halaman tidak ditemukan dengan tautan ke `/compare`
    - Tautan "Compare" di `Layout.tsx` dan kunci i18n terkait
    - _Requirements: 4.7, 4.8, 4.9_
  - [x] 18.6 Pasang tautan di Review_Panel
    - Buat `src/components/ComparisonLink.tsx` dan pasang di bawah bagian `keyConcept` pada `ReviewPanel.tsx`: satu tautan per kartu yang cocok, tidak tampil bila tidak ada kartu, dan tidak menampilkan apa pun bila pemuatan gagal
    - _Requirements: 4.10, 4.11, 4.13_
  - [ ]* 18.7 Tulis tes komponen untuk halaman perbandingan dan tautan
    - Pencarian menyaring kartu; `:id` tidak dikenal menampilkan halaman tidak ditemukan; tautan hadir hanya untuk soal terkait; kegagalan pemuatan tidak merusak Review_Panel
    - _Requirements: 4.7, 4.9, 4.10, 4.11, 4.13_
  - [x] 18.8 Buat `scripts/suggest-related.ts`
    - Mengusulkan `relatedQuestionIds` per kartu dari kecocokan `tags`, `keyConcept`, dan nama layanan pada bank soal, untuk ditinjau manusia sebelum disalin ke data
    - _Requirements: 4.4_

- [x] 19. Konten kartu perbandingan (3 batch dan pemeriksaan tautan)
  - [x] 19.1 Batch 1: pemantauan dan keamanan
    - Isi `monitoring-security.json` dengan tiga kartu: CloudTrail vs CloudWatch vs Config; Security Groups vs Network ACLs; Shield vs WAF vs GuardDuty vs Inspector
    - Verifikasi setiap fakta terhadap dokumentasi resmi AWS, cantumkan `sources` dan `verifiedAt`, pilih sedikitnya 3 `relatedQuestionIds` dari keluaran `suggest-related.ts`, tulis dalam Bahasa Indonesia dengan nama layanan Inggris, lalu jalankan `npm run validate`
    - _Requirements: 4.1, 4.2, 4.14, 4.15_
  - [x] 19.2 Batch 2: integrasi, penyimpanan, dan basis data
    - Isi `integration-storage-db.json` dengan empat kartu: SQS vs SNS vs EventBridge; kelas penyimpanan S3; EBS vs EFS vs S3; RDS vs Aurora vs DynamoDB, dengan alur verifikasi yang sama seperti 19.1
    - _Requirements: 4.1, 4.2, 4.14, 4.15_
  - [x] 19.3 Batch 3: biaya dan dukungan
    - Isi `cost-support.json` dengan tiga kartu: Budgets vs Cost Explorer vs Cost and Usage Report vs Pricing Calculator; paket Support; Savings Plans vs Reserved Instances vs Spot Instances, dengan alur verifikasi yang sama seperti 19.1
    - _Requirements: 4.1, 4.2, 4.14, 4.15_
  - [x] 19.4 Buat pemeriksa tautan sumber
    - `scripts/check-links.ts` (script `check:links`) meminta setiap URL sumber Comparison_Card dan bank soal contoh, melaporkan kode status non-2xx tanpa menggagalkan `npm run validate`
    - _Requirements: 4.3_

- [x] 20. Flashcard dari keyConcept (Requirement 5)
  - [x] 20.1 Buat `src/lib/flashcards.ts`
    - `buildDeck(questions, data, filter, now, rng)` dengan filter domain atau Task_Statement, urutan kartu jatuh tempo, belum pernah dinilai, lalu lainnya (acak di dalam kelompok), dan `deckCounts` untuk jumlah kartu dan jatuh tempo per pilihan
    - _Requirements: 5.1, 5.2, 5.9_
  - [ ]* 20.2 Tulis property test untuk isolasi flashcard
    - **Property 10: Flashcard terisolasi dari jawaban**
    - **Validates: Requirements 5.6, 5.7, 5.8**
  - [ ]* 20.3 Tulis property test untuk deck flashcard
    - **Property 11: Urutan dan keanggotaan deck flashcard**
    - **Validates: Requirements 5.2, 5.9**
  - [x] 20.4 Buat komponen dan halaman flashcard
    - `src/components/Flashcard.tsx`: sisi depan teks soal, sisi belakang `keyConcept` (Indonesia bila `showIndonesian` dengan fallback), teks jawaban benar, dan tautan sumber; balik dengan ketukan atau Spasi; tombol "Tahu" dan "Belum tahu" berukuran sedikitnya 44 x 44 piksel; tanpa animasi bila `prefers-reduced-motion`
    - `src/pages/Flashcards.tsx` (pilihan domain atau Task_Statement dengan jumlah kartu dan jatuh tempo) dan `FlashcardRun.tsx` (satu kartu per waktu, `recordFlashReview`, ringkasan akhir, deck kosong) pada rute `/flashcards` dan `/flashcards/run` (lazy), tautan "Flashcards" di `Layout.tsx`, dan kunci i18n terkait
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.10, 5.11, 5.12, 5.13, 5.14_
  - [ ]* 20.5 Tulis tes komponen untuk flashcard
    - Balik dengan Spasi dan klik; "Tahu" dan "Belum tahu" menyimpan satu `FlashRecord` dan tidak membuat Answer_Record; deck kosong menampilkan pesan; ringkasan menghitung benar
    - _Requirements: 5.3, 5.5, 5.7, 5.10, 5.11_

- [x] 21. Perbarui dokumentasi README
  - Jelaskan fitur baru, perintah `gen:index`, `check:bundle`, `check:links`, `translate:extract`, `translate:merge`, `suggest:glossary`, dan alur batch terjemahan di `README.md`
  - _Requirements: 3.18, 7.20_

- [x] 22. Checkpoint akhir: seluruh fitur terpasang
  - Ensure all tests pass, ask the user if questions arise.
  - Jalankan `npm test`, `npm run lint`, tes backend, `npm run build`, `npm run check:bundle`, dan `npm run validate`; pastikan semuanya keluar dengan kode 0.

## Notes

- Tugas bertanda `*` bersifat opsional (tes) dan dapat dilewati untuk MVP yang lebih cepat. Tugas inti tidak pernah opsional.
- Setiap tugas merujuk requirement spesifik untuk ketertelusuran. Checkpoint menjaga validasi bertahap.
- Property test memvalidasi sifat universal pada `design.md`; unit test dan tes komponen memvalidasi contoh dan kasus tepi.
- Tugas 12 sampai 15 dapat dijalankan paralel antar domain, tetapi batch dalam satu domain harus berurutan karena menulis berkas `dN.json` yang sama.
- Penerjemahan dan verifikasi dokumentasi AWS pada tugas 12 sampai 15 dan 19 adalah pekerjaan konten yang perlu ditinjau manusia lewat `git diff` per batch.
- Pemeriksaan manual di ponsel (gestur flashcard, tampilan mode gelap) tidak termasuk tugas kode.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "2.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4"] },
    { "id": 4, "tasks": ["3.1", "3.2", "3.3", "3.4"] },
    { "id": 5, "tasks": ["3.5"] },
    { "id": 6, "tasks": ["3.6", "4.1", "4.2", "4.3"] },
    { "id": 7, "tasks": ["4.4", "4.5"] },
    { "id": 8, "tasks": ["5"] },
    { "id": 9, "tasks": ["6.1", "6.3"] },
    { "id": 10, "tasks": ["6.2", "6.4", "6.5", "6.6"] },
    { "id": 11, "tasks": ["6.7", "6.8"] },
    { "id": 12, "tasks": ["6.9", "6.10"] },
    { "id": 13, "tasks": ["6.11"] },
    { "id": 14, "tasks": ["7.1"] },
    { "id": 15, "tasks": ["7.2", "7.3"] },
    { "id": 16, "tasks": ["7.4", "7.5", "7.6"] },
    { "id": 17, "tasks": ["7.7", "8.1"] },
    { "id": 18, "tasks": ["8.2", "8.3", "8.4"] },
    { "id": 19, "tasks": ["8.5", "8.6"] },
    { "id": 20, "tasks": ["8.7", "9.1"] },
    { "id": 21, "tasks": ["9.2", "9.3", "9.4", "9.5"] },
    { "id": 22, "tasks": ["9.6"] },
    { "id": 23, "tasks": ["10"] },
    { "id": 24, "tasks": ["11.1"] },
    { "id": 25, "tasks": ["11.2", "11.3", "11.5"] },
    { "id": 26, "tasks": ["11.4", "11.6", "11.7", "11.8"] },
    { "id": 27, "tasks": ["11.9", "12.1", "13.1", "14.1", "15.1"] },
    { "id": 28, "tasks": ["12.2", "13.2", "14.2", "15.2"] },
    { "id": 29, "tasks": ["12.3", "13.3", "14.3", "15.3"] },
    { "id": 30, "tasks": ["13.4", "14.4", "15.4"] },
    { "id": 31, "tasks": ["13.5", "14.5"] },
    { "id": 32, "tasks": ["13.6", "14.6"] },
    { "id": 33, "tasks": ["14.7"] },
    { "id": 34, "tasks": ["16"] },
    { "id": 35, "tasks": ["17"] },
    { "id": 36, "tasks": ["18.1"] },
    { "id": 37, "tasks": ["18.2", "18.3", "18.8"] },
    { "id": 38, "tasks": ["18.4", "18.5"] },
    { "id": 39, "tasks": ["18.6", "19.1", "19.2", "19.3", "19.4"] },
    { "id": 40, "tasks": ["18.7", "20.1"] },
    { "id": 41, "tasks": ["20.2", "20.3", "20.4"] },
    { "id": 42, "tasks": ["20.5"] },
    { "id": 43, "tasks": ["21"] },
    { "id": 44, "tasks": ["22"] }
  ]
}
```
