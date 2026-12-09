# Rekomendasi Perbaikan & Roadmap Pengembangan (`clf02-practice`)

Dokumen ini merangkum temuan dari hasil analisis kode menyeluruh pada frontend, backend, infrastruktur Docker, dan bank soal, beserta langkah perbaikan yang disarankan berdasarkan tingkat prioritas.

---

## P0 — Kritis (Keamanan & Stabilitas Backend)

### 1. Hentikan Eksposur Token Reset Password di Response API
- **Lokasi**: `backend/src/routes/auth.js` (`POST /api/auth/request-reset`)
- **Masalah**: Endpoint mengembalikan token reset secara langsung di body JSON (`res.json({ ok: true, token })`). Jika aplikasi berjalan di internet publik, siapa pun yang mengetahui email akun (termasuk email admin) dapat mereset password akun tersebut tanpa akses email (*Account Takeover*).
- **Rekomendasi**:
  - Gunakan `nodemailer` (sudah terdaftar di `backend/package.json`) untuk mengirim tautan/token reset ke email pengguna.
  - Kembalikan token di response hanya jika `NODE_ENV === 'development'` atau flag lokal eksplisit aktif.

### 2. Tambahkan Error Handling (`try/catch`) di Seluruh Route Async Express 4
- **Lokasi**: `backend/src/routes/user.js` (`GET /attempts`, `POST /attempts`, `GET /bookmarks`, `DELETE /bookmarks/:questionId`, `GET /mistakes`, `POST /mistakes/:questionId`, `DELETE /mistakes/:questionId`, `DELETE /mistakes`, `GET /admin/stats`)
- **Masalah**: Proyek memakai Express `^4.21.1` yang tidak otomatis meneruskan error dari fungsi `async` ke error middleware. Query PostgreSQL yang gagal tanpa `try/catch` dapat memicu *unhandled promise rejection* dan menghentikan server.
- **Rekomendasi**:
  - Buat helper `asyncHandler(fn)` atau bungkus setiap handler dengan `try/catch` yang meneruskan error ke global error middleware (`app.use((err, req, res, next) => ...)`).

### 3. Tutup Celah IDOR pada `POST /api/user/attempts`
- **Lokasi**: `backend/src/routes/user.js`
- **Masalah**: Klausa `ON CONFLICT (id) DO UPDATE` pada `exam_attempts` memperbarui row berdasarkan `id` saja tanpa memeriksa kepemilikan `user_id`.
- **Rekomendasi**:
  - Tambahkan kondisi kepemilikan pada `DO UPDATE`, misalnya `WHERE exam_attempts.user_id = $2`, atau tolak/kembalikan `403` jika `id` sudah dimiliki oleh `user_id` lain.

### 4. Tambahkan Rate Limiting & Samakan Pesan Error Login
- **Lokasi**: `backend/src/index.js`, `backend/src/routes/auth.js`
- **Masalah**:
  - Endpoint `/api/auth/login`, `/api/auth/register`, dan `/api/auth/request-reset` belum memiliki pembatasan laju (*rate limiting*), sehingga rentan terhadap *brute-force*.
  - `/api/auth/login` membedakan status `404 USER_NOT_FOUND` dan `401 INVALID_PASSWORD`, yang memungkinkan enumerasi akun.
- **Rekomendasi**:
  - Pasang `express-rate-limit` pada rute `/api/auth/*` dan `/api/visitors/ping`.
  - Gunakan pesan dan status generik (`401 Invalid credentials`) saat email/username tidak ditemukan atau password salah.

---

## P1 — Tinggi (Bug Fungsional & Sinkronisasi Data)

### 5. Perbaiki Tombol "Practice All" di Mistake Bank
- **Lokasi**: `src/pages/MistakeBank.tsx` & `src/pages/PracticeSession.tsx`
- **Masalah**: `MistakeBank.tsx` memanggil `navigate('/practice/run', { state: { ids } })`, tetapi `PracticeSession.tsx` hanya membaca `data.activePractice` dan mengabaikan `location.state`. Akibatnya tombol tersebut me-redirect kembali ke `/practice` atau membuka sesi lama.
- **Rekomendasi**:
  - Ubah handler tombol di `MistakeBank.tsx` agar memanggil `setActivePractice({ id: newId(), questionIds: ids, selections: {}, checked: [], startedAt: Date.now(), index: 0 })` lalu `navigate('/practice/run')` (konsisten dengan pola di `src/pages/Results.tsx`).

### 6. Pertahankan Sesi Ujian/Latihan Aktif Saat Refresh untuk User Login
- **Lokasi**: `src/context/AppContext.tsx`
- **Masalah**: `saveData(data)` ke `localStorage` hanya dijalankan saat `!user`, dan `syncWithDatabase()` selalu mengatur ulang `activeExam: null` dan `activePractice: null`. Jika user yang sudah login me-refresh halaman di tengah ujian (`/exam/run`), timer dan jawaban sementara akan hilang.
- **Rekomendasi**:
  - Simpan `activeExam` dan `activePractice` secara terpisah di `localStorage` (di-key per `user.id`) atau sinkronkan ke tabel `user_progress` di PostgreSQL agar tetap tahan terhadap reload halaman.

### 7. Ganti Loop 65 Request di `recordAnswersBatch` Menjadi Satu Batch Endpoint
- **Lokasi**: `src/context/AppContext.tsx` (`recordAnswersBatch`), `backend/src/routes/user.js`
- **Masalah**: Saat menyelesaikan ujian 65 soal, `recordAnswersBatch` menembak 65 request `POST /api/user/answer` secara bersamaan di dalam loop `for`.
- **Rekomendasi**:
  - Tambahkan endpoint baru seperti `POST /api/user/answers/batch` di backend dan kirim seluruh array jawaban dalam 1 request transaksi database.

