# Bugfix Requirements Document

## Introduction

Analisis kode pada aplikasi `clf02-practice` (frontend React, backend Express 4 + PostgreSQL, Nginx, bank soal) menghasilkan 13 rekomendasi perbaikan yang dicatat di `REKOMENDASI_PERBAIKAN.md`. Spec ini mencakup seluruh 13 item: keamanan dan stabilitas backend (P0), bug fungsional dan sinkronisasi data (P1), kualitas bank soal (P2), serta kualitas kode, pengujian, dan infrastruktur (P3).

## Bug Analysis

### Current Behavior (Defect)

Backend dapat diambil alih lewat reset password tanpa email, dapat berhenti akibat error query yang tidak ditangkap, dan mengizinkan penimpaan data antar pengguna. Frontend kehilangan sesi aktif saat refresh dan mengirim banyak request per ujian. Bank soal tidak lolos `npm run validate`, dan infrastruktur belum memiliki pembatasan serta header keamanan dasar.

1.1 WHEN `POST /api/auth/request-reset` dipanggil dengan email akun yang terdaftar THEN the system mengembalikan token reset di body JSON sehingga siapa pun yang mengetahui email dapat mereset password akun tersebut
1.2 WHEN query database gagal di salah satu handler async pada `backend/src/routes/user.js` yang tidak memiliki `try/catch` THEN the system memicu unhandled promise rejection dan proses server dapat berhenti
1.3 WHEN `POST /api/user/attempts` menerima `id` UUID yang sudah dimiliki pengguna lain THEN the system menimpa baris `exam_attempts` milik pengguna lain lewat `ON CONFLICT (id) DO UPDATE`
1.4 WHEN klien mengirim request berulang ke `/api/auth/login`, `/api/auth/register`, `/api/auth/request-reset`, atau `/api/visitors/ping` THEN the system memprosesnya tanpa pembatasan laju sehingga rentan terhadap brute-force
1.5 WHEN `POST /api/auth/login` menerima identifier yang tidak terdaftar THEN the system mengembalikan `404 USER_NOT_FOUND`, sedangkan password salah mengembalikan `401 INVALID_PASSWORD`, sehingga akun dapat dienumerasi
1.6 WHEN pengguna menekan tombol "Practice All" di Mistake Bank THEN the system menavigasi ke `/practice/run` dengan `location.state` yang diabaikan `PracticeSession`, sehingga pengguna dialihkan ke `/practice` atau membuka sesi lama
1.7 WHEN pengguna yang sudah login me-refresh halaman di tengah ujian atau latihan THEN the system mengosongkan `activeExam` dan `activePractice` sehingga timer dan jawaban sementara hilang
1.8 WHEN pengguna yang login menyelesaikan ujian 65 soal THEN the system mengirim 65 request `POST /api/user/answer` terpisah secara bersamaan
1.9 WHEN `POST /api/user/sync` dipanggil lebih dari sekali dengan data jawaban yang sama THEN the system menambahkan `times_wrong` secara kumulatif sehingga jumlah kesalahan terhitung ganda
1.10 WHEN pengguna menghapus sebuah sesi riwayat THEN the system menghapus seluruh catatan `answers[qid]` untuk setiap soal sesi tersebut, termasuk catatan dari sesi lain, baik di frontend maupun di `DELETE /api/user/attempts/:id`
1.11 WHEN waktu ujian habis dan komponen `ExamRun` di-unmount sebelum 1500 ms berlalu THEN the system tetap menjalankan `submitRef.current()` dari `setTimeout` yang tidak dibersihkan
1.12 WHEN `npm run validate` dijalankan THEN the system melaporkan pelanggaran struktur opsi/jawaban pada soal `d1-0115`, `d1-0157`, `d3-0169`, `d3-0278`, `d4-0084`, dan `d4-0120`
1.13 WHEN `src/data/blueprint.json` dibaca THEN the system memuat `targets.typeSplit` yang berjumlah 0.92, bukan 1.00
1.14 WHEN `npm run validate` memeriksa distribusi dan duplikasi bank soal THEN the system melaporkan soal duplikat atau near-duplicate (kemiripan >= 0.80) serta distribusi `multiple`, tingkat kesulitan, dan task statement (`1.3`, `3.7`, `3.8`) yang menyimpang dari target blueprint
1.15 WHEN `npm run lint` dijalankan THEN the system melaporkan 11 warning `oxlint` / React Compiler di `AuthContext.tsx`, `AppContext.tsx`, `visitorTracker.ts`, `Timer.tsx`, dan `DevDashboard.tsx`
1.16 WHEN pengembang menjalankan `npm test` THEN the system gagal karena `package.json` tidak memiliki script `test` dan tidak ada unit test untuk `src/lib`
1.17 WHEN response HTTP dikirim lewat Nginx dan Express THEN the system tidak menyertakan security headers, menerima body JSON dengan batas bawaan, dan tidak mengaktifkan `trust proxy` sehingga `req.ip` dan rate limiting memakai alamat proxy
1.18 WHEN `hashIp` pada `visitors.js` menghitung hash IP THEN the system memakai salt hardcoded `'ccp-salt'` yang tertanam di kode
1.19 WHEN baris `auth_sessions` dan `reset_tokens` melewati `expires_at` THEN the system membiarkannya tersimpan di PostgreSQL tanpa pembersihan berkala

