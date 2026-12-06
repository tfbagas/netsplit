# NetSplit

Offline-first Wi-Fi bill splitter and shared cashbook for web, Windows desktop, and Android.

## Download

Prebuilt Android APK installers are published on the [GitHub Releases](https://github.com/tfbagas/netsplit/releases) page (not in GitHub Packages).

- Latest release: [NetSplit v1.1.0](https://github.com/tfbagas/netsplit/releases/tag/v1.1.0)
- Direct Android APK: [NetSplit-v1.1.0-Android16.apk](https://github.com/tfbagas/netsplit/releases/download/v1.1.0/NetSplit-v1.1.0-Android16.apk)

## Core Features

- Local-first IndexedDB storage with zero cloud dependency or server cost
- Automated monthly billing split with configurable rounding rules and due-date tracking
- Local roster import from Excel (`.xlsx`, `.csv`), PDF schedules, and image OCR
- Direct WhatsApp reminder links and group summary copy
- PDF and Excel (`.xlsx`) financial report exports
- Direct LAN synchronization between desktop and Android devices plus `.netsplit` file transfer
- Bilingual interface (Indonesian and English) with Light and Dark themes

## Tech Stack

- Vite, React, TypeScript, and Tailwind CSS
- Dexie (IndexedDB) for local persistence
- SheetJS (`xlsx`), PDF.js (`pdfjs-dist`), and Tesseract.js for local file import and OCR
- jsPDF (`jspdf`, `jspdf-autotable`) and ExcelJS for report generation
- Capacitor for Android packaging and native bridges (file sharing, status bar, back navigation)
- Tauri for optional Windows desktop packaging and LAN host server

## Local Development

Install dependencies and start the Vite development server:

```bash
npm install
npm run dev
```

Build the production web bundle:

```bash
npm run build
```

Run type checking and linting:

```bash
npx tsc --noEmit
npm run lint
```

## Android Build (Capacitor)

Requirements: Node.js, JDK 21, and Android SDK (API 36).

Build the web bundle, sync assets and plugins to Android, and compile the debug APK:

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

On Windows PowerShell:

```powershell
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

The generated APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Prebuilt Android installers are published under GitHub Releases.

## License

MIT License. See [LICENSE](./LICENSE) for details.
