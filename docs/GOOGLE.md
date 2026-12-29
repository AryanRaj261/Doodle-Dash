# 🔍 Google Search Console & AdSense Guide

## Part 1: Google Search Console

### 1. Ownership Verification (Already Installed)
The HTML verification file is hosted at:
- Local file: `public/googlefdf4959a7c4f5390.html`
- Live URL: `https://doodle-dash-sand.vercel.app/googlefdf4959a7c4f5390.html`

In **Google Search Console**:
1. Add property → **URL prefix** → `https://doodle-dash-sand.vercel.app` (or your custom domain once connected).
2. Choose **HTML file** verification and click **Verify**.
3. Keep `public/googlefdf4959a7c4f5390.html` in `public/` permanently so verification stays active.

### 2. Indexing & SEO Essentials
1. **Inspect & Request Indexing:** In Search Console → **URL Inspection**, submit:
   - `https://doodle-dash-sand.vercel.app/`
   - `https://doodle-dash-sand.vercel.app/privacy.html`
   - `https://doodle-dash-sand.vercel.app/terms.html`
2. **Optional `robots.txt` & `sitemap.xml`:** Add `public/robots.txt` (allowing `/` and pointing to `Sitemap: https://<your-domain>/sitemap.xml`) and `public/sitemap.xml` listing `/`, `/privacy.html`, and `/terms.html`, then submit `sitemap.xml` under **Indexing → Sitemaps**.
3. **Meta description & Open Graph:** Add `<meta name="description">`, `og:title`, `og:description`, and `og:image` in `public/index.html` for rich search snippets and link previews when friends share invite links.
4. **Custom Domain (Recommended):** Connecting a dedicated domain (e.g. `doodledash.game`) improves brand trust, SEO ranking, and AdSense approval odds compared to a shared `.vercel.app` subdomain.

---

## Part 2: Google AdSense Readiness & Integration

### 1. Pre-Approval Checklist (What Google Reviews)
Before submitting your site to AdSense, confirm:
- [x] **Real, original content on the landing page:** Doodle Dash includes an **About Doodle Dash** overview, **How to Play & Rules**, and playable interactive content without requiring login.
- [x] **Required legal pages linked in the footer:**
  - Privacy Policy (`/privacy.html`) — *note: once AdSense is approved/enabled, update `/privacy.html` to disclose Google AdSense cookies, personalized ads, and Google's ad opt-out link (`https://adssettings.google.com`).*
  - Terms & Conditions + Copyright (`/terms.html`).
- [ ] **Custom top-level domain:** AdSense requires a root domain you own (not a `*.vercel.app` subdomain).
- [ ] **Clean navigation & zero broken links:** Verify `/`, `/privacy.html`, and `/terms.html` return `200 OK` with no console errors.
- [ ] **Organic traffic & uptime:** Allow Google to index the site and establish steady legitimate traffic before applying.

### 2. Adding AdSense Without Breaking CSP (`server.js`)
Doodle Dash currently enforces a strict `Content-Security-Policy` (`script-src 'self'`). When you add AdSense:

1. **Add `public/ads.txt`** with your publisher line from AdSense:
   ```text
   google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0
   ```
2. **Add the AdSense `<script async>` tag** in `public/index.html` `<head>`:
   ```html
   <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-XXXXXXXXXXXXXXXX" crossorigin="anonymous"></script>
   ```
3. **Update the CSP header in `server.js`** to allow Google's AdSense domains (`pagead2.googlesyndication.com`, `googleads.g.doubleclick.net`, `tpc.googlesyndication.com`, `ep1.adtrafficquality.google`, `ep2.adtrafficquality.google`) in `script-src`, `frame-src`, `img-src`, and `connect-src`.
4. **Place ads respectfully:** Keep ad units **only on the landing page** (below the Play card or beside the About/Rules cards) and never overlay ads on top of the active drawing canvas, word bar, or chat input — both for better player experience and to comply with AdSense's accidental-click policies.
5. **Consent (EEA/UK/Switzerland):** If you have visitors in the EU/UK, enable Google's built-in **Privacy & Messaging (GDPR / CMP)** banner in the AdSense dashboard.
