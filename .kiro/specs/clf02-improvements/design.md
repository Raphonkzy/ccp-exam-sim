# Design Document

## Overview

Spec ini memperbaiki 19 masalah yang tercatat di `bugfix.md` pada aplikasi `clf02-practice`. Perubahan tersebar di backend Express (`backend/src`), frontend React (`src`), bank soal (`src/data`), konfigurasi Nginx, dan tooling (`package.json`, `oxlint`, `vitest`).

Keputusan utama:

- **Error handling backend.** Helper `asyncHandler` membungkus semua handler async, dan satu global error middleware menjawab `500`. Pendekatan ini menghindari `try/catch` yang diulang di tiap route dan tidak mengubah Express 4 ke 5.
- **Reset password.** Token dikirim lewat `nodemailer` memakai konfigurasi SMTP dari environment. Response hanya memuat token bila `NODE_ENV === 'development'` atau `EXPOSE_RESET_TOKEN=true`.
- **Persistensi sesi aktif.** `activeExam` dan `activePractice` disimpan di `localStorage` dengan key per `user.id`. Pilihan ini tidak memerlukan perubahan skema PostgreSQL dan mudah dibatalkan. `deadline` ujian berupa timestamp absolut sehingga tetap akurat setelah refresh.
- **Idempotensi `mistakes`.** `times_wrong` dihitung ulang dari catatan jawaban salah yang tersimpan di `user_progress.answers`, bukan ditambah kumulatif.
- **Penghapusan sesi.** Catatan jawaban dihapus hanya bila `mode` sama dan `ts` berada dalam rentang `startedAt` sampai `finishedAt`. Aturan yang sama dipakai di frontend dan di `DELETE /api/user/attempts/:id`.
- **Bank soal.** Perbaikan data dilakukan lewat skrip yang dapat diulang, dengan `scripts/validate.ts` sebagai ukuran selesai.

## Glossary

- **Bug_Condition (C)**: Kondisi masukan atau keadaan sistem yang memicu salah satu defek 1.1 sampai 1.19.
- **Property (P)**: Perilaku benar yang diharapkan pada klausa 2.x saat C terpenuhi.
- **Preservation**: Perilaku 3.x yang tidak boleh berubah saat C tidak terpenuhi.
- **asyncHandler**: Pembungkus handler Express 4 yang meneruskan promise rejection ke `next`.
- **Sesi aktif**: `activeExam` atau `activePractice` yang sedang berjalan dan belum diselesaikan.

## Bug Details

### Bug Condition

Defek dikelompokkan per area. Setiap kelompok memakai kondisi berikut.

```
FUNCTION isBugCondition(X)
  RETURN (X.endpoint = 'request-reset' AND X.userExists)                      // 1.1
      OR (X.handler IN unwrappedAsyncHandlers AND X.queryFails)               // 1.2
      OR (X.endpoint = 'POST /attempts' AND X.id.ownerId <> X.user.id)        // 1.3
      OR (X.route IN limitedRoutes AND X.requestsInWindow > limit)            // 1.4
      OR (X.endpoint = 'login' AND X.credentialsInvalid)                      // 1.5
      OR (X.action = 'practiceAll')                                           // 1.6
      OR (X.event = 'refresh' AND X.user.loggedIn AND X.sessionActive)        // 1.7
      OR (X.event = 'finishExam' AND X.user.loggedIn)                         // 1.8
      OR (X.endpoint = 'sync' AND X.callCount > 1)                            // 1.9
      OR (X.action = 'deleteSession' AND X.qidAnsweredInOtherSession)         // 1.10
      OR (X.event = 'unmount' AND X.autoSubmitTimerPending)                   // 1.11
      OR (X.target IN questionBank OR blueprint OR lint OR tooling OR infra)  // 1.12 - 1.19
END FUNCTION
```

### Contoh

- `POST /api/auth/request-reset { email: "admin@x.com" }` mengembalikan `{ ok: true, token: "..." }`.
- Pengguna A mengirim `POST /api/user/attempts` dengan `id` milik pengguna B, dan baris B berubah.
- Pengguna menjawab soal `d1-0001` di sesi X dan sesi Y, lalu menghapus X; seluruh catatan `d1-0001` hilang.
- `POST /api/user/sync` dipanggil dua kali dengan 2 jawaban salah; `times_wrong` menjadi 4.

## Expected Behavior

