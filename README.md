# Study Tracker

A minimalist, mobile-first Progressive Web App for daily study direction and progress tracking. Zero backend, zero accounts, zero build step — plain HTML, CSS, ES modules, `manifest.json`, and `sw.js`.

## Features

- **Today**
  - Current date and quiet 7-day consistency dot strip
  - Editable North Star focus line
  - Fast daily to-do list with optional subject tag, pin/star priority, inline edit, delete, clear completed, and one-click rollover for unfinished past tasks
  - Study progress snapshot with progress bars, target countdowns, and a `+ Today` bridge for each subject's next milestone
- **Studying**
  - Add, edit, and delete subjects with optional target date, resource link, and short note
  - Milestone checklists with add, inline edit, reorder, and delete
  - Automatic progress calculation (`completed / total · pct%`)
  - One-click `+ Today` button on each subject's next uncompleted milestone
- **Settings**
  - Light / Dark theme toggle
  - Export and import JSON backups
  - Stored automatically in `localStorage` and cached offline via Service Worker

## Local Preview

Serve the folder over HTTP (Service Workers require `http://localhost` or HTTPS):

```sh
npx serve .
# or
python -m http.server 8000
```

## Run Tests

```sh
node test.mjs
```

## Deploy

Since this is a static folder with no build step, deploy the `Study-Tracker` directory directly:

- **Vercel:** Import the repo and set the Root Directory to `Study-Tracker` (Framework Preset: *Other*, leave build command empty, output directory `.`).
- **Netlify:** Drag and drop the `Study-Tracker` folder onto Netlify Drop, or connect the repo with Publish Directory `Study-Tracker` and no build command.
- **GitHub Pages:** Push to GitHub, open **Settings → Pages**, and deploy from the branch/folder containing `Study-Tracker` (the included `.nojekyll` file ensures all files serve as-is).

## Install on Mobile ("Add to Home Screen")

- **iOS (Safari):** Open the deployed HTTPS URL → tap **Share** → **Add to Home Screen** → **Add**.
- **Android (Chrome):** Open the deployed HTTPS URL → tap the **⋮** menu → **Add to Home screen** / **Install app**.
