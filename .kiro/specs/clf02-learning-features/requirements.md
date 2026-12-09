# Requirements Document

## Introduction

Spec ini menambahkan tujuh fitur belajar pada aplikasi `clf02-practice` (frontend React 19 + Vite + TypeScript + Tailwind, backend Express 4 + PostgreSQL). Pengguna telah menyetujui ketujuh fitur dan meminta semuanya dibangun.

1. Peta kelemahan per task statement dan per domain, dengan tombol latihan area terlemah.
2. Spaced repetition untuk soal yang dijawab salah, terintegrasi dengan Mistake Bank.
3. Penjelasan Bahasa Indonesia untuk `explanation`, `optionExplanations`, dan `keyConcept`, dengan data terjemahan untuk 1142 soal.
4. Kartu perbandingan layanan AWS yang sering tertukar, dengan tautan dari panel review.
5. Flashcard dari `keyConcept`.
6. Target harian dan streak.
7. Pemuatan bank soal secara lazy per domain, agar bundel utama turun dari 2,26 MB.

Fitur 7 menjadi fondasi karena fitur lain membaca soal lewat layanan soal yang asinkron. Requirement 8 memuat kebutuhan lintas fitur untuk sinkronisasi dan keandalan data.

### Asumsi

- **A1.** Soal dan opsi tetap Bahasa Inggris karena ujian CLF-C02 berbahasa Inggris. Hanya `explanation`, `optionExplanations`, dan `keyConcept` yang diterjemahkan.
- **A2.** Teks antarmuka tetap mengikuti `src/i18n/en.ts` (Inggris). Pengecualian: label tombol terjemahan "Tampilkan dalam Bahasa Indonesia" dan isi kartu perbandingan, yang ditulis dalam Bahasa Indonesia dengan nama layanan AWS tetap Inggris.
- **A3.** Jadwal spaced repetition diturunkan secara deterministik dari `data.answers`. Tidak ada tabel baru untuk soal. Alasan ada di `design.md`.
- **A4.** Hari kalender ditentukan oleh zona waktu perangkat saat perhitungan dilakukan. Perjalanan lintas zona waktu mengelompokkan ulang riwayat lama ke hari lokal yang baru.
- **A5.** Jawaban yang dihitung untuk target harian adalah catatan jawaban dengan `mode` `practice` atau `exam`. Flashcard tidak dihitung.
- **A6.** Perubahan target harian berlaku surut pada seluruh riwayat streak.
- **A7.** Halaman `/mistakes` dan `/browse` tetap berada di balik `RequireAuth` seperti sekarang. Pengguna guest mengakses review jatuh tempo lewat kartu di Dashboard.
- **A8.** Satu soal menghasilkan satu flashcard. Soal dengan `keyConcept` identik tetap menjadi kartu terpisah.
- **A9.** Nilai bawaan: ambang minimum 5 jawaban, ambang lemah di bawah 70 persen (selaras skor lulus 700 dari 1000), sesi latihan area terlemah 10 soal, sesi review maksimum 20 soal, target harian bawaan 10 soal.
- **A10.** Ukuran bundel utama diukur sebagai ukuran mentah (tanpa kompresi) berkas JavaScript entry hasil `npm run build`. Batas: 450 KB (460.800 byte) mentah dan 140 KB gzip. Baseline saat ini 2.264.777 byte mentah dan 515.083 byte gzip.

## Glossary