### 8. Perbaiki Idempotensi `mistakes` Saat `POST /api/user/sync`
- **Lokasi**: `backend/src/routes/user.js`
- **Masalah**: `POST /api/user/sync` melakukan `DO UPDATE SET times_wrong = mistakes.times_wrong + $3`. Jika sinkronisasi dipanggil ulang dengan data yang sama, jumlah `times_wrong` akan terhitung ganda.
- **Rekomendasi**:
  - Hitung ulang atau sinkronkan nilai `times_wrong` secara idempoten berdasarkan riwayat `answers` yang tersimpan, bukan dengan penambahan kumulatif setiap kali `/sync` dipanggil.

### 9. Perbaiki `deleteSession` & Cleanup Timer di `ExamRun`
- **Lokasi**: `src/context/AppContext.tsx` (`deleteSession`), `src/pages/ExamRun.tsx`
- **Masalah**:
  - `deleteSession` menghapus seluruh `data.answers[qid]` untuk semua soal di sesi yang dihapus, padahal soal tersebut mungkin juga pernah dijawab di sesi lain.
  - `window.setTimeout(() => submitRef.current(), 1500)` saat waktu ujian habis tidak dibersihkan jika komponen unmount sebelum timeout selesai.
- **Rekomendasi**:
  - Filter `data.answers[qid]` berdasarkan rentang waktu sesi (`startedAt`–`finishedAt`) dan `mode` sesi yang dihapus.
  - Simpan timer ID ke `useRef` di `ExamRun.tsx` dan bersihkan lewat `useEffect` cleanup.

---

## P2 — Menengah (Kualitas Bank Soal & Blueprint)

### 10. Perbaiki 410 Error Validasi Bank Soal (`npm run validate`)
- **Lokasi**: `src/data/questions/d1.json` – `d4.json`, `src/data/blueprint.json`, `scripts/validate.ts`
- **Temuan Saat Ini**:
  - **7 error struktur opsi/jawaban**: `d1-0115`, `d1-0157`, `d3-0169`, `d3-0278`, `d4-0084`, `d4-0120` melanggar aturan jumlah opsi/jawaban benar (`single`: 4 opsi & 1 benar; `multiple`: 5 opsi & 2 benar).
  - **Ratusan soal duplikat & near-duplicate** (kemiripan teks `>= 0.80` antar soal di dalam domain maupun lintas domain).
  - **Ketimpangan distribusi**:
    - `multiple` saat ini 23.4% (target blueprint 15.0% ±5%).
    - `easy` 52.5% (target 30.0% ±5%), `medium` 21.6% (target 50.0% ±5%).
    - Task statement sangat timpang (`1.3`: 1 soal, `3.7`: 7 soal, `3.8`: 8 soal vs `3.3`: 134 soal).
  - **Inkonsistensi `blueprint.json`**: `targets.typeSplit` (`single: 0.77`, `multiple: 0.15`) hanya berjumlah `0.92` (tidak `1.00`).
- **Rekomendasi**:
  - Perbaiki `targets.typeSplit` di `src/data/blueprint.json` agar berjumlah `1.00`.
  - Perbaiki 6–7 soal yang gagal validasi skema/opsi terlebih dahulu.
  - Lakukan deduplikasi dan penyeimbangan tingkat kesulitan serta task statement (terutama `1.3`, `3.7`, `3.8`) hingga `npm run validate` keluar dengan kode `0`.

---

## P3 — Jangka Panjang (Kualitas Kode, Testing & Infrastruktur)

### 11. Selesaikan 11 Warning `oxlint` / React Compiler
- **Lokasi**: `src/context/AuthContext.tsx`, `src/context/AppContext.tsx`, `src/lib/visitorTracker.ts`, `src/components/Timer.tsx`, `src/pages/DevDashboard.tsx`
- **Rekomendasi**:
  - Pisahkan hook (`useAuth`, `useApp`, `useCountdown`) ke file terpisah agar Fast Refresh bekerja optimal.
  - Ganti inisialisasi `useRef(Date.now())` di `visitorTracker.ts` agar tidak memanggil fungsi impure saat render (inisialisasi di dalam `useEffect` atau `useRef(0)`).
  - Rapikan dependensi `useMemo` di `DevDashboard.tsx` agar kompatibel dengan React Compiler.

### 12. Tambahkan Automated Test Suite (`vitest`)
- **Lokasi**: `package.json`, `src/lib/`
- **Masalah**: `vitest` sudah ada di `devDependencies`, tetapi belum ada script `"test"` maupun unit/integration test.
- **Rekomendasi**:
  - Tambahkan `"test": "vitest run"` di `package.json`.
  - Mulai dari unit test untuk logika inti: `src/lib/scoring.ts`, `src/lib/examBuilder.ts`, `src/lib/storage.ts`, dan `src/lib/similarity.ts`.

### 13. Peningkatan Infrastruktur & Keamanan HTTP
- **Lokasi**: `docker/nginx/nginx.conf`, `backend/src/index.js`, `backend/src/routes/visitors.js`
- **Rekomendasi**:
  - Tambahkan security headers di Nginx (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, dan `Content-Security-Policy`).
  - Batasi ukuran body JSON di Express (`express.json({ limit: '1mb' })`) dan aktifkan `app.set('trust proxy', 1)` karena backend berjalan di belakang Nginx.
  - Gunakan `ADMIN_EMAIL` / secret salt dari environment variable untuk `hashIp` di `visitors.js` alih-alih string hardcoded `'ccp-salt'`.
  - Pertimbangkan pembersihan berkala (*cron/TTL*) untuk `auth_sessions` dan `reset_tokens` yang sudah kedaluwarsa di PostgreSQL.