Perilaku benar untuk setiap klausa dirinci di `bugfix.md` bagian 2.1 sampai 2.19. Perilaku yang harus dipertahankan dirinci di 3.1 sampai 3.15.

## Hypothesized Root Cause

1. **Prototipe homelab**: `request-reset` sengaja mengembalikan token karena tidak ada server email.
2. **Express 4 tanpa wrapper**: handler async dibuat tanpa `try/catch` dan tanpa `asyncHandler`.
3. **Upsert tanpa kepemilikan**: `ON CONFLICT (id) DO UPDATE` tidak memuat kondisi `user_id`.
4. **Tidak ada lapisan perlindungan**: `express-rate-limit`, header keamanan, dan `trust proxy` belum dipasang; login membedakan kasus agar pesan lebih ramah.
5. **State lewat navigasi**: `MistakeBank` mengirim `location.state`, sedangkan `PracticeSession` hanya membaca `data.activePractice`.
6. **Sinkronisasi menimpa state**: `syncWithDatabase` selalu menyetel sesi aktif ke `null`, dan `saveData` hanya jalan untuk guest.
7. **Loop per record**: `recordAnswersBatch` memanggil `fetch` per jawaban.
8. **Penambahan kumulatif**: `/sync` memakai `times_wrong + $3`.
9. **Penghapusan per qid**: `deleteSession` dan scrub backend memakai himpunan `qid`, tanpa filter waktu dan mode.
10. **Timer tidak disimpan**: `window.setTimeout` pada `ExamRun` tidak punya cleanup.
11. **Data dan tooling**: bank soal dibuat bertahap tanpa validator di pipeline; `typeSplit` salah ketik; hook berada satu file dengan provider; script `test` belum dibuat; salt ditulis langsung di kode; belum ada job pembersihan.

## Fix Implementation

### Architecture

```mermaid
flowchart LR
  Browser --> Nginx
  Nginx -->|/api/*| Express
  Nginx -->|/| Frontend
  Express --> RL[rateLimit]
  RL --> Auth[authMiddleware]
  Auth --> Routes[auth / user / visitors]
  Routes --> AH[asyncHandler]
  AH --> PG[(PostgreSQL)]
  AH -.error.-> EH[global error middleware]
  Routes --> Mail[nodemailer]
  Cron[cleanup interval] --> PG
```

### Components and Interfaces

#### Backend

| Komponen | Perubahan | Klausa |
|---|---|---|
| `middleware/asyncHandler.js` (baru) | `asyncHandler(fn)` mengembalikan `(req,res,next) => Promise.resolve(fn(req,res,next)).catch(next)` | 2.2 |
| `index.js` | `express.json({ limit: '1mb' })`, `app.set('trust proxy', 1)`, rate limiter, global error middleware `(err, req, res, next)`, jadwal pembersihan | 2.2, 2.4, 2.17, 2.19 |
| `middleware/rateLimit.js` (baru) | `authLimiter` dan `pingLimiter` dari `express-rate-limit` (nilai dari env, bawaan 20 per 15 menit untuk auth) | 2.4 |
| `routes/auth.js` `request-reset` | Kirim email lewat `services/mailer.js`; sertakan token hanya jika mode development | 2.1 |
| `routes/auth.js` `login` | Satu respons `401 { error: 'Invalid credentials' }` untuk user tidak ada dan password salah. Bandingkan bcrypt dengan hash dummy bila user tidak ada agar waktu respons serupa | 2.5 |
| `routes/user.js` `POST /attempts` | `ON CONFLICT (id) DO UPDATE ... WHERE exam_attempts.user_id = $2`. Bila tidak ada baris yang terdampak, balas `403` | 2.3 |
| `routes/user.js` semua handler async | Dibungkus `asyncHandler` | 2.2 |
| `routes/user.js` `POST /answers/batch` (baru) | Body `{ records: [{ qid, selected, correct, mode, ts? }] }`, maksimum 200 item, satu transaksi (`BEGIN`/`COMMIT`) | 2.8 |
| `routes/user.js` `POST /sync` | Setelah menggabungkan `answers`, hitung `times_wrong` per `qid` dari array tersimpan lalu `SET times_wrong = <hitungan>` | 2.9 |
| `routes/user.js` `DELETE /attempts/:id` | Scrub hanya catatan dengan `mode='exam'` dan `ts` dalam rentang attempt; kurangi `mistakes` sebanyak catatan salah yang dihapus | 2.10 |
| `routes/visitors.js` `hashIp` | Salt dari `process.env.IP_HASH_SALT`; server gagal start di production bila kosong | 2.18 |
| `services/cleanup.js` (baru) | `setInterval` per jam: `DELETE FROM auth_sessions WHERE expires_at < now()` dan `reset_tokens` | 2.19 |
| `pool.js` `query` | Fungsi `withTransaction(fn)` untuk endpoint batch | 2.8 |

