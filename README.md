# Urban Air Quality Assistant

**Challenge 6: Urban Air Quality Assistant** — A full-stack, accessible, and Gen AI–powered urban environmental intelligence platform providing real-time Air Quality Index (AQI) monitoring, WHO 2021 pollutant analytics, 24-hour cleanest-window forecasting, personalized health advisories, and an interactive Air Quality Expert Assistant.

---

## Problem Statement & Solution Overview

### The Problem
Urban residents—especially commuters, outdoor athletes, children, older adults, and people with asthma or cardiovascular conditions—lack actionable, hyper-relevant air quality guidance. Raw AQI numbers alone do not explain **which** pollutant is driving risk, **how** concentrations compare to World Health Organization (WHO 2021) guidelines, or **when** the cleanest hours of the day occur for outdoor activity.

### The Solution
The **Urban Air Quality Assistant** combines live atmospheric telemetry with deterministic environmental science and Generative AI:
- **Live City Search & Geolocation**: Instant global city lookup via Open-Meteo Geocoding with curated urban presets and bounded in-memory caching.
- **US EPA AQI & WHO 2021 Pollutant Breakdown**: Normalizes PM2.5, PM10, NO₂, O₃, SO₂, and CO against WHO 2021 24-hour guideline thresholds and identifies the dominant pollutant.
- **Cleanest 3-Hour Outdoor Window**: Evaluates the upcoming 24-hour hourly forecast to recommend the lowest-exposure 3-hour window for exercise or commutes.
- **5 Tailored Urban Risk Profiles**: Dynamic health advisories and mask recommendations for *General Urban Public*, *Asthma & Respiratory Care*, *Children & Older Adults*, *Runners & Outdoor Athletes*, and *Urban Commuters*.
- **AI Air Quality Assistant & Executive Briefing**: Context-aware Q&A and structured daily briefings powered by Google Gemini with a zero-downtime deterministic Air Quality Expert Engine fallback.

---

## Architecture & Tech Stack

```
┌───────────────────────────────────────────────────────────────────┐
│                      React 18 + Vite Frontend                     │
│  Semantic Landmarks • Light/Dark Theme • ARIA Live • Recharts/SVG │
└───────────────────────────────┬───────────────────────────────────┘
                                │ REST / JSON (/api/*)
┌───────────────────────────────▼───────────────────────────────────┐
│                    Express 4 + TypeScript API                     │
│  Helmet • CORS • Rate Limiter • Zod Validation • TtlCache (LRU)   │
├───────────────────────────────┬───────────────────────────────────┤
│  Open-Meteo Air Quality &     │  Gen AI Service                   │
│  Geocoding APIs (+ Baseline)  │  Gemini API + Expert Fallback     │
└───────────────────────────────┴───────────────────────────────────┘
```

- **Frontend**: React 18, TypeScript (strict), Vite 6, Lucide Icons, custom responsive CSS with light/dark theme tokens.
- **Backend**: Node.js 20+, Express 4, Zod schema validation, Helmet security headers, `express-rate-limit`, `cors`.
- **Shared Domain Logic**: `src/shared/aqi.ts` and `src/shared/types.ts` shared across client and server for consistent AQI classification, WHO normalization, and advisory generation.
- **Testing**: Vitest 2, Supertest, React Testing Library, `@testing-library/jest-dom`, `jsdom`.

---

## Gen AI Integration

The assistant supports two seamless execution modes via `src/server/services/ai.ts`:

1. **Google Gemini API (`GEMINI_API_KEY` configured)**:
   - Sends structured city telemetry (US AQI, dominant pollutant, WHO % exceedances, cleanest 3-hour window, and active user risk profile) to Gemini (`gemini-2.5-flash` by default).
   - Enforces strict timeout, input length limits, and safe error handling.
