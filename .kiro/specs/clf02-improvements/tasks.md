# Implementation Plan

## Overview

Urutan kerja bugfix: tes eksplorasi yang gagal, tes preservasi yang lulus, implementasi perbaikan, lalu tes regresi dan integrasi.

## Tasks

- [x] 1. Siapkan infrastruktur pengujian
  - [x] 1.1 Tambah script `"test": "vitest run"`, devDependencies `fast-check`, `jsdom`, `@testing-library/react`, dan konfigurasi `vitest` di root
    - _Requirements: 2.16_
  - [x] 1.2 Tambah `supertest` dan script `test` di `backend/package.json`, dengan helper koneksi PostgreSQL uji
    - _Requirements: 2.16_

- [x] 2. Tulis tes eksplorasi kondisi bug (harus gagal pada kode yang belum diperbaiki)
  - [x] 2.1 Tes eksplorasi backend: token ada di response `request-reset`, `POST /attempts` menimpa baris pengguna lain, login membedakan 404 dan 401, `/sync` dua kali menggandakan `times_wrong`, query gagal tanpa `try/catch`
    - Catat counterexample yang ditemukan
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.9_
  - [x] 2.2 Tes eksplorasi frontend: Practice All tidak membuka sesi baru, refresh menghapus sesi aktif pengguna login, 65 request per ujian, `deleteSession` menghapus catatan sesi lain, timer `ExamRun` tetap aktif setelah unmount
    - _Requirements: 1.6, 1.7, 1.8, 1.10, 1.11_

- [x] 3. Tulis tes preservasi (harus lulus pada kode yang belum diperbaiki)
  - [x] 3.1 Observasi perilaku `examBuilder` dan `scoring` pada kode lama dan tulis property test
    - **Property 8: Pembangun ujian dan penilaian tetap konsisten**
    - **Validates: Requirements 3.12**
  - [x] 3.2 Tes preservasi backend: `request-reset` email tak terdaftar, `reset-password` valid, login sukses dan cookie sesi, upsert attempt milik sendiri, `POST /answer`, migrasi guest lewat `/sync`, endpoint admin, ping visitor
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.8, 3.9, 3.14, 3.15_
  - [x] 3.3 Tes preservasi frontend: mode guest memakai `localStorage`, latihan dari Practice Setup dan Results, auto-submit setelah 1500 ms saat `ExamRun` ter-mount, penghapusan sesi menghapus baris attempt dan menyesuaikan `mistakes`
    - _Requirements: 3.6, 3.7, 3.10, 3.11_

- [x] 4. Checkpoint: pastikan tes eksplorasi gagal, tes preservasi lulus, dan tanyakan ke pengguna bila ada pertanyaan

- [x] 5. Perbaiki keamanan dan stabilitas backend (P0)
  - [x] 5.1 Buat `middleware/asyncHandler.js`, bungkus semua handler async di `routes/user.js` dan `routes/auth.js`, dan tambah global error middleware di `index.js`
    - _Requirements: 2.2_
  - [x] 5.2 Tulis property test untuk `asyncHandler`
    - **Property 1: Error handler async selalu diteruskan ke `next`**
    - **Validates: Requirements 2.2**
  - [x] 5.3 Buat `services/mailer.js` dengan `nodemailer`, ubah `request-reset` agar mengirim email dan hanya menyertakan token pada mode development atau `EXPOSE_RESET_TOKEN=true`, lalu perbarui `.env.example`
    - _Requirements: 2.1_
  - [x] 5.4 Tambah kondisi kepemilikan `WHERE exam_attempts.user_id = $2` pada `POST /attempts` dan balas `403` bila `id` milik pengguna lain
    - _Requirements: 2.3_
  - [x] 5.5 Pasang `express-rate-limit` pada `/api/auth/*` dan `/api/visitors/ping`, dan samakan respons gagal login menjadi `401 Invalid credentials`
    - _Requirements: 2.4, 2.5_
  - [x] 5.6 Tulis property test untuk respons gagal login
    - **Property 2: Kegagalan login tidak dapat dibedakan**
    - **Validates: Requirements 2.5**
  - [x] 5.7 Terapkan hardening HTTP: `express.json({ limit: '1mb' })`, `trust proxy`, header keamanan di Nginx, salt `hashIp` dari `IP_HASH_SALT`, dan `services/cleanup.js` untuk sesi dan token kedaluwarsa
    - _Requirements: 2.17, 2.18, 2.19_
  - [x] 5.8 Tulis property test untuk `hashIp`
    - **Property 7: Hash IP deterministik dan bergantung pada salt**
    - **Validates: Requirements 2.18, 3.14**