Antarmuka baru:

```
POST /api/user/answers/batch
  200 { ok: true, count: number }
  400 bila records bukan array, kosong, atau > 200
POST /api/auth/request-reset
  200 { ok: true }                  // production
  200 { ok: true, token: string }   // hanya development
429 { error: 'Too many requests' }
```

#### Frontend

| Komponen | Perubahan | Klausa |
|---|---|---|
| `pages/MistakeBank.tsx` | Tombol memanggil `setActivePractice({ id, questionIds: ids, selections: {}, checked: [], startedAt: Date.now(), index: 0 })` lalu `navigate('/practice/run')`, mengikuti pola `Results.tsx` | 2.6 |
| `lib/activeSession.ts` (baru) | `saveActive(userId, { activeExam, activePractice })`, `loadActive(userId)`, `clearActive(userId)`; key `ccp.active.<userId>` | 2.7 |
| `context/AppContext.tsx` | `syncWithDatabase` memakai `loadActive(user.id)` sebagai ganti `null`; efek menyimpan sesi aktif saat berubah; `recordAnswersBatch` memanggil satu `POST /api/user/answers/batch`; `deleteSession` memakai `removeSessionAnswers` | 2.7, 2.8, 2.10 |
| `lib/progress.ts` (baru) | Fungsi murni `removeSessionAnswers(answers, session)` dan `countWrong(records)` | 2.9, 2.10 |
| `pages/ExamRun.tsx` | Simpan ID timer di `useRef`, bersihkan di cleanup `useEffect` | 2.11 |
| `AuthContext.tsx`, `AppContext.tsx`, `Timer.tsx` | Pindahkan `useAuth`, `useApp`, `useCountdown` ke `context/useAuth.ts`, `context/useApp.ts`, `components/useCountdown.ts` | 2.15 |
| `lib/visitorTracker.ts` | Ganti `useRef(Date.now())` dengan `useRef(0)` dan isi di `useEffect` | 2.15 |
| `pages/DevDashboard.tsx` | Rapikan dependensi `useMemo` | 2.15 |

#### Data dan tooling

- `src/data/blueprint.json`: `typeSplit` menjadi `single: 0.85`, `multiple: 0.15` (jumlah 1.00). Nilai `single` mengikuti target `multiple` 15% yang sudah ada. Asumsi: sisa 8% adalah tipe `single`.
- `scripts/fix-questions.ts` (baru): memperbaiki enam soal bermasalah, menandai duplikat, dan melaporkan kekurangan per task statement. Soal baru atau hasil rebalancing untuk `1.3`, `3.7`, `3.8` ditulis atau dikoreksi manual agar akurat secara teknis.
- `package.json`: tambah `"test": "vitest run"` dan devDependency `fast-check`.
- `docker/nginx/nginx.conf`: `add_header ... always` untuk keempat header. CSP awal: `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'`.
- `.env.example`: tambah `IP_HASH_SALT`, `SMTP_*`, `EXPOSE_RESET_TOKEN`, `RATE_LIMIT_*`.

### Data Models

Tidak ada perubahan skema. Struktur yang relevan:

```ts
interface AnswerRecord { ts: number; selected: string[]; correct: boolean; mode: SessionMode }
type Answers = Record<string, AnswerRecord[]>
interface ActiveState { activeExam: ActiveExam | null; activePractice: ActivePractice | null }
```

### Error Handling

- Semua error handler async diteruskan ke middleware global yang mencatat `console.error` dan menjawab `500 { error: 'Server error' }`. Detail error tidak dikirim ke klien.
- Kegagalan pengiriman email pada `request-reset` dicatat di log tetapi tetap menjawab `{ ok: true }` agar tidak membocorkan keberadaan akun.
- `POST /answers/batch` melakukan rollback penuh bila satu record gagal. Frontend tetap menyimpan jawaban di state lokal dan menulis peringatan di console bila request gagal.
- `loadActive` mengabaikan JSON rusak dan mengembalikan `{ activeExam: null, activePractice: null }`. Ujian yang `deadline`-nya sudah lewat tetap dimuat agar halaman `ExamRun` dapat mengirimnya.
- Pada production, backend menolak start bila `IP_HASH_SALT` kosong.

