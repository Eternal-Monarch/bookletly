# Bookletly — PDF to Booklet

Turn any PDF into a print-ready booklet. Runs entirely in the browser: nothing is uploaded.

## LINK

https://eternal-monarch.github.io/bookletly/

## Files
- `index.html` — page structure
- `style.css` — design, themes, light/dark, animation
- `app.js` — booklet engine, local accounts, history, profile
- `pdf-lib.min.js` — PDF library (bundled, works offline)

## Features
- Booklet imposition for A4 / Letter / A3, left or right binding
- Optional page numbers at the bottom of every page (so you can arrange the pages after printing)
- Scale to fit, fold line, live sheet preview
- 6 themes (Violet, Ocean, Sunset, Forest, Rose, Mono) + light/dark mode
- Local accounts (sign up / log in / log out) with profile photo
- Per-user history: every booklet you make is saved and can be downloaded again

## Host on GitHub Pages
1. Create a repo and upload all four files.
2. Settings → Pages → Deploy from branch → `main` / root.
3. Open `https://<username>.github.io/<repo>/`.

## Credits
Designed & developed by Subhasish Dutta. Proudly made in Bangladesh.

## Printing
Landscape · double-sided · flip on short edge · 100% scale. Fold the stack in half.

## Notes on local accounts
Accounts, photos and history live in this browser's IndexedDB on this device only. There is no server, so
they do not sync between devices, and clearing site data removes them. Passwords are salted and hashed
(PBKDF2) before being stored.   