- **Aplikasi**: Aplikasi web `clf02-practice` secara keseluruhan.
- **Question_Service**: Modul `src/lib/questionService.ts` yang memuat dan menyajikan soal secara asinkron.
- **Question_Index**: Berkas data ringan hasil generasi (`src/data/questionIndex.json`) berisi `id`, `taskStatement`, `type`, dan `difficulty` setiap soal, tanpa teks soal.
- **Domain_Chunk**: Berkas JavaScript terpisah hasil build yang memuat seluruh soal satu domain.
- **Main_Chunk**: Berkas JavaScript entry hasil `npm run build`.
- **Answer_Record**: Satu entri `{ ts, selected, correct, mode }` pada `data.answers[qid]`.
- **Local_Day**: Hari kalender menurut zona waktu perangkat, direpresentasikan sebagai bilangan bulat jumlah hari sejak epoch lokal.
- **Task_Statement**: Salah satu dari 19 task statement pada `src/data/blueprint.json`.
- **Weakness_Map**: Halaman dan modul yang menghitung akurasi per Task_Statement dan per domain.
- **Min_Attempts**: Jumlah minimum Answer_Record (5) sebelum sebuah area dapat disebut lemah.
- **Weak_Threshold**: Akurasi di bawah 70 persen pada area dengan sampel cukup.
- **SRS_Engine**: Modul murni yang menghitung status jadwal pengulangan dari daftar peristiwa `{ ts, ok }`.
- **SRS_Step**: Posisi dalam urutan interval 1, 3, 7, dan 21 hari.
- **Due_Day**: Local_Day pertama saat sebuah soal atau kartu jatuh tempo untuk diulang.
- **Learned**: Status soal atau kartu yang telah lulus seluruh SRS_Step dan keluar dari jadwal.
- **Mistake_Bank**: Halaman `src/pages/MistakeBank.tsx` yang menampilkan soal yang salah.
- **Review_Session**: Sesi latihan yang dibuat dari soal yang jatuh tempo.
- **Translation_Service**: Modul yang memuat berkas terjemahan Indonesia secara lazy dan menerapkan fallback.
- **Translation_Entry**: Objek yang valid terhadap `translationEntrySchema`.
- **Translation_Validator**: Pemeriksaan terjemahan di dalam `npm run validate`.
- **Translation_Manifest**: Berkas `src/data/translations/id/complete.json` berisi daftar domain yang cakupan terjemahannya sudah wajib penuh.
- **Glossary_Terms**: Daftar nama layanan AWS dan istilah teknis yang wajib tetap Inggris, di `src/data/translations/id/glossary.json`.
- **Comparison_Card**: Data perbandingan beberapa layanan AWS, di `src/data/comparisons/*.json`.
- **Review_Panel**: Komponen `src/components/ReviewPanel.tsx`.
- **Flashcard_Deck**: Kumpulan kartu hasil filter domain atau Task_Statement.
- **Flash_Review**: Catatan `{ ts, knew }` hasil penilaian satu kartu.
- **Daily_Goal**: Target jumlah jawaban per Local_Day yang dapat diatur pengguna.
- **Streak**: Jumlah Local_Day berturut-turut yang memenuhi Daily_Goal.
- **Settings_Store**: `data.settings` pada AppData, disimpan di `localStorage` untuk guest dan di `user_progress.settings` untuk pengguna login.
- **Sync_Client**: Kode di `src/context/AppContext.tsx` dan `src/lib/outbox.ts` yang mengirim data ke backend.
- **Outbox**: Antrean permintaan sinkronisasi yang belum berhasil dikirim, disimpan di `localStorage` per pengguna.
- **Sync_API**: Endpoint Express di bawah `/api/user`.
- **Validator**: Skrip `scripts/validate.ts` (`npm run validate`).
- **Bundle_Checker**: Skrip `scripts/check-bundle.ts` yang memeriksa ukuran hasil build.
- **Nginx**: Server web pada `docker/frontend/nginx.conf` yang menyajikan berkas statis.
- **Guest**: Pengguna yang belum login, datanya hanya di `localStorage`.

## Requirements

### Requirement 1: Peta kelemahan per task statement

**User Story:** As a pelajar, I want melihat akurasi saya pada 19 task statement dan 4 domain, so that saya tahu area mana yang perlu dilatih lebih dulu.

#### Acceptance Criteria

1. WHEN pengguna membuka halaman `/weakness`, THE Weakness_Map SHALL menampilkan satu baris untuk setiap dari 19 Task_Statement berisi judul, jumlah Answer_Record, jumlah jawaban benar, jumlah soal unik yang pernah dijawab, jumlah soal total, dan persentase akurasi.
2. THE Weakness_Map SHALL menghitung akurasi sebuah Task_Statement sebagai jumlah Answer_Record dengan `correct` bernilai `true` dibagi jumlah seluruh Answer_Record soal pada Task_Statement itu, dibulatkan ke bilangan bulat terdekat.
3. THE Weakness_Map SHALL menampilkan akurasi per domain sebagai agregat Answer_Record seluruh Task_Statement pada domain tersebut.
4. THE Weakness_Map SHALL menampilkan jumlah Answer_Record di samping setiap persentase akurasi.
5. WHILE sebuah Task_Statement memiliki kurang dari Min_Attempts Answer_Record, THE Weakness_Map SHALL menandainya "data belum cukup" dan SHALL menampilkan jumlah jawaban yang masih dibutuhkan.
6. WHILE sebuah Task_Statement memiliki sedikitnya Min_Attempts Answer_Record dan akurasinya di bawah Weak_Threshold, THE Weakness_Map SHALL menandainya "lemah".
7. THE Weakness_Map SHALL mengabaikan Answer_Record yang `qid`-nya tidak ada di Question_Index.
8. THE Weakness_Map SHALL mengurutkan area dengan sampel cukup dari akurasi terendah ke tertinggi, dengan jumlah Answer_Record terbanyak lebih dulu bila akurasi sama, dan SHALL menempatkan area "data belum cukup" setelahnya.
9. WHEN pengguna menekan tombol "Latih area terlemah", THE Weakness_Map SHALL membuat sesi latihan dari soal Task_Statement dengan akurasi terendah di antara area bersampel cukup, memanggil `setActivePractice`, dan menavigasi ke `/practice/run`.
10. WHEN Weakness_Map memilih soal untuk sesi area terlemah, THE Weakness_Map SHALL menyusun soal dengan urutan prioritas: soal yang jawaban terakhirnya salah, soal yang belum pernah dijawab, lalu soal lain dengan jawaban terakhir paling lama, dan SHALL membatasi sesi sampai 10 soal tanpa duplikat.
11. IF pengguna belum memiliki Task_Statement dengan sampel cukup, THEN THE Weakness_Map SHALL menonaktifkan tombol "Latih area terlemah" dan SHALL menampilkan pesan yang menyebut Min_Attempts.
12. WHEN pengguna menekan tombol latihan pada baris sebuah Task_Statement, THE Weakness_Map SHALL memulai sesi latihan untuk Task_Statement itu dengan aturan prioritas pada kriteria 10.
13. IF pengguna adalah Guest, THEN THE Weakness_Map SHALL menghitung seluruh nilai dari `data.answers` di `localStorage` tanpa memanggil Sync_API.
14. IF pengguna belum memiliki Answer_Record sama sekali, THEN THE Weakness_Map SHALL menampilkan seluruh 19 baris sebagai "data belum cukup" dengan akurasi kosong dan SHALL NOT menampilkan persentase 0.
15. WHILE soal Task_Statement yang dipilih sedang dimuat, THE Weakness_Map SHALL menampilkan indikator pemuatan pada tombol latihan, dan IF pemuatan gagal, THEN THE Weakness_Map SHALL menampilkan pesan galat dengan tombol coba lagi.