### Expected Behavior (Correct)

2.1 WHEN `POST /api/auth/request-reset` dipanggil THEN the system SHALL mengirim tautan atau token reset ke email pengguna lewat `nodemailer` dan SHALL mengembalikan `{ ok: true }` tanpa token, kecuali `NODE_ENV === 'development'` atau flag lokal eksplisit aktif
2.2 WHEN query database gagal di handler async mana pun THEN the system SHALL meneruskan error ke global error middleware, mengembalikan `500` dengan pesan generik, dan SHALL tetap berjalan
2.3 WHEN `POST /api/user/attempts` menerima `id` yang sudah dimiliki pengguna lain THEN the system SHALL menolak dengan `403` dan SHALL NOT mengubah baris tersebut; pembaruan hanya berlaku jika `user_id` sama
2.4 WHEN jumlah request dari satu klien ke `/api/auth/*` atau `/api/visitors/ping` melebihi batas jendela waktu THEN the system SHALL menjawab `429` lewat `express-rate-limit`
2.5 WHEN `POST /api/auth/login` menerima identifier tidak terdaftar atau password salah THEN the system SHALL mengembalikan `401` dengan pesan generik "Invalid credentials" yang identik pada kedua kasus
2.6 WHEN pengguna menekan "Practice All" di Mistake Bank THEN the system SHALL memanggil `setActivePractice` dengan seluruh `ids` kesalahan lalu menavigasi ke `/practice/run` yang membuka sesi baru tersebut
2.7 WHEN pengguna yang sudah login me-refresh halaman di tengah ujian atau latihan THEN the system SHALL memulihkan `activeExam` dan `activePractice` milik pengguna itu, termasuk jawaban sementara dan `deadline` ujian
2.8 WHEN pengguna yang login menyelesaikan ujian THEN the system SHALL mengirim seluruh jawaban dalam satu request `POST /api/user/answers/batch` yang dieksekusi dalam satu transaksi database
2.9 WHEN `POST /api/user/sync` dipanggil berulang dengan data yang sama THEN the system SHALL menghasilkan `times_wrong` yang sama dengan pemanggilan pertama, dihitung dari catatan jawaban salah yang tersimpan
2.10 WHEN pengguna menghapus sebuah sesi THEN the system SHALL menghapus hanya catatan `answers[qid]` dengan `mode` sama dan `ts` dalam rentang `startedAt` sampai `finishedAt` sesi itu, dan SHALL mempertahankan catatan sesi lain
2.11 WHEN komponen `ExamRun` di-unmount THEN the system SHALL membatalkan timer auto-submit yang tertunda lewat cleanup `useEffect`
2.12 WHEN `npm run validate` dijalankan THEN the system SHALL tidak melaporkan pelanggaran struktur opsi/jawaban (`single`: 4 opsi dan 1 benar; `multiple`: 5 opsi dan 2 benar)
2.13 WHEN `src/data/blueprint.json` dibaca THEN the system SHALL memuat `targets.typeSplit` yang berjumlah tepat 1.00
2.14 WHEN `npm run validate` dijalankan THEN the system SHALL keluar dengan kode `0`, tanpa duplikat atau near-duplicate, dengan distribusi tipe, kesulitan, dan task statement dalam toleransi target blueprint
2.15 WHEN `npm run lint` dijalankan THEN the system SHALL melaporkan nol warning pada kelima file yang disebut di 1.15, dengan hook dipisah ke file tersendiri dan tanpa pemanggilan fungsi impure saat render
2.16 WHEN pengembang menjalankan `npm test` THEN the system SHALL menjalankan `vitest run` dan lulus untuk unit test `scoring.ts`, `examBuilder.ts`, `storage.ts`, dan `similarity.ts`
2.17 WHEN response HTTP dikirim THEN the system SHALL menyertakan `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, dan `Content-Security-Policy` dari Nginx, SHALL membatasi body JSON dengan `express.json({ limit: '1mb' })`, dan SHALL mengaktifkan `app.set('trust proxy', 1)`
2.18 WHEN `hashIp` menghitung hash IP THEN the system SHALL memakai salt dari variabel lingkungan dan SHALL NOT menyimpan salt di kode sumber
2.19 WHILE backend berjalan, the system SHALL menghapus baris `auth_sessions` dan `reset_tokens` yang telah kedaluwarsa secara berkala

### Unchanged Behavior (Regression Prevention)

3.1 WHEN pengguna memasukkan email tidak terdaftar pada `request-reset` THEN the system SHALL CONTINUE TO mengembalikan `{ ok: true }` tanpa membuat token
3.2 WHEN `POST /api/auth/reset-password` menerima token valid THEN the system SHALL CONTINUE TO mengganti password, menghapus token reset, dan menghapus semua sesi pengguna
3.3 WHEN pengguna menyimpan, memperbarui, atau menghapus attempt miliknya sendiri THEN the system SHALL CONTINUE TO memproses `POST /api/user/attempts` dengan `id` baru atau milik sendiri dan `DELETE /api/user/attempts/:id`
3.4 WHEN pengguna login dengan kredensial benar THEN the system SHALL CONTINUE TO membuat sesi 30 hari dengan cookie `session_token` httpOnly dan mengembalikan data pengguna
3.5 WHEN request ke endpoint selain `/api/auth/*` dan `/api/visitors/ping` berada dalam batas normal THEN the system SHALL CONTINUE TO diproses tanpa dibatasi
3.6 WHEN pengguna memulai latihan dari halaman Practice Setup atau Results THEN the system SHALL CONTINUE TO membuka sesi latihan sesuai pilihan tersebut
3.7 WHEN pengguna guest (belum login) memakai aplikasi THEN the system SHALL CONTINUE TO menyimpan data di `localStorage` dengan `STORAGE_KEY` dan menjalankan ujian serta latihan seperti sebelumnya
3.8 WHEN pengguna menjawab satu soal latihan THEN the system SHALL CONTINUE TO mencatat jawaban lewat `POST /api/user/answer` dan menambah `mistakes` untuk jawaban salah
3.9 WHEN data guest dimigrasikan lewat `POST /api/user/sync` pertama kali THEN the system SHALL CONTINUE TO menyimpan bookmarks, answers, confusing, settings, dan attempts ke database
3.10 WHEN pengguna menghapus sesi THEN the system SHALL CONTINUE TO menghapus baris attempt dan menyesuaikan `mistakes` terkait
3.11 WHEN waktu ujian habis dan komponen `ExamRun` tetap ter-mount THEN the system SHALL CONTINUE TO menandai waktu habis dan mengirim ujian otomatis setelah 1500 ms
3.12 WHEN soal yang sudah valid dibaca oleh `questionService`, `examBuilder`, dan `scoring` THEN the system SHALL CONTINUE TO menghasilkan ujian 65 soal dengan bobot domain sesuai blueprint
3.13 WHEN aplikasi dibangun dan dijalankan THEN the system SHALL CONTINUE TO lolos `npm run build` dan menampilkan seluruh halaman tanpa perubahan perilaku visual
3.14 WHEN pengunjung mengirim ping dengan `visitorId` valid THEN the system SHALL CONTINUE TO mencatat visitor dan page view, mengabaikan admin dan path `/dev`, serta menghasilkan hash IP yang stabil selama salt tidak berubah
3.15 WHEN admin membuka endpoint `/api/user/admin/*` dan `/api/visitors/stats` THEN the system SHALL CONTINUE TO mengembalikan data seperti sebelumnya
