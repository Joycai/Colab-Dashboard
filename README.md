<div align="center">

# Colab Dashboard

**A local-first Next.js WebUI for managing Google Colab runtimes, compute quotas, a multimodal ComfyUI Studio, and OpenAI-compatible GGUF LLM gateways.**

English | [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![pnpm](https://img.shields.io/badge/pnpm-package_manager-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![GitHub Stars](https://img.shields.io/github/stars/Joycai/Colab-Dashboard?style=flat)](https://github.com/Joycai/Colab-Dashboard/stargazers)
[![GitHub Issues](https://img.shields.io/github/issues/Joycai/Colab-Dashboard)](https://github.com/Joycai/Colab-Dashboard/issues)
[![Last Commit](https://img.shields.io/github/last-commit/Joycai/Colab-Dashboard)](https://github.com/Joycai/Colab-Dashboard/commits/main)

</div>

---

## Overview

**Colab Dashboard** is a local full-stack WebUI built with **Next.js (App Router, TypeScript)** that wraps the official Google Colab CLI ([`googlecolab/google-colab-cli`](https://github.com/googlecolab/google-colab-cli), `colab`) through a secure Node.js server adapter. It lets you manage authentication, inspect Compute Units, launch and terminate runtimes from reusable hardware/deployment presets, operate a ComfyUI-powered Multimodal Studio over a managed `127.0.0.1` SSH tunnel, and host OpenAI-compatible Hugging Face GGUF LLMs directly on Colab GPUs.

---

## Key Features

### 1. Colab Management Console (`/`, `/instances`, `/presets`)
- **Local Colab CLI Status Check**: Automatically probes `colab` across `PATH`, user binary directories, or a custom override path (`COLAB_CLI_PATH`), reporting installed version, subcommand readiness, and installation guidance.
- **Colab Authentication Management**: Checks login status, guides or triggers OAuth login, supports safe `colab logout` with explicit two-step confirmation, and supports optional session-scoped GCP authentication (`colab auth [-s NAME]`).
- **Compute Units & Billing**: Displays remaining Compute Units balance, burn rate (when provided by the CLI), last-refresh timestamp, raw fallback summaries, and quick access to `colab pay`.
- **Active Runtime Inspection**: Lists live Colab sessions (`colab sessions`) with detailed hardware specs (`colab status [-s NAME]`), including CPU / T4 / L4 / A100 / H100 / G4 / TPU accelerators and high-memory flags.
- **Presets & Lifecycle Control**: Atomic local JSON preset store (`presets.json`) with built-in templates, one-click runtime creation (`colab new`) with GPU/High-RAM overrides, and safe instance termination (`colab stop`) guarded by two-step confirmation.

### 2. Multimodal Creation Studio (`/studio`)
Powered by a shared ComfyUI backend connected over a managed `127.0.0.1` SSH tunnel, featuring interactive `colab drivemount`, one-click runtime preparation, and a persistent local asset/output gallery (`.local-data/studio/`) with HTTP Range (`206`) media streaming:
- **Video Generation (`MiniMax-H3`)**:
  - Supports `Ref2VA` (1–3 reference images `<Picture 1..3>` and 1–3 reference videos `<Video 1..3>` with optional `ref_video_audios` soundtrack passthrough), `FL2VA` (first/last frame conditioning), and `T2VA` modes.
  - Supports 4-step / 8-step Turbo LoRAs, community `Simzy/MiniMax-H3-Character-Swap-LoRA`, and native 24 fps video + 32 kHz stereo audio output.
- **Image Generation & Multi-Image Editing (`MiniMax-H3-Image`)**:
  - Native 2K–4K / 16MP text-to-image (`T2I`) and multi-reference editing (`Edit`, up to 16 reference images `<Picture 1..16>`).
  - 6-step CFG-1 fast sampling and cross-template Drive cache reuse of Qwen3-VL 32B weights.
- **Character / Outfit-Swap / Consistency Workbench (`/studio?modality=character`)**:
  - Dual-engine support: `Qwen-Image-Edit-2511` (runs comfortably on L4 24GB) and `MiniMax-H3-Image` (native 4K).
  - Four structured workflows: `outfit-swap`, `character-swap`, `consistency`, and `extract-outfit`.
  - Preconfigured community LoRA kit (4-Step Lightning, BFS Head Swap v5 2511, Multiple-Angles, Extract-Outfit) plus custom `.safetensors` LoRA mounting.

### 3. HF GGUF LLM OpenAI API Gateway (`/llm`)
- One-click `llama.cpp` (`llama-server` with CUDA) deployment for arbitrary public or authorized Hugging Face GGUF repositories (default: `AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF`).
- GPU-adaptive quantization selection, FlashAttention, and MoE layer offloading.
- Google Drive weight caching, managed `127.0.0.1:<port>/v1` SSH tunnel, `/health` & `/v1/models` readiness probes, and an integrated chat smoke-test console.

### 4. Deployment Script & Notebook Generators
- Generates GPU-adaptive CLI execution steps, standalone `.py` scripts (`colab exec --timeout 0`), and 4-cell nbformat 4.5 `.ipynb` notebooks for all 4 built-in deployment templates.
- Supports Google Drive weight reuse (`nvme-sync` / `drive-symlink`) to avoid redundant large model downloads across Colab sessions.

---

## Built-in Presets & Deployment Templates

| ID | Preset Name | Default Accelerator | Purpose |
|---|---|---|---|
| `preset-cpu-standard` | CPU Standard | CPU | Lightweight script validation and data preprocessing without spending GPU quota |
| `preset-t4-standard` | T4 Standard | T4 GPU | Cost-effective inference and small-to-medium debugging |
| `preset-l4-inference` | L4 Inference | L4 GPU (24GB) | Quantized LLM inference and vision editing workloads |
| `preset-a100-highmem` | A100 High-RAM | A100 GPU (High-RAM) | Fine-tuning and heavy compute workloads |
| `preset-minimax-h3-deploy` | MiniMax-H3 Audio-Video | G4 GPU (High-RAM) | ComfyUI + `Comfy-Org/MiniMax-H3` with adaptive quantization, Drive caching, and Turbo LoRAs |
| `preset-minimax-h3-image-deploy` | MiniMax-H3-Image 4K | A100 GPU (High-RAM) | ComfyUI + `Comfy-Org/MiniMax-H3-Image` native 16MP/4K generation & up to 16-image editing |
| `preset-qwen-image-edit-2511-deploy` | Qwen-Image-Edit-2511 | L4 GPU | ComfyUI + community LoRA kit (`outfit-swap`, `character-swap`, `consistency`, `extract-outfit`) |
| `preset-hf-gguf-llm-deploy` | HF GGUF LLM (OpenAI API) | A100 GPU (High-RAM) | `llama.cpp` (`llama-server` CUDA) OpenAI-compatible gateway over local SSH tunnel |

---

## Prerequisites & Quick Start

### Prerequisites
- **Node.js**: `>= 20 LTS`
- **pnpm**: Package manager (`npm install -g pnpm` or Corepack)
- **Google Colab CLI**: [`googlecolab/google-colab-cli`](https://github.com/googlecolab/google-colab-cli) (verified with `colab` v0.8.1)

```bash
# Recommended: install via uv
uv tool install google-colab-cli

# Or install via pip
pip install google-colab-cli

# Verify CLI installation
which colab && colab version
```

### Installation & Local Startup

```bash
git clone https://github.com/Joycai/Colab-Dashboard.git
cd Colab-Dashboard
pnpm install
cp .env.example .env.local
pnpm dev
```

Open `http://127.0.0.1:3000` in your browser.

> **Offline / UI Development Mode**: Set `COLAB_CLI_MODE=mock` in `.env.local` to explore the console, `/studio`, and `/llm` workflows locally without requiring a live Colab account or GPU runtime.

---

## Environment Variables

Configured via `.env.local` (see [`.env.example`](.env.example)):

| Variable | Default | Description |
|---|---|---|
| `COLAB_CLI_PATH` | *(empty)* | Optional explicit absolute path to the `colab` binary. When empty, probes `PATH` and common user bin directories. |
| `COLAB_CLI_TIMEOUT_MS` | `30000` | Timeout in milliseconds for CLI subprocess invocations. |
| `COLAB_DASHBOARD_DATA_DIR` | `.local-data` | Local directory for presets, Studio media assets, and non-sensitive UI config (never stores OAuth tokens). |
| `COLAB_DASHBOARD_HOST` | `127.0.0.1` | Host interface the Next.js server binds to (loopback-only by default). |
| `PORT` | `3000` | Port the Next.js server listens on. |
| `COLAB_CLI_MODE` | `real` | Adapter mode: `real` (executes local `colab` CLI) or `mock` (offline deterministic mock mode). |

---

## Development Commands

```bash
pnpm dev         # Start local Next.js dev server (127.0.0.1:3000)
pnpm build       # Build production bundle and verify App Router compilation
pnpm start       # Start production server (127.0.0.1:3000)
pnpm lint        # Run ESLint checks
pnpm typecheck   # Run TypeScript type checking (tsc --noEmit)
pnpm test        # Run Vitest unit, API, and CLI fixture tests
pnpm test:watch  # Run Vitest in watch mode
pnpm test:rust   # Run Tauri desktop Rust unit tests
```

---

## Recommended Agent Skills

Local Agent skill files (`.agents/skills/`, `.claude/`, `skills-lock.json`) are gitignored. If you develop with AI coding agents, consider installing the following skills:

| Skill | Source | Purpose |
|---|---|---|
| `modern-web-guidance` | [`GoogleChrome/modern-web-guidance`](https://github.com/GoogleChrome/modern-web-guidance) | Modern HTML/CSS and client-side Web API best practices |
| `nextjs-app-router-patterns` | [`wshobson/agents`](https://github.com/wshobson/agents) | Next.js 14+ App Router patterns (Server Components, streaming, data fetching) |
| `tailwindcss-advanced-layouts` | [`JosiahSiegel/claude-plugin-marketplace`](https://github.com/JosiahSiegel/claude-plugin-marketplace) | Tailwind CSS v4 Grid, Flexbox, and container-query layout patterns |

```bash
npx skills add GoogleChrome/modern-web-guidance --skill modern-web-guidance
npx skills add wshobson/agents --skill nextjs-app-router-patterns
npx skills add JosiahSiegel/claude-plugin-marketplace --skill tailwindcss-advanced-layouts
```

---

## Security & Engineering Invariants

Detailed rules are documented in [`AGENTS.md`](AGENTS.md) and [`agent-invariants.md`](docs/architecture/agent-invariants.md):

1. **Subprocess Safety**: All `colab` and SSH calls use `execFile` / `spawn` with explicit argument arrays (`shell: false`). Session names, accelerator enums, and custom CLI paths undergo strict allowlist validation.
2. **Credential & Log Hygiene**: Google/Colab OAuth tokens and cookies are never persisted inside `COLAB_DASHBOARD_DATA_DIR` or logs; stdout/stderr and error messages returned to the browser pass through sensitive-data redaction.
3. **Loopback & CSRF Protection**: Binds to `127.0.0.1` by default, and all mutating API routes (`POST` / `PATCH` / `DELETE`) enforce same-origin `Origin` / `Host` verification.
4. **Node.js Runtime Isolation**: All `child_process` and filesystem operations live exclusively in `src/server/**` and `export const runtime = 'nodejs'` Route Handlers.
5. **Two-Step Destructive Confirmation**: `colab stop`, `colab logout`, and preset deletions require explicit two-step confirmation in the UI and server-side validation.

---

## Project Structure & Documentation

```text
colab-dashboard/
├── AGENTS.md                         # Engineering guidelines and hard invariants
├── LICENSE                           # MIT License
├── README.md                         # English documentation
├── README.zh-CN.md                   # Simplified Chinese documentation
├── .env.example                      # Environment configuration template
├── docs/
│   ├── requirements.md               # Core feature specifications & acceptance criteria
│   └── architecture/
│       ├── agent-invariants.md       # Security boundaries & engineering constraints
│       ├── colab-cli-adapter.md      # Official CLI command mapping & parser contract
│       └── system-overview.md        # Next.js architecture, API routes & data models
├── plans/
│   └── README.md                     # Numbered milestone plans (001 ~ 004)
├── scripts/                          # Desktop sidecar packaging and build scripts
├── src-tauri/                        # Tauri v2 desktop shell (navigation/env_path/health/sidecar)
├── src/
│   ├── app/                          # App Router pages (/, /instances, /presets, /studio, /director, /llm) & API routes
│   ├── components/                   # Modular UI components across console, presets, studio, director, and llm domains
│   ├── lib/
│   │   ├── deployments/              # GPU-adaptive deployment generators (.py / .ipynb) & shared helpers
│   │   ├── schemas/                  # Shared Zod validation contracts
│   │   └── studio/                   # Multimodal Studio plugin registry & ComfyUI workflow builders
│   └── server/
│       ├── colab/                    # Colab CLI binary probe, runner, redaction & parsers (real / mock)
│       ├── config/                   # Env config, custom CLI path persistence & Origin guard
│       ├── director/                 # Project scanning, Blender GLB conversion, MCP & Flow relay
│       ├── fs/                       # Serialized atomic JSON/file persistence helper
│       ├── http/                     # Loopback/SSRF URL guard, Range 206 file stream & responses
│       ├── llm/                      # llama-server orchestrator & local OpenAI SSH tunnel manager
│       ├── presets/                  # Atomic JSON preset persistence & built-in templates
│       ├── runtime/                  # Shared loopback, SSH tunnel, Drive mount & deployment switching
│       └── studio/                   # ComfyUI client, SSH tunnel, Drive mount, job runner & asset store
└── tests/                            # Unit tests, API route tests & CLI output fixtures
```

### Documentation Index
- Engineering Guidelines & Invariants: [`AGENTS.md`](AGENTS.md) · [`agent-invariants.md`](docs/architecture/agent-invariants.md)
- Product Requirements: [`requirements.md`](docs/requirements.md)
- System Architecture & API Contracts: [`system-overview.md`](docs/architecture/system-overview.md)
- Colab CLI Adapter Design: [`colab-cli-adapter.md`](docs/architecture/colab-cli-adapter.md)
- Milestone Plans: [`plans/README.md`](plans/README.md)

---

## Disclaimer & License

- **Disclaimer**: Colab Dashboard is an independent open-source project that interfaces with [`googlecolab/google-colab-cli`](https://github.com/googlecolab/google-colab-cli) and is not affiliated with, endorsed by, or sponsored by Google LLC. Please comply with Google Colab's Terms of Service and Acceptable Use Policies when running workloads.
- **License**: Released under the [MIT License](LICENSE).