### Requirement 2: Spaced repetition dan integrasi Mistake Bank

**User Story:** As a pelajar, I want soal yang saya jawab salah muncul kembali pada jarak waktu yang meningkat, so that saya mengingatnya dalam jangka panjang.

#### Acceptance Criteria

1. WHEN sebuah Answer_Record dengan `correct` bernilai `false` dicatat untuk sebuah soal, THE SRS_Engine SHALL menempatkan soal itu pada SRS_Step 1 dengan Due_Day sama dengan Local_Day jawaban ditambah 1 hari.
2. WHEN sebuah Answer_Record benar dicatat pada atau setelah Due_Day soal yang terjadwal, THE SRS_Engine SHALL memajukan soal itu satu SRS_Step dan menetapkan Due_Day baru sama dengan Local_Day jawaban ditambah interval SRS_Step baru, dengan urutan interval 1, 3, 7, dan 21 hari.
3. WHEN sebuah Answer_Record salah dicatat untuk soal yang terjadwal pada SRS_Step mana pun, THE SRS_Engine SHALL mengembalikan soal itu ke SRS_Step 1 dengan Due_Day sama dengan Local_Day jawaban ditambah 1 hari.
4. WHEN sebuah Answer_Record benar dicatat sebelum Due_Day soal yang terjadwal, THE SRS_Engine SHALL mempertahankan SRS_Step dan Due_Day tanpa perubahan.
5. WHEN sebuah Answer_Record benar dicatat pada SRS_Step terakhir (interval 21 hari) pada atau setelah Due_Day, THE SRS_Engine SHALL menandai soal itu Learned dan mengeluarkannya dari jadwal.
6. WHEN sebuah Answer_Record salah dicatat untuk soal berstatus Learned, THE SRS_Engine SHALL menjadwalkan ulang soal itu pada SRS_Step 1.
7. WHILE sebuah soal belum pernah dijawab salah, THE SRS_Engine SHALL tidak menjadwalkan soal itu.
8. THE SRS_Engine SHALL menghitung status setiap soal sebagai fungsi deterministik dari daftar Answer_Record soal itu yang diurutkan menurut `ts`, sehingga urutan penyimpanan data tidak memengaruhi hasil.
9. THE SRS_Engine SHALL memperlakukan Answer_Record dengan `mode` `practice` dan `exam` secara sama.
10. WHEN pengguna membuka Dashboard, THE Aplikasi SHALL menampilkan jumlah soal dengan Due_Day pada atau sebelum Local_Day hari ini dan tombol "Review sekarang".
11. WHEN pengguna menekan "Review sekarang", THE Aplikasi SHALL membuat Review_Session dari soal jatuh tempo dengan urutan keterlambatan terbesar lebih dulu, membatasi sesi sampai 20 soal, memanggil `setActivePractice`, dan menavigasi ke `/practice/run`.
12. IF tidak ada soal yang jatuh tempo, THEN THE Aplikasi SHALL menonaktifkan tombol "Review sekarang" dan SHALL menampilkan tanggal jatuh tempo terdekat bila ada.
13. THE Mistake_Bank SHALL menampilkan tab "Perlu diulang" berisi soal terjadwal, dengan SRS_Step, Due_Day, dan jumlah hari keterlambatan, dan SHALL mempertahankan tab "Semua kesalahan" dengan perilaku `latestWrongIds` yang ada.
14. THE Mistake_Bank SHALL memakai satu komponen `ReviewItem` dan satu fungsi pembuat sesi untuk kedua tab.
15. WHEN pengguna menghapus sebuah sesi riwayat atau membuang sesi latihan, THE SRS_Engine SHALL menghitung ulang jadwal dari Answer_Record yang tersisa.
16. WHEN jadwal dihitung dari riwayat yang dibuat sebelum fitur ini ada, THE SRS_Engine SHALL memutar ulang seluruh riwayat sehingga soal yang salah lama langsung berstatus jatuh tempo.
17. IF dua perangkat pengguna yang sama menambahkan Answer_Record berbeda untuk soal yang sama, THEN THE SRS_Engine SHALL menghasilkan jadwal yang sama pada kedua perangkat setelah gabungan Answer_Record tersinkron.
18. WHILE pengguna adalah Guest, THE Aplikasi SHALL menyimpan seluruh data jadwal sebagai Answer_Record di `localStorage` dan SHALL menurunkan jadwal tanpa memanggil Sync_API.
19. WHILE pengguna login, THE Aplikasi SHALL menurunkan jadwal dari `data.answers` yang disinkronkan lewat Sync_API, tanpa tabel jadwal terpisah.
20. WHILE pengguna tidak memiliki koneksi jaringan, THE Aplikasi SHALL tetap menghitung dan menampilkan jadwal dari `data.answers` yang tersimpan di perangkat.

