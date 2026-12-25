# OpsPilot

AI-native Engineering Operations and Autonomous Intelligence Platform.

## Architecture

- `apps/api` — Node.js, Express, TypeScript, MongoDB Atlas (Mongoose), Socket.IO, BullMQ
- `apps/ai-service` — Python 3.12, FastAPI, LangGraph, provider-independent LLM layer (Gemini, OpenAI, Anthropic, Ollama), Company Brain RAG
- `apps/web` — React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Framer Motion (Phase 2)
- `packages/shared` — Shared TypeScript types, RBAC permission matrix, Zod validation schemas, Socket.IO event contracts
- `infra/docker` — Local Redis (and optional Ollama profile)

## Quick Start

1. Copy `.env.example` to `.env` and configure values (never commit `.env` or `*.pem` keys).
2. Start local Redis:
   ```bash
   npm run infra:up
   ```
3. Install Node dependencies & build:
   ```bash
   npm install
   npm run build
   ```
4. Start the API server:
   ```bash
   npm run dev:api
   ```
5. Start the Python AI service:
   ```bash
   cd apps/ai-service
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8000
   ```

## Security Notes

- Never commit `.env` or GitHub App `.pem` private keys.
- `apps/ai-service` runs least-privilege and does **not** hold the GitHub App private key; consequential AI actions require human approval and are executed by `apps/api`.
