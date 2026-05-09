<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# YERLA AI

YERLA AI is a local print-on-demand workflow app for trend research, keyword analysis, design generation, approval, and Printify publishing.

## Run Locally

Prerequisite: Node.js

1. Install dependencies with `npm install`
2. Optionally create a local `.env` file with `GEMINI_API_KEY=your_key`
3. Start the app with `npm run dev`
4. Open `http://localhost:3000`

## Notes

- Gemini keys can also be added from the in-app Settings screen.
- Printify configuration is optional and only needed for publishing.
- In local dev, runtime app data is stored in the repo `data/` folder.
- In packaged Tauri builds on Windows, runtime app data is stored under `%APPDATA%\YERLA AI`.
- `src/store/dataSliceHelpers/` is frontend source code and is not related to runtime storage.