### Requirement 3: Penjelasan Bahasa Indonesia

**User Story:** As a pelajar berbahasa Indonesia, I want membaca penjelasan jawaban dalam Bahasa Indonesia, so that saya memahami konsep dengan lebih mudah sambil tetap berlatih soal berbahasa Inggris.

#### Acceptance Criteria

1. THE Review_Panel SHALL menampilkan tombol "Tampilkan dalam Bahasa Indonesia" dengan atribut `aria-pressed`.
2. WHEN pengguna mengaktifkan tombol, THE Review_Panel SHALL menampilkan `explanation`, setiap `optionExplanations`, dan `keyConcept` dalam Bahasa Indonesia, sementara teks soal dan teks opsi tetap Bahasa Inggris.
3. WHEN pengguna mengaktifkan atau menonaktifkan tombol, THE Settings_Store SHALL menyimpan nilai `showIndonesian` sehingga pilihan berlaku pada soal berikutnya dan setelah muat ulang halaman.
4. WHILE `showIndonesian` bernilai `true`, THE Translation_Service SHALL memuat berkas terjemahan domain soal yang sedang ditinjau secara lazy dan hanya satu kali per domain.
5. WHILE `showIndonesian` bernilai `false`, THE Translation_Service SHALL tidak memuat berkas terjemahan apa pun.
6. IF Translation_Entry untuk sebuah soal tidak ada, THEN THE Review_Panel SHALL menampilkan teks Inggris asli untuk soal itu dan SHALL menampilkan label "Terjemahan belum tersedia".
7. IF sebuah bidang pada Translation_Entry kosong atau tidak ada, THEN THE Translation_Service SHALL memakai teks Inggris asli untuk bidang itu.
8. IF berkas terjemahan gagal dimuat, THEN THE Review_Panel SHALL menampilkan teks Inggris asli dengan pesan galat dan tombol coba lagi.
9. WHILE berkas terjemahan sedang dimuat, THE Review_Panel SHALL menampilkan teks Inggris asli dan indikator pemuatan.
10. THE Aplikasi SHALL menyimpan terjemahan sebagai satu berkas per domain di `src/data/translations/id/d1.json` sampai `d4.json`, dengan kunci berupa `id` soal dan nilai berupa Translation_Entry.
11. THE `translationEntrySchema` SHALL mewajibkan `explanation`, `optionExplanations`, `keyConcept`, dan `translatedFromVersion`, dan SHALL menjadikan `question` dan `options` opsional.
12. IF `complete.json` mencantumkan sebuah domain dan sebuah soal pada domain itu tidak memiliki Translation_Entry, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
13. IF sebuah kunci terjemahan tidak cocok dengan `id` soal yang ada, atau kunci `optionExplanations` terjemahan tidak sama persis dengan kunci `optionExplanations` soal, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
14. IF sebuah nilai terjemahan kosong atau hanya berisi spasi, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
15. IF sebuah istilah dari Glossary_Terms muncul pada teks Inggris sebuah bidang tetapi tidak muncul persis sama pada terjemahan bidang itu, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
16. IF `translatedFromVersion` sebuah entri tidak sama dengan hash teks Inggris sumber (`explanation`, `optionExplanations`, `keyConcept`) pada saat validasi, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
17. IF terjemahan sebuah bidang sama persis dengan teks Inggris dan panjangnya lebih dari 30 karakter, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
18. THE Aplikasi SHALL menerjemahkan 1142 soal dalam 20 batch terpisah per domain, dengan setiap batch berisi paling banyak 60 soal.
19. WHILE pengguna adalah Guest, THE Aplikasi SHALL menyimpan `showIndonesian` di `localStorage`, dan WHILE pengguna login, THE Aplikasi SHALL menyimpannya di `user_progress.settings` lewat `PATCH /api/user/settings`.
20. WHILE `complete.json` belum mencantumkan sebuah domain, THE Validator SHALL memeriksa validitas entri terjemahan yang ada pada domain itu tanpa mewajibkan cakupan penuh, sehingga `npm run validate` tetap keluar dengan kode 0 selama terjemahan dikerjakan bertahap.
21. WHEN batch terjemahan terakhir selesai, THE Aplikasi SHALL mencantumkan domain 1 sampai 4 pada `complete.json` sehingga cakupan 1142 soal menjadi wajib.