2. **Deterministic Air Quality Expert Engine (Automatic Fallback)**:
   - When `GEMINI_API_KEY` is omitted—or if the upstream Gemini API is unavailable or rate-limited—the backend automatically falls back to a deterministic, evidence-based Air Quality Expert Engine.
   - Guarantees 100% availability for demos, CI, and offline/air-gapped environments while clearly reporting `provider: 'gemini' | 'expert-engine'` in API responses.

---

## Security, Efficiency, Testing & Accessibility

- **Security-First**:
  - `helmet` sets strict HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, etc.).
  - Strict `zod` validation on all query parameters and request bodies (`/api/cities/search`, `/api/air-quality`, `/api/ai/chat`, `/api/ai/briefing`).
  - Rate limiting via `express-rate-limit` and explicit `ALLOWED_ORIGIN` CORS policy.
  - Zero hardcoded secrets; all keys loaded from environment variables.
  - Safe React rendering with no `dangerouslySetInnerHTML`.
- **Efficiency**:
  - Bounded `TtlCache` with per-entry TTL and LRU eviction prevents redundant upstream API calls.
  - Parallel upstream data fetching and graceful fallback baseline data if Open-Meteo is unreachable.
- **Testing**:
  - Unit tests for AQI boundaries, WHO pollutant normalization, 3-hour window finder, and all 5 risk profiles (`tests/aqi.test.ts`).
  - Fake-timer unit tests for `TtlCache` TTL expiration, LRU eviction, and pruning (`tests/cache.test.ts`).
  - Supertest API integration tests with mocked `fetch` (`tests/api.test.ts`).
  - React Testing Library accessibility & interaction tests (`tests/App.test.tsx`).
- **Accessibility (WCAG 2.1 AA)**:
  - Semantic HTML landmarks (`banner`, `main`, `contentinfo`), skip-to-content link, logical heading hierarchy, keyboard-navigable controls, `aria-live` status announcements, and high-contrast light/dark themes.

---

## Local Setup

### Prerequisites
- **Node.js** `>= 20.0.0`
- **npm** `>= 10.0.0`

### Installation
```bash
git clone <repository-url>
cd urban-air-quality-assistant
npm install
cp .env.example .env
```

### Environment Variables
| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3001` | Express API server port |
| `NODE_ENV` | `development` | Runtime environment (`development` \| `production`) |
| `ALLOWED_ORIGIN` | `http://localhost:5173` | Allowed CORS origin for the frontend |
| `GEMINI_API_KEY` | *(empty)* | Optional Google Gemini API key; falls back to Expert Engine if omitted |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model identifier |

### Available Scripts
| Command | Description |
| --- | --- |
| `npm run dev` | Start both Express API (`:3001`) and Vite dev server (`:5173`) concurrently |
| `npm run dev:server` | Start Express API with `tsx watch` |
| `npm run dev:client` | Start Vite frontend dev server |
| `npm run typecheck` | Run strict TypeScript typechecking (`tsc --noEmit`) |
| `npm test` | Run the full Vitest test suite once |
| `npm run test:coverage` | Run Vitest with V8 coverage reporting |
| `npm run build` | Build production client (`dist/client`) and server (`dist/server`) bundles |
| `npm start` | Start the compiled production server (`node dist/server/server/index.js`) |

---

## Deployment Guide

### Render / Railway (Single Full-Stack Service)
1. **Build Command**: `npm ci && npm run build`
2. **Start Command**: `npm start`
3. **Environment Variables**: Set `NODE_ENV=production`, `PORT=3001` (or platform-assigned), `ALLOWED_ORIGIN=https://your-app-domain`, and optionally `GEMINI_API_KEY`.

### Vercel (Frontend + API) or Split Deployment
- Deploy `npm run build:client` (`dist/client`) to Vercel/Netlify/Cloudflare Pages and set `ALLOWED_ORIGIN` on the backend to your frontend URL.

### Docker-Ready Setup
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
EXPOSE 3001
CMD ["npm", "start"]
```
