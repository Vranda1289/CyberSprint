# CyberSprint — Lighthouse Desktop Audit Report

- **Fresh Audit Date:** 2026-12-13 (`2026-12-13T14:37:29.540Z`)
- **Audited URL:** https://cybersprint-sigma.vercel.app/ *(Live deployed production site — does not yet include local Phase 1 accessibility edits)*
- **Tooling:** Lighthouse `v12.8.2` (`--preset=desktop`, headless Chrome)
- **Local Verification of Accessibility Fix:** Separate Lighthouse Accessibility run on local build (`http://localhost:4173/`) scored **100 / 100** (`0` failed audits).

---

## 1. Fresh Production Scores vs. Prior Comparison

| Category | Previous Audit (Today) | Fresh Production Re-Audit | Local Build (Post-Fix) |
| :--- | :---: | :---: | :---: |
| **Performance** | 92 | **99 / 100** | — |
| **Accessibility** | 98 | **98 / 100** | **100 / 100** |
| **Best Practices** | 100 | **100 / 100** | — |
| **SEO** | 100 | **100 / 100** | — |

---

## 2. Core Web Vitals & Performance Metrics (Production Desktop)

| Metric | Value | Numeric Value | Audit Score |
| :--- | :---: | :---: | :---: |
| **First Contentful Paint (FCP)** | **0.7 s** | `712.99 ms` | `0.97` |
| **Largest Contentful Paint (LCP)** | **0.9 s** | `858.74 ms` | `0.97` |
| **Total Blocking Time (TBT)** | **0 ms** | `0 ms` | `1.00` |
| **Cumulative Layout Shift (CLS)** | **0.004** | `0.00429` | `1.00` |
| **Speed Index** | **0.8 s** | `832.01 ms` | `0.99` |
| **Time to Interactive (TTI)** | **0.9 s** | `858.99 ms` | `1.00` |

---

## 3. Failed Audits on Deployed Production Site
1. **`heading-order`** & **`label-content-name-mismatch`** (Accessibility `98`) — Fixed locally in `StartScreen.jsx` and `MuteToggle.jsx` (verified **100 / 100** on `http://localhost:4173/`); awaiting Vercel redeploy.
2. **`render-blocking-resources`** (`Est savings: 140 ms`, `assets/index-Bnlud7FP.css`).
3. **`unused-css-rules`** (`Est savings: 19 KiB`) & **`unused-javascript`** (`Est savings: 37 KiB`).
4. **`uses-http2` / `modern-http-insight`** (`9 requests` observed on `http/1.1`, `Est savings: 240 ms`).