### Requirement 4: Kartu perbandingan layanan

**User Story:** As a pelajar, I want membaca perbandingan layanan AWS yang mirip, so that saya tidak menukar fungsinya saat ujian.

#### Acceptance Criteria

1. THE Aplikasi SHALL menyediakan Comparison_Card untuk sedikitnya sepuluh kelompok: CloudTrail vs CloudWatch vs Config; SQS vs SNS vs EventBridge; Security Groups vs Network ACLs; kelas penyimpanan S3; EBS vs EFS vs S3; RDS vs Aurora vs DynamoDB; Shield vs WAF vs GuardDuty vs Inspector; Budgets vs Cost Explorer vs Cost and Usage Report vs Pricing Calculator; paket Support; Savings Plans vs Reserved Instances vs Spot Instances.
2. THE Comparison_Card SHALL memuat judul, ringkasan, daftar layanan dengan deskripsi satu kalimat dan kondisi pemakaian, tabel dimensi perbandingan dengan nilai untuk setiap layanan, tips mengingat, kesalahan umum, daftar `relatedQuestionIds`, dan daftar sumber.
3. IF sebuah Comparison_Card tidak valid terhadap skema, tidak memiliki sedikitnya satu sumber, atau memiliki URL sumber dengan host selain `aws.amazon.com`, `docs.aws.amazon.com`, atau subdomain `aws.amazon.com`, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
4. IF sebuah `relatedQuestionIds` tidak ada di bank soal, atau sebuah Comparison_Card memiliki kurang dari 3 soal terkait, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
5. IF sebuah dimensi perbandingan tidak memiliki nilai untuk setiap layanan pada kartu itu, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
6. IF `verifiedAt` sebuah Comparison_Card bukan tanggal berformat `YYYY-MM-DD`, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
7. WHEN pengguna membuka `/compare`, THE Aplikasi SHALL menampilkan daftar Comparison_Card yang dapat dicari menurut nama layanan.
8. WHEN pengguna membuka `/compare/:id`, THE Aplikasi SHALL menampilkan Comparison_Card itu lengkap dengan tautan sumber dan daftar soal terkait yang dapat dibuka.
9. IF `:id` pada `/compare/:id` tidak cocok dengan Comparison_Card mana pun, THEN THE Aplikasi SHALL menampilkan halaman tidak ditemukan dengan tautan ke `/compare`.
10. WHEN Review_Panel menampilkan soal yang `id`-nya tercantum pada `relatedQuestionIds` sebuah Comparison_Card, THE Review_Panel SHALL menampilkan tautan ke kartu itu, dan IF lebih dari satu kartu cocok, THEN THE Review_Panel SHALL menampilkan satu tautan untuk setiap kartu.
11. WHEN soal tidak tercantum pada Comparison_Card mana pun, THE Review_Panel SHALL tidak menampilkan tautan perbandingan.
12. THE Aplikasi SHALL memuat data Comparison_Card secara lazy dan SHALL NOT memasukkannya ke Main_Chunk.
13. IF data Comparison_Card gagal dimuat, THEN THE Review_Panel SHALL tetap menampilkan seluruh isi review lainnya tanpa tautan perbandingan.
14. THE Aplikasi SHALL menyediakan konten Comparison_Card dalam 3 batch yang masing-masing dapat ditinjau terpisah.
15. THE Comparison_Card SHALL ditulis dalam Bahasa Indonesia dengan nama layanan dan istilah teknis AWS tetap Bahasa Inggris.

### Requirement 5: Flashcard dari keyConcept

**User Story:** As a pelajar, I want mengulang konsep kunci dengan kartu balik, so that saya dapat menghafal konsep dengan cepat dari ponsel.

#### Acceptance Criteria

