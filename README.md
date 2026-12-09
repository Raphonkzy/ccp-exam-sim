# AWS Certified Cloud Practitioner (CLF-C02) Exam Simulator

[![Live Website](https://img.shields.io/badge/Live%20Website-ccp.raphonkzy.web.id-0284c7?style=flat-square&logo=google-chrome&logoColor=white)](https://ccp.raphonkzy.web.id/)
[![AWS CLF-C02](https://img.shields.io/badge/AWS-CLF--C02-FF9900?style=flat-square&logo=amazon-aws&logoColor=white)](https://aws.amazon.com/certification/certified-cloud-practitioner/)
[![Questions](https://img.shields.io/badge/Questions-1%2C142-10b981?style=flat-square)](https://ccp.raphonkzy.web.id/)

> Interactive exam simulator and study hub for the AWS Certified Cloud Practitioner certification.
>
> 🌐 **Live Website**: [https://ccp.raphonkzy.web.id/](https://ccp.raphonkzy.web.id/)

---

## Overview

An interactive exam simulation and study platform built for the **AWS Certified Cloud Practitioner (CLF-C02)** exam. It features **1,142 scenario-based questions** aligned with the four core AWS exam domains:

- **Domain 1**: Cloud Concepts (24%)
- **Domain 2**: Security and Compliance (30%)
- **Domain 3**: Cloud Technology and Services (34%)
- **Domain 4**: Billing, Pricing, and Support (12%)

---

## Live Website

The app is live and freely accessible at:

👉 **[https://ccp.raphonkzy.web.id/](https://ccp.raphonkzy.web.id/)**

---

## Key Features

- **1,142 Questions**: Comprehensive question bank with detailed rationales for correct and incorrect choices.
- **Practice Mode**: Instant answer feedback, domain filters, full-text search, and bookmarking.
- **Timed Exam Simulation**: 65-question timed mock exam matching the official AWS format, with question flagging and post-test score review.
- **Mistake Bank & Analytics**: Automatic tracking of incorrect answers and review breakdown by domain.
- **12 Custom Color Themes**: Handcrafted accessible themes including the default *Oxford Navy & Gilded Amber*, *Tokyo Midnight*, *Emerald Pine*, and more.
- **Local-First**: Progress, bookmarks, and attempts save locally in your browser with zero sign-up required.

### Learning features

- **Weakness map** (`/weakness`): accuracy per domain and per task statement (19 areas). Areas with fewer than 5 attempts are not rated, and areas below 70% are marked weak. You can start a practice set from a weak area.
- **Spaced repetition review**: questions you answer wrong are scheduled for review. The *To review* tab of the Mistake Bank and a card on the dashboard list what is due. Intervals are 1, 3, 7 and 21 days, after which the question counts as learned.
- **Indonesian explanations**: a toggle shows explanations, per-option explanations and the key concept in Indonesian. Questions and answer options always stay in English, as in the real exam. Technical terms listed in the glossary (service names, Region, Availability Zone, and so on) are kept in English.
- **Comparison cards** (`/compare`): 10 cards that compare easily confused services, for example SQS vs SNS vs EventBridge or the AWS cost tools. Each card has "use when" lists, sources on AWS hosts, and related questions. The review panel links to the matching card.
- **Flashcards** (`/flashcards`): decks per domain or task statement, 20 cards per session by default. The front is the question, the back is the key concept and the correct answer. Due cards come first.
- **Daily goal and streak**: set the goal in Settings, Study tab. The dashboard shows progress for today and the current streak.
- **Lazy loading per domain**: translations and comparison cards load as separate chunks, and the main chunk stays within a size budget (see `check:bundle` below).

### Reading-focused UI

- **Atkinson Hyperlegible Next** is used for all text. It was designed by the Braille Institute so that similar glyphs (I/l/1, O/0, rn/m) stay distinct, which matters for names such as IAM, S3 and EC2.
- **Atkinson Hyperlegible Mono** is used only for option letters, timers and counts, so digits line up.
- Long explanations use a 17px size, 1.7 line height and about 68 characters per line.
- 12 color palettes, chosen in Settings. The palette accent marks the current place only (active navigation, progress fill) and is never used as a text background.

---

## Local Development

```bash
# Clone the repository
git clone https://github.com/Raphonkzy/ccp-exam-sim.git

# Install dependencies
npm install

# Start the local development server
npm run dev
```

### npm scripts

Content scripts use `tsx` and read the question bank under `src/data`.

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Type-check with `tsc -b`, then build with Vite into `dist/`. |
| `npm run test` | Run the frontend tests once with Vitest. |
| `npm run lint` | Run oxlint. |
| `npm run validate` | Validate the whole bank: schema, structure, duplicates, distribution, translations, comparison cards and the question index. |
| `npm run gen:index` | Regenerate `src/data/questionIndex.json`. Run it after the bank changes; `validate` fails when the index is out of date. |
| `npm run check:bundle` | After `build`, check the main chunk against the budget of 460,800 bytes raw and 143,360 bytes gzip. Exits with code 1 when exceeded. `-- --report` only prints sizes. |
| `npm run check:quick` | Fast per-question check with the same rules as `validate`. Options: `--ids`, `--domain`, `--ts`, `--changed` (default), `--all`. |
| `npm run audit:explanations` | Read-only audit of explanations. Writes `scripts/out/explanation-audit.json`. |
| `npm run fix:report` | Read-only report of duplicate clusters and distribution. Writes `scripts/out/fix-report.json`. |
| `npm run translate:extract` | Export a translation batch to `scripts/out/translate/`. |
| `npm run translate:merge` | Validate and merge a filled batch. `-- <batch> --check` validates only. `-- --status` shows stale entries and coverage per domain and batch. |
| `npm run suggest:glossary` | Suggest candidate terms for the English-only glossary. |
| `npm run suggest:related` | Rank questions that could be related to a comparison card. |
| `npm run check:links` | Check source URLs of comparison cards and a sample of questions. Needs network and is not part of `validate`. |

Backend tests (from `backend/`) need a Postgres database. Set `TEST_DATABASE_URL`, or the tests fall back to `DATABASE_URL` and then to the defaults built from `POSTGRES_*`:

```bash
cd backend
npm install
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/ccp_test npm test
```

### Authoring workflows

**Indonesian translation** (batches T1 to T20, defined in `scripts/lib/translateBatch.ts`)

1. `npm run translate:extract -- T1` writes `T1.source.json` (read-only reference with the English text and glossary terms) and `T1.json` (work file) in `scripts/out/translate/`. Add `--force` to overwrite an existing work file.
2. Fill `explanation`, `optionExplanations` and `keyConcept` in `T1.json`. Keep glossary terms in English.
3. `npm run translate:merge -- T1 --check` validates without writing. Fix reported errors.
4. `npm run translate:merge -- T1` merges the batch into `src/data/translations/id/dN.json`. A batch that fails validation is rejected.
5. `npm run translate:merge -- --status` shows coverage, then run `npm run validate`.

**Comparison card**

1. Run `npm run suggest:related -- <card-id>` (or `-- "Service A" "Service B"`) to list candidate questions.
2. Add the card to one of the files in `src/data/comparisons/` (`monitoring-security.json`, `integration-storage-db.json`, `cost-support.json`). Each service needs every dimension, sources must be on AWS hosts, `verifiedAt` must have a valid format, and `relatedQuestionIds` needs at least 3 existing ids. Copy the chosen ids by hand.
3. Run `npm run validate`, which also checks that card ids are unique and that the required card groups exist.
4. Optionally run `npm run check:links` to confirm the sources still resolve.

---

## Environment Variables

Copy `.env.example` to `.env`. Variables used by the backend:

| Variable | Purpose |
| --- | --- |
| `IP_HASH_SALT` | Salt for hashing visitor IPs. **Required in production**: the server refuses to start when it is empty. Generate with `openssl rand -hex 32`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | SMTP settings for password reset emails. When `SMTP_HOST` is empty, no email is sent. |
| `FRONTEND_URL` | Base URL used in the reset link. |
| `EXPOSE_RESET_TOKEN` | Set to `true` on a homelab without SMTP to return the reset token in the API response. Insecure on public hosts. Default `false`. |
| `RATE_LIMIT_AUTH_MAX`, `RATE_LIMIT_AUTH_WINDOW_MS` | Auth endpoints limit. Defaults: 20 requests per 15 minutes per IP. |
| `RATE_LIMIT_PING_MAX`, `RATE_LIMIT_PING_WINDOW_MS` | `/api/visitors/ping` limit. Defaults: 120 requests per minute per IP. |
| `RATE_LIMIT_DISABLED` | Set to `true` to turn rate limiting off (the backend tests do this). |

The `RATE_LIMIT_*` variables are read by the backend but are not listed in `.env.example` or passed through `docker-compose.yml`. `POSTGRES_*`, `SESSION_SECRET`, `ADMIN_EMAIL`, `HOST_PORT` and `COOKIE_SECURE` are also in `.env.example`.

---

## Author

Made by **raphonkzy** — [https://ccp.raphonkzy.web.id/](https://ccp.raphonkzy.web.id/)

---

> ⚠️ **Disclaimer**: This is an independent, unofficial study tool. It is not affiliated with, authorized by, or endorsed by Amazon Web Services (AWS) or Amazon.com, Inc.