- [x] 6. Perbaiki sinkronisasi data backend (P1)
  - [x] 6.1 Tambah `withTransaction` di `db/pool.js` dan endpoint `POST /api/user/answers/batch`
    - _Requirements: 2.8_
  - [x] 6.2 Buat `services/progress.js` berisi `countWrong`, lalu ubah `POST /sync` agar menghitung `times_wrong` dari jawaban tersimpan
    - _Requirements: 2.9_
  - [x] 6.3 Tulis property test untuk idempotensi `times_wrong`
    - **Property 4: Perhitungan `times_wrong` idempoten**
    - **Validates: Requirements 2.9**
  - [x] 6.4 Ubah `DELETE /api/user/attempts/:id` agar hanya menghapus catatan `mode` sama dalam rentang waktu attempt dan mengurangi `mistakes` sesuai catatan salah yang dihapus
    - _Requirements: 2.10_

- [x] 7. Perbaiki bug fungsional frontend (P1)
  - [x] 7.1 Buat `lib/progress.ts` dengan `removeSessionAnswers` dan pakai di `deleteSession`
    - _Requirements: 2.10_
  - [x] 7.2 Tulis property test untuk `removeSessionAnswers`
    - **Property 5: Penghapusan sesi hanya menyentuh catatan sesi itu**
    - **Validates: Requirements 2.10, 3.10**
  - [x] 7.3 Buat `lib/activeSession.ts` (`saveActive`, `loadActive`, `clearActive`)
    - _Requirements: 2.7_
  - [x] 7.4 Tulis property test untuk round trip sesi aktif
    - **Property 3: Sesi aktif tersimpan dan dimuat kembali per pengguna**
    - **Validates: Requirements 2.7**
  - [x] 7.5 Ubah `AppContext.tsx`: pulihkan sesi aktif di `syncWithDatabase`, simpan saat berubah, dan kirim `recordAnswersBatch` dalam satu request ke `/api/user/answers/batch`
    - _Requirements: 2.7, 2.8_
  - [x] 7.6 Ubah tombol "Practice All" di `MistakeBank.tsx` agar memanggil `setActivePractice` lalu `navigate('/practice/run')`
    - _Requirements: 2.6_
  - [x] 7.7 Simpan ID timer auto-submit di `useRef` pada `ExamRun.tsx` dan bersihkan di cleanup `useEffect`
    - _Requirements: 2.11_

- [x] 8. Checkpoint: pastikan tes eksplorasi kini lulus, tes preservasi tetap lulus, dan tanyakan ke pengguna bila ada pertanyaan

- [x] 9. Perbaiki bank soal dan blueprint (P2)
  - [x] 9.1 Ubah `targets.typeSplit` di `blueprint.json` menjadi `single: 0.85`, `multiple: 0.15` dan tambah pemeriksaan jumlah 1.00 di `scripts/validate.ts`
    - _Requirements: 2.13_
  - [x] 9.2 Ekstrak aturan struktur opsi/jawaban dari `scripts/validate.ts` ke fungsi murni dan tulis property test
    - **Property 6: Validator struktur soal**
    - **Validates: Requirements 2.12**
  - [x] 9.3 Perbaiki soal `d1-0115`, `d1-0157`, `d3-0169`, `d3-0278`, `d4-0084`, dan `d4-0120` di `src/data/questions`
    - _Requirements: 2.12_
  - [x] 9.4 Buat `scripts/fix-questions.ts`, hapus atau tulis ulang soal duplikat dan near-duplicate (kemiripan >= 0.80), lalu seimbangkan tipe, kesulitan, dan task statement `1.3`, `3.7`, `3.8` hingga `npm run validate` keluar dengan kode 0
    - _Requirements: 2.14_
  - [x] 9.5 Tinjau ulang seluruh soal di `src/data/questions`: pastikan kunci jawaban dan fakta sesuai dokumentasi AWS resmi dan blueprint CLF-C02, lalu tulis ulang `explanation` agar menjelaskan mengapa jawaban benar itu benar, mengapa pilihan yang salah itu salah, dan mengapa tiap opsi lain tidak dipilih, dengan bahasa yang jelas untuk pemula
    - Jangan ubah ID soal; catat soal yang kunci jawabannya dikoreksi
    - _Requirements: 2.12, 2.14_

- [x] 10. Perbaiki kualitas kode dan cakupan tes (P3)
  - [x] 10.1 Pindahkan `useAuth`, `useApp`, `useCountdown` ke file terpisah, ganti `useRef(Date.now())` di `visitorTracker.ts`, rapikan `useMemo` di `DevDashboard.tsx`, dan perbarui semua impor
    - _Requirements: 2.15_
  - [x] 10.2 Tulis unit test untuk `scoring.ts`, `examBuilder.ts`, `storage.ts`, dan `similarity.ts`
    - _Requirements: 2.16_

- [x] 11. Checkpoint akhir: jalankan `npm test`, `npm run lint`, `npm run build`, `npm run validate`, dan tes backend; pastikan semua lulus dan tanyakan ke pengguna bila ada pertanyaan

## Notes

- Tugas dijalankan berurutan: tes eksplorasi dan preservasi lebih dulu, lalu perbaikan, lalu regresi.
- Tes backend memerlukan PostgreSQL dari `docker-compose.yml`.
- Nilai `single: 0.85` pada `typeSplit` adalah asumsi dan perlu dikonfirmasi saat tugas 9.1.