1. WHEN pengguna membuka `/flashcards`, THE Aplikasi SHALL menampilkan pilihan domain atau Task_Statement, jumlah kartu pada pilihan itu, dan jumlah kartu yang jatuh tempo.
2. WHEN pengguna memulai sebuah Flashcard_Deck, THE Aplikasi SHALL menampilkan satu kartu pada satu waktu dengan sisi depan berisi teks soal sebagai petunjuk, dan sisi belakang berisi `keyConcept`, teks jawaban benar, dan tautan sumber.
3. WHEN pengguna mengetuk kartu atau menekan tombol Spasi, THE Aplikasi SHALL membalik kartu itu.
4. WHILE kartu menampilkan sisi belakang, THE Aplikasi SHALL menampilkan tombol "Tahu" dan "Belum tahu" dengan area sentuh sedikitnya 44 x 44 piksel.
5. WHEN pengguna menekan "Tahu" atau "Belum tahu", THE Aplikasi SHALL menyimpan satu Flash_Review dengan `ts` saat itu dan nilai `knew` yang sesuai, lalu menampilkan kartu berikutnya.
6. THE Aplikasi SHALL menghitung jadwal kartu dengan SRS_Engine dan interval yang sama dengan Requirement 2, memakai Flash_Review sebagai peristiwa, dan SHALL menyimpan jadwal kartu terpisah dari jadwal soal.
7. WHEN pengguna menekan "Belum tahu", THE Aplikasi SHALL tidak menambahkan soal itu ke Mistake_Bank dan SHALL tidak membuat Answer_Record.
8. THE Aplikasi SHALL tidak menghitung Flash_Review sebagai Answer_Record pada akurasi Weakness_Map atau Daily_Goal.
9. THE Aplikasi SHALL mengurutkan kartu dengan prioritas: kartu jatuh tempo, kartu belum pernah dinilai, lalu kartu lain dengan penilaian terlama, dan SHALL mengacak urutan di dalam setiap kelompok.
10. IF Flashcard_Deck kosong, THEN THE Aplikasi SHALL menampilkan pesan bahwa tidak ada kartu pada pilihan itu dan tombol kembali.
11. WHEN seluruh kartu pada sesi selesai, THE Aplikasi SHALL menampilkan ringkasan jumlah "Tahu" dan "Belum tahu".
12. WHERE `prefers-reduced-motion` aktif, THE Aplikasi SHALL membalik kartu tanpa animasi.
13. WHILE `showIndonesian` bernilai `true`, THE Aplikasi SHALL menampilkan `keyConcept` Bahasa Indonesia pada sisi belakang, dengan fallback ke teks Inggris sesuai Requirement 3.
14. WHILE pengguna adalah Guest, THE Aplikasi SHALL menyimpan Flash_Review di `localStorage`, dan WHILE pengguna login, THE Aplikasi SHALL mengirim Flash_Review ke `POST /api/user/flash/batch`.
15. IF pengiriman Flash_Review gagal karena jaringan, THEN THE Sync_Client SHALL menyimpannya di Outbox dan mengirim ulang sesuai Requirement 8.

### Requirement 6: Target harian dan streak

**User Story:** As a pelajar, I want menetapkan target soal per hari dan melihat streak saya, so that saya tetap konsisten belajar.

#### Acceptance Criteria

1. THE Settings_Store SHALL menyimpan `dailyGoal` berupa bilangan bulat dari 0 sampai 200 dengan nilai bawaan 10, dengan nilai 0 berarti target dinonaktifkan.
2. WHEN pengguna mengubah Daily_Goal pada Dashboard atau halaman Settings, THE Aplikasi SHALL menyimpannya ke Settings_Store dan SHALL menolak nilai di luar rentang 0 sampai 200 serta nilai non-bilangan bulat dengan pesan galat.
3. THE Aplikasi SHALL menghitung jumlah jawaban sebuah Local_Day sebagai jumlah Answer_Record dengan `mode` `practice` atau `exam` yang `ts`-nya jatuh pada Local_Day itu.
4. THE Aplikasi SHALL mengabaikan Answer_Record yang `ts`-nya lebih dari 5 menit setelah waktu perangkat saat ini.
5. WHEN pengguna membuka Dashboard, THE Aplikasi SHALL menampilkan jumlah jawaban hari ini terhadap Daily_Goal dengan bilah kemajuan dan Streak dalam hari.
6. WHILE Daily_Goal lebih dari 0, THE Aplikasi SHALL menganggap sebuah Local_Day memenuhi target IF jumlah jawaban hari itu sedikitnya sama dengan Daily_Goal.
7. WHILE Daily_Goal bernilai 0, THE Aplikasi SHALL menganggap sebuah Local_Day aktif IF jumlah jawaban hari itu sedikitnya 1.
8. THE Aplikasi SHALL menghitung Streak sebagai jumlah Local_Day berturut-turut yang memenuhi target, dihitung mundur dari hari ini bila hari ini sudah memenuhi target, atau dari kemarin bila hari ini belum memenuhi target.
9. IF kemarin dan hari ini sama-sama belum memenuhi target, THEN THE Aplikasi SHALL menampilkan Streak 0.
10. WHILE hari ini belum memenuhi target dan kemarin memenuhi target, THE Aplikasi SHALL mempertahankan Streak dan menampilkan sisa jawaban yang dibutuhkan untuk hari ini.
11. THE Aplikasi SHALL menghitung selisih hari memakai aritmetika tanggal kalender, sehingga pergantian waktu musim panas (DST) tidak melewatkan atau menggandakan sebuah Local_Day.
12. THE Aplikasi SHALL menentukan Local_Day sebuah Answer_Record dari `ts` dan zona waktu perangkat saat perhitungan.
13. WHEN pengguna mengubah Daily_Goal, THE Aplikasi SHALL menghitung ulang Streak seluruh riwayat dengan Daily_Goal baru dan SHALL menampilkan catatan bahwa perubahan berlaku surut.
14. WHEN pengguna menghapus sebuah sesi atau membuang sesi latihan, THE Aplikasi SHALL menghitung ulang jumlah jawaban harian dan Streak dari Answer_Record yang tersisa.
15. WHILE pengguna login, THE Aplikasi SHALL menyinkronkan `dailyGoal` lewat `PATCH /api/user/settings` dan SHALL menurunkan jumlah jawaban serta Streak dari `data.answers` hasil sinkronisasi, tanpa penyimpanan Streak terpisah.
16. IF dua perangkat mengubah `dailyGoal` secara bersamaan, THEN THE Sync_API SHALL menyimpan nilai dari permintaan yang diterima terakhir dan SHALL mengembalikan nilai akhir kepada klien.
17. IF belum ada Answer_Record, THEN THE Aplikasi SHALL menampilkan 0 dari Daily_Goal dan Streak 0.

