# GymLog — Offline-First Android Fitness Tracker

**GymLog** is a minimal, local-only Android fitness tracking application built with **React Native**, **Expo SDK 58**, **TypeScript**, **Expo Router**, and **SQLite**.

Every feature — workouts, templates, exercise library, local camera/gallery photos, set logging, rest timer, progress charts, rule-based strength progression coach, and JSON backup/restore — works **100% offline** with no account, cloud database, or internet connection required.

## Core Features

- **5-tab mobile navigation** optimized for Android & Samsung Galaxy A35 (`Home`, `Workouts`, `Exercises`, `Progress`, `Profile`)
- **Truthful Dashboard** — shows real SQLite statistics only (never fabricated sample workouts)
- **Fast inline Workout Logging** — edit weight, reps, RPE, duration, warmup flag, notes, duplicate sets, auto-fill from previous session, resume unfinished workouts, sticky Rest Timer with haptics
- **Templates & Splits** — 6 default splits (`Push`, `Pull`, `Legs`, `Upper Body`, `Lower Body`, `Full Body`) plus unlimited custom templates
- **Exercise Library + Local Photos** — 37 seeded exercises across 11 muscle groups, searchable/filterable by name/muscle/equipment, custom exercise creation, camera & gallery photo storage persisted in app-managed local directory
- **Progress Analytics (SVG)** — weight, estimated 1RM (Epley, ≤12 reps), reps, volume (`Weight × Reps × Sets`), duration, weekly workout frequency, muscle-group set breakdown, timeframe filters (`7D`, `30D`, `3M`, `6M`, `ALL`)
- **Offline Rule-Based Strength Coach** — analyzes weights, reps, sets, RPE, and consistency with configurable rep ranges, increments, and RPE ceiling; clearly distinguishes **Confirmed PR**, **Calculated Estimate**, and **Suggested Target**
- **Local Backup & Restore** — schema-validated JSON export/import (merge or replace), optional base64 photo embedding (up to 1.5 MB per image), and clear-all-data safety confirmation

## Project Structure

```text
src/
  app/                 # Expo Router screens
    _layout.tsx        # SQLiteProvider + Theme/Settings/RestTimer + Stack
    (tabs)/            # 5 primary bottom tabs (Home, Workouts, Exercises, Progress, Profile)
    workout/           # New workout + active/historical set logging screen
    template/          # Create/edit custom templates
    exercise/          # Exercise detail + photo manager + create/edit form
    history/           # Searchable workout history
    coach/             # Full offline Strength Coach dashboard
  components/          # UI primitives, SVG charts, RestTimerBar, ExercisePickerModal
  context/             # AppContext (settings, theme, refresh bus, global rest timer)
  db/                  # SQLite schema/migrations, seed data, photo storage, CRUD repository
  domain/              # Pure TS engines (units, calculations, PRs, Strength Coach, backup validator)
  theme/               # Obsidian dark & light design tokens
  types/               # TypeScript data models
  utils/               # ID helper
tests/                 # Automated unit tests for core domain logic
docs/DATABASE.md       # Normalized SQLite architecture & migration guide
```

## Development & Verification

```bash
npm install
npx expo start
```

TypeScript check and unit tests:

```bash
npx tsc --noEmit
node scripts/run-tests.mjs
```

*(Or add `tsc` + `node --test` directly — see `package.json` scripts.)*

## Building an Installable Android APK (Samsung Galaxy A35)

`eas.json` is pre-configured so both `preview` and `production` profiles output a direct-install **APK** (`"buildType": "apk"`), not just an AAB.

1. Log in to Expo:
   ```bash
   npx eas-cli@latest login
   ```
2. Build the APK in the cloud (no local Android Studio required):
   ```bash
   npx eas-cli@latest build --platform android --profile preview
   ```
   *(Or `--profile production` for a release-signed APK.)*
3. Download the `.apk` from the EAS build link directly onto your Samsung Galaxy A35.
4. Open the file, allow **Install unknown apps** for your browser/Files app if prompted, and install **GymLog**.

## Local Architecture Documentation

See [docs/DATABASE.md](docs/DATABASE.md) for the complete normalized SQLite schema, ER diagram, foreign keys, indexes, migration strategy, and local photo storage design.
