📖 **Full README:** [View the documentation on GitHub](https://github.com/KintaGen)

🚀 **Live Demo:** [https://kintagendemo.vercel.app/](https://kintagendemo.vercel.app/)

**Notion:** [View the documentation on Notion](https://kintagen-project.notion.site/Immutable-Scientific-Logbook-293b3c79252a80b4b681c1149473d486?pvs=74)

---

# KintaGen UI (Frontend and Serverless functions)

> The user interface for KintaGen, a decentralized scientific logbook on the Flow blockchain.

This repository contains the complete frontend application for the KintaGen platform. It provides the user-facing interface for all on-chain and off-chain interactions, acting as the primary gateway for scientists to create, manage, and verify their research history.

KintaGen runs GC-MS and LD50 analyses on a Python worker (queued with QStash, hosted on Vercel), logging results to Flow NFTs & IPFS. **Integrated with Nostr, it adds decentralized profiles and encryption to securely link private data to public on-chain provenance.**

The application is built with a "tool-first, crypto-second" philosophy, offering a full suite of analysis features in a wallet-free "Demo Mode" to ensure a frictionless onboarding experience.

### Key Features Implemented in This UI:

*   **Decentralized Researcher Profiles (Nostr):** Uses the Nostr protocol to generate deterministic identities derived from the user's Flow wallet. Researchers can maintain a portable, censorship-resistant profile with academic links (ORCID, Lattes, LinkedIn) that exists independently of the KintaGen platform.
*   **Secure Data Vault (NIP-44 Encryption):** Allows scientists to encrypt sensitive raw data (CSV, PDF) client-side using their Nostr private keys. The encrypted data is pinned to IPFS and linked to the public blockchain log, ensuring that while the *provenance* is public, the *content* remains accessible only to the owner and authorized peers.
*   **Project Minting:** A user interface for creating new scientific projects by minting them as unique NFTs on the Flow blockchain.
*   **Analysis Execution:** Forms for uploading raw scientific data (`.mzML`/`.mzML.gz`, `.csv`/`.tsv`/`.xlsx`) and running server-side Python analyses for GC-MS (peak detection, identification, sample comparison) and LD50 dose-response.
*   **On-Chain Logging:** A guided process for taking the results of a completed analysis, packaging them into a standardized IPFS artifact (including `metadata.json`), and permanently logging them to the corresponding project NFT.
*   **Field Observations:** A dedicated module for logging qualitative data, including notes, custom attributes, photos, and geospatial map data.
*   **Public Logbook Viewer:** A shareable, public page that fetches and displays the full, immutable on-chain history for any project NFT, making scientific progress transparent and accessible to anyone.
*   **Cryptographic Verification:** A tool that allows any user to verify the integrity of an original input data file by comparing its hash against the permanent record stored in the on-chain `metadata.json`.

---

## How the pieces fit

| Piece | Role |
| :--- | :--- |
| **Nostr** | Identity and privacy: a portable researcher profile, NIP-44 encryption of private data, and data-sharing requests between researchers as encrypted messages. |
| **Flow blockchain** | The logbook: each project is an NFT, and every logged analysis or observation is a permanent entry with the hash of its input data. |
| **IPFS (Pinata)** | Storage: result artifacts and encrypted files. The chain keeps their address and hashes. |
| **Analysis scripts** | A Python worker ([kintagen-r-api](https://github.com/KintaGen)) runs GC-MS and LD50 analyses. `/api/jobs/create` queues each job in QStash, the worker posts the result to `/api/jobs/update`, and the browser polls `/api/jobs/status/<id>` (job state in Redis). |
| **AI (planned)** | Not built yet. Planned: written summaries of analysis results, help interpreting identifications, and an assistant over a project's logbook. |

### Analysis worker on Vercel

The worker is a separate Vercel project (FastAPI). Set `NODE_WORKER_URL` to its URL and use the same `WORKER_SECRET` in both projects; the worker's README lists its settings. The worker answers QStash only when the analysis has finished, so one job must fit in the function's time limit (300 s by default, `WORKER_TIMEOUT_SECONDS`). `/api/jobs/update` accepts results only from the worker (`X-Worker-Secret`) or from QStash's signed failure callback.

---

## 1. Core Technologies

*   **Framework:** Next.js (App Router), React & TypeScript
*   **Deployment:** Vercel (pages, plus route handlers in `src/app/api` for the backend)
*   **Styling:** Tailwind CSS
*   **Blockchain:** Flow (via `@onflow/react-sdk`)
*   **Identity & Encryption:** Nostr Protocol (`nostr-tools`, NIP-01, NIP-19, NIP-44)
*   **File Storage:** IPFS (via Pinata)
*   **Mapping:** React Leaflet

---

## 2. Quick Start

### Prerequisites

*   **Node.js** (v22+ LTS; the profile page metadata uses Node's built-in WebSocket)
*   **pnpm** (`npm i -g pnpm`)
*   **Vercel CLI** (`npm i -g vercel`, for deployments)

### Installation & Setup

1.  **Clone the repository:**
    ```bash
    git clone https://github.com/KintaGen/kintagen
    cd kintagen
    ```

2.  **Create .env file following .env.example pattern**

3.  **Install dependencies:**
    ```bash
    pnpm install
    ```

4.  **Run the development server:**
    `pnpm dev` starts Next.js with the pages and the `/api` route handlers, reading `.env`.
    ```bash
    pnpm dev
    ```
    The application will be available at `http://localhost:3000`.

---

## 3. Available Scripts

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Starts the local development server (pages and API). |
| `pnpm build` / `pnpm start` | Builds the production app and serves it. |
| `pnpm typecheck` | Type-checks the project (`next build` does not block on type errors). |
| `pnpm lint` | Runs ESLint. |
| `vercel deploy --prod`| Deploys to your main production URL. |

--- 

## 4. Environment

Copy `.env.example` to `.env` and fill it in. It documents every variable, including the analysis worker's (`NODE_WORKER_URL`, `WORKER_SECRET`, `WORKER_TIMEOUT_SECONDS`). Variables read in the browser start with `NEXT_PUBLIC_` and are inlined at build time (rebuild after changing them).

## 5. Pages and SEO

Each page is a route in `src/app` (`/`, `/projects`, `/logbook/<owner>/<id>`, `/profiles`, `/profile/<pubkey>`, `/ld50`, `/gcms`, `/custom`, `/verify`, `/how-it-works`, `/feedback`, `/my-profile`). Titles, descriptions and social tags come from `src/seo/site.ts`; logbook and profile pages build theirs on the server from the Flow chain and Nostr. `robots.txt` and `sitemap.xml` are generated (`src/app/robots.ts`, `src/app/sitemap.ts`). Old hash links (`/#/logbook/...`) and the former `/analysis` and `/analysis-xcms` paths still work.
