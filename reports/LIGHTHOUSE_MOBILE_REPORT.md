# CyberSprint — Lighthouse Mobile Audit Report

- **Fresh Audit Date:** 2026-12-13 (`2026-12-13T14:38:26.008Z`)
- **Audited URL:** https://cybersprint-sigma.vercel.app/ *(Live deployed production site — does not yet include local Phase 1 accessibility edits)*
- **Tooling:** Lighthouse `v12.8.2` (default mobile throttling, headless Chrome)
- **Local Verification of Accessibility Fix:** Separate Lighthouse Accessibility run on local build (`http://localhost:4173/`) scored **100 / 100** (`0` failed audits).

---

## 1. Fresh Production Scores vs. Prior Comparison

| Category | Previous Audit (Today) | Fresh Production Re-Audit | Local Build (Post-Fix) |
| :--- | :---: | :---: | :---: |
| **Performance** | 98 | **98 / 100** | — |
| **Accessibility** | 98 | **98 / 100** | **100 / 100** |
| **Best Practices** | 100 | **100 / 100** | — |
| **SEO** | 100 | **100 / 100** | — |

---

## 2. Core Web Vitals & Performance Metrics (Production Mobile)

| Metric | Value | Numeric Value | Audit Score |
| :--- | :---: | :---: | :---: |
| **First Contentful Paint (FCP)** | **1.8 s** | `1773.75 ms` | `0.90` |
| **Largest Contentful Paint (LCP)** | **2.2 s** | `2223.75 ms` | `0.94` |
| **Total Blocking Time (TBT)** | **30 ms** | `30 ms` | `1.00` |
| **Cumulative Layout Shift (CLS)** | **0** | `0` | `1.00` |
| **Speed Index** | **1.8 s** | `1773.75 ms` | `1.00` |
| **Time to Interactive (TTI)** | **2.8 s** | `2753.75 ms` | `0.97` |

---

## 3. Failed Audits on Deployed Production Site
1. **`heading-order`** & **`label-content-name-mismatch`** (Accessibility `98`) — Fixed locally in `StartScreen.jsx` and `MuteToggle.jsx` (verified **100 / 100** on `http://localhost:4173/`); awaiting Vercel redeploy.
2. **`render-blocking-resources`** (`Est savings: 300 ms`, `assets/index-Bnlud7FP.css`).
3. **`unused-css-rules`** (`Est savings: 19 KiB`) & **`unused-javascript`** (`Est savings: 37 KiB`).
4. **`uses-http2` / `modern-http-insight`** (`9 requests` observed on `http/1.1`, `Est savings: 380 ms`).