### Requirement 7: Pemuatan lazy bank soal

**User Story:** As a pengguna dengan koneksi lambat, I want aplikasi terbuka cepat tanpa mengunduh seluruh bank soal, so that halaman pertama tampil tanpa menunggu 2 MB data soal.

#### Acceptance Criteria

1. WHEN `npm run build` selesai, THE Aplikasi SHALL menghasilkan Main_Chunk berukuran paling besar 460.800 byte mentah dan 143.360 byte gzip.
2. WHEN `npm run build` selesai, THE Aplikasi SHALL menghasilkan satu Domain_Chunk terpisah untuk setiap domain 1 sampai 4, dan Main_Chunk SHALL NOT memuat teks soal, opsi, atau penjelasan.
3. THE Question_Service SHALL menyediakan `loadDomain`, `loadAllQuestions`, `loadQuestionsByIds`, dan `getQuestion` yang mengembalikan Promise, serta `getQuestionSync` yang membaca dari cache.
4. WHEN `loadAllQuestions` dipanggil, THE Question_Service SHALL mengembalikan seluruh 1142 soal dengan urutan dan isi yang sama dengan bank soal yang sebelumnya dibundel (domain 1 sampai 4, urutan berkas).
5. WHEN `loadQuestionsByIds` dipanggil, THE Question_Service SHALL memuat hanya domain yang diperlukan, mempertahankan urutan `ids` masukan, dan membuang `id` yang tidak ada.
6. WHEN sebuah domain sudah dimuat, THE Question_Service SHALL mengembalikan array yang sama dari cache tanpa permintaan jaringan baru.
7. WHEN dua pemanggil meminta domain yang sama saat pemuatan berlangsung, THE Question_Service SHALL berbagi satu permintaan.
8. IF pemuatan sebuah domain gagal, THEN THE Question_Service SHALL menolak Promise, SHALL NOT menyimpan kegagalan itu di cache, dan SHALL mengizinkan pemanggilan ulang yang berhasil.
9. THE Aplikasi SHALL menyediakan Question_Index sebagai berkas hasil generasi di dalam Main_Chunk untuk menghitung jumlah soal total, per domain, dan per Task_Statement tanpa memuat Domain_Chunk.
10. IF isi Question_Index tidak sama dengan proyeksi bank soal saat ini, THEN THE Validator SHALL gagal dengan kode keluar bukan nol.
11. THE Aplikasi SHALL membaca soal secara asinkron pada halaman ExamIntro, PracticeSetup, PracticeSession, ExamRun, Results, Browse, MistakeBank, Weakness_Map, Flashcard, Review_Panel, DevReview, dan DevDashboard.
12. WHILE soal yang dibutuhkan sebuah halaman sedang dimuat, THE Aplikasi SHALL menampilkan keadaan pemuatan dengan `role="status"` dan SHALL NOT mengalihkan pengguna ke halaman lain.
13. IF pemuatan soal gagal, THEN THE Aplikasi SHALL menampilkan pesan galat dengan `role="alert"` dan tombol "Coba lagi" yang memanggil ulang pemuatan.
14. WHEN pengguna me-refresh halaman saat sesi latihan atau ujian aktif, THE Aplikasi SHALL memuat soal sesi itu dari `questionIds` tersimpan dan SHALL melanjutkan sesi tanpa kehilangan jawaban, dan `deadline` ujian SHALL tetap berupa timestamp absolut sehingga waktu pemuatan memakai waktu ujian.
15. WHEN pengguna menekan "Mulai ujian" pada ExamIntro, THE Aplikasi SHALL memuat seluruh domain sebelum membangun ujian 65 soal dengan bobot domain yang sama seperti sebelumnya.
16. THE Aplikasi SHALL memisahkan halaman admin (`DevDashboard`, `DevReview`) menjadi chunk rute tersendiri yang dimuat saat dibutuhkan.
17. WHEN peramban dalam keadaan idle setelah render pertama dan `navigator.connection.saveData` tidak bernilai `true`, THE Aplikasi SHALL memuat Domain_Chunk di latar belakang agar sesi berikutnya dapat berjalan tanpa jaringan.
18. IF permintaan chunk mengembalikan konten bukan JavaScript (misalnya `index.html` setelah deploy baru), THEN THE Aplikasi SHALL memperlakukannya sebagai kegagalan pemuatan dan menampilkan tombol "Muat ulang halaman".
19. THE Nginx SHALL menjawab `404` untuk permintaan berkas di bawah `/assets/` yang tidak ada, bukan `index.html`.
20. THE Bundle_Checker SHALL mencetak ukuran Main_Chunk serta setiap Domain_Chunk, dan IF Main_Chunk melebihi batas pada kriteria 1, THEN THE Bundle_Checker SHALL keluar dengan kode bukan nol.

