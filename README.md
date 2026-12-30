# Instagram Wrapped (100% Backend-Less)

A privacy-first, Spotify Wrapped-style **Instagram Wrapped** web app that runs **100% in the browser** with **zero backend, zero server uploads, and zero dependencies**.

Handles **multi-GB Instagram export `.zip` files** using a custom **ZIP / ZIP64 Central Directory streaming reader** (`File.slice()` + native `DecompressionStream('deflate-raw')`) that skips giant videos and photos completely and reads only the tiny `.json` files straight from disk!

## Features
- **100% Private & Client-Side** — your Instagram ZIP never leaves your device.
- **Multi-GB ZIP64 Ready** — opens 5–10+ GB exports in milliseconds with low RAM usage.
- **Unzipped Folder Support** — works with either `.zip` files or extracted folders.
- **Download Standalone `.html`** — exports your personalized Wrapped as a single offline HTML file you can save or share.
- **15 Interactive Story Cards** — Top DMs, #1 Rank Breakdown, All-Time Totals, Unofficial Bestie & One-Sided Likes, Tap-to-Reveal Search History Shame, Ex/Frenemy Tracker, Texting Ratio (Simp Score), Brainrot Vocabulary, Late-Night Confessions, Voice Notes, Doomscroll Distance, Ad Victim Profile, Content & Ego, and Bonus Extras.
- **Source File Citations** — every metric cites the exact Instagram export `.json` file it came from.

## How to Deploy to GitHub + Vercel
1. Create a new repository on GitHub and push this folder:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Instagram Wrapped app"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/instagram-wrapped.git
   git push -u origin main
   ```
2. Go to [vercel.com](https://vercel.com), click **Add New → Project**, and import your GitHub repository.
3. Leave the **Framework Preset** as `Other` (no build command needed!).
4. Click **Deploy** — your live Instagram Wrapped website is ready!

## Author
Solely designed & developed by **Solez-ai** — [solez.me](https://solez.me)

## Browser Compatibility
Requires a modern browser with native `DecompressionStream` support (Chrome 80+, Edge 80+, Firefox 113+, Safari 16.4+).