## Testing Strategy

Pendekatan ganda: unit test dan property test dengan `vitest`; library property test `fast-check` dengan minimal 100 iterasi per properti (`{ numRuns: 100 }`). Setiap properti diberi tag komentar `Feature: clf02-improvements, Property N`.

- **Fix checking**: tes eksplorasi untuk 1.x ditulis lebih dulu dan gagal pada kode lama.
- **Preservation checking**: perilaku 3.x diamati pada kode lama dan dikunci sebagai tes yang lulus sebelum dan sesudah perbaikan.
- **Contoh/integrasi** (bukan properti): token reset dev vs prod (2.1), kepemilikan attempt (2.3), `429` (2.4), tombol Practice All (2.6), satu request batch dan rollback (2.8), cleanup timer `ExamRun` dengan fake timer (2.11), `typeSplit` berjumlah 1.00 (2.13), `npm run validate` keluar `0` (2.14), header Nginx dan body > 1 MB (2.17), pembersihan token kedaluwarsa (2.19).
- **Smoke**: `npm run lint` tanpa warning (2.15), `npm test` berjalan (2.16), `npm run build` lulus (3.13).
- Integrasi backend memakai PostgreSQL dari `docker-compose.yml` dan `supertest`.

## Correctness Properties

*Properti adalah karakteristik yang harus berlaku untuk semua input valid. Properti menjembatani spesifikasi yang dapat dibaca manusia dan jaminan kebenaran yang dapat diverifikasi mesin.*

### Property 1: Error handler async selalu diteruskan ke `next`

*For any* handler async yang melempar atau menolak dengan error `e`, `asyncHandler(handler)` memanggil `next(e)` tepat satu kali dan tidak melempar error ke luar.

**Validates: Requirements 2.2**

### Property 2: Kegagalan login tidak dapat dibedakan

*For any* identifier yang tidak terdaftar dan *for any* password salah untuk akun terdaftar, `POST /api/auth/login` mengembalikan status `401` dan body yang identik.

**Validates: Requirements 2.5**

### Property 3: Sesi aktif tersimpan dan dimuat kembali per pengguna

*For any* `userId` dan *for any* pasangan `ActiveState`, `loadActive(userId)` setelah `saveActive(userId, state)` mengembalikan `state` yang sama, dan `loadActive(otherId)` untuk `otherId` berbeda tidak terpengaruh.

**Validates: Requirements 2.7**

### Property 4: Perhitungan `times_wrong` idempoten

*For any* `Answers` dan *for any* `n >= 1`, menerapkan sinkronisasi `n` kali menghasilkan `times_wrong` per `qid` sama dengan jumlah catatan `correct === false` pada array jawaban tersimpan, sama dengan hasil penerapan satu kali.

**Validates: Requirements 2.9**

### Property 5: Penghapusan sesi hanya menyentuh catatan sesi itu

*For any* `Answers` dan *for any* sesi, `removeSessionAnswers` menghapus tepat catatan dengan `mode` sama dan `ts` dalam rentang sesi, serta mempertahankan semua catatan lain dengan urutan semula.

**Validates: Requirements 2.10, 3.10**

### Property 6: Validator struktur soal

*For any* soal yang dibangkitkan, validator menerima soal tersebut jika dan hanya jika tipe `single` memiliki 4 opsi dengan 1 jawaban benar, atau tipe `multiple` memiliki 5 opsi dengan 2 jawaban benar.

**Validates: Requirements 2.12**

### Property 7: Hash IP deterministik dan bergantung pada salt

*For any* alamat IP `ip` dan salt `s`, `hashIp(ip, s)` selalu menghasilkan nilai yang sama untuk masukan sama, dan untuk salt `s' != s` menghasilkan nilai berbeda.

**Validates: Requirements 2.18, 3.14**

### Property 8: Pembangun ujian dan penilaian tetap konsisten

*For any* seed acak yang valid, `examBuilder` menghasilkan 65 soal unik dengan jumlah per domain sesuai bobot blueprint, dan skor `scoring` bernilai antara 100 dan 1000.

**Validates: Requirements 3.12**