### Requirement 8: Sinkronisasi dan keandalan data lintas fitur

**User Story:** As a pengguna yang belajar dari beberapa perangkat dan kadang tanpa jaringan, I want data jawaban, flashcard, dan pengaturan tidak hilang atau terhitung ganda, so that jadwal ulang, peta kelemahan, dan streak tetap akurat.

#### Acceptance Criteria

1. WHEN Sync_Client gagal mengirim catatan jawaban, Flash_Review, atau patch pengaturan karena jaringan atau status 5xx, THE Sync_Client SHALL menyimpan permintaan itu di Outbox per pengguna di `localStorage`.
2. WHEN `syncWithDatabase` berjalan, THE Sync_Client SHALL mengirim isi Outbox terlebih dulu, lalu mengambil `/api/user/full-state`, lalu menggabungkan sisa Outbox yang belum terkirim ke `data` sehingga jawaban yang dibuat saat offline tidak hilang.
3. WHEN peramban memicu peristiwa `online`, THE Sync_Client SHALL mengirim isi Outbox.
4. IF Sync_API menjawab 4xx untuk sebuah isi Outbox, THEN THE Sync_Client SHALL membuang isi itu dan mencatat peringatan di konsol.
5. WHEN `POST /api/user/answers/batch` menerima Answer_Record yang kunci `ts`, `mode`, dan `selected` terurutnya sudah ada pada `answers[qid]`, THE Sync_API SHALL mengabaikan duplikat itu dan SHALL NOT menambah `times_wrong` untuknya.
6. THE Sync_API SHALL menghitung `times_wrong` dari catatan salah yang tersimpan setelah penggabungan, bukan dengan penambahan kumulatif.
7. THE Sync_API SHALL menyediakan `PATCH /api/user/settings` yang menggabungkan kunci yang diizinkan (`theme`, `palette`, `dailyGoal`, `showIndonesian`) ke `user_progress.settings` tanpa menghapus kunci lain, dan SHALL menjawab 400 untuk kunci atau nilai yang tidak valid.
8. WHEN `POST /api/user/sync` dipanggil tanpa bidang `settings` atau `confusing`, THE Sync_API SHALL mempertahankan nilai tersimpan dari bidang yang tidak dikirim.
9. THE Sync_API SHALL menyediakan `POST /api/user/flash/batch` dengan isi `{ records: [{ qid, knew, ts }] }`, maksimum 200 catatan per permintaan, dieksekusi dalam satu transaksi dan idempoten terhadap `ts` dan `qid` yang sama.
10. THE `GET /api/user/full-state` SHALL mengembalikan `progress.flashReviews` selain data yang sudah ada.
11. WHEN data Guest dimigrasikan saat registrasi atau login pertama, THE Sync_Client SHALL mengirim `flashReviews` dan pengaturan baru lewat `POST /api/user/sync` dan SHALL menggabungkannya tanpa menghapus data server.
12. THE Aplikasi SHALL menyertakan `flashReviews` dan pengaturan baru pada ekspor dan impor cadangan, dan `normalizeData` SHALL menerima cadangan lama tanpa bidang baru.
13. WHEN pengguna menjalankan reset data atau logout, THE Aplikasi SHALL menghapus Outbox pengguna itu dan SHALL menghapus `flash_reviews` di server pada reset.
14. IF dua perangkat menambahkan Answer_Record berbeda untuk soal yang sama, THEN THE Sync_API SHALL menyimpan gabungan keduanya dan SHALL menghasilkan hasil yang sama terlepas dari urutan penerimaan.
