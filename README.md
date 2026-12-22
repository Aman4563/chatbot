# AI Chatbot with Multi-Modal & Document Analysis

An end-to-end AI chatbot featuring real-time streaming conversations, document & image understanding, and a modern React frontend.

---

## Table of Contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [Tech Stack](#tech-stack)
4. [Prerequisites](#prerequisites)
5. [Installation & Setup](#installation--setup)

   * [Backend (FastAPI)](#backend-fastapi)
   * [Frontend (Next.js + Redux)](#frontend-nextjs--redux)
6. [Configuration](#configuration)
7. [Usage](#usage)

   * [Running the Backend](#running-the-backend)
   * [Running the Frontend](#running-the-frontend)
8. [Tests](#tests)
9. [API Reference](#api-reference)
10. [Directory Structure](#directory-structure)
11. [Contributing](#contributing)
12. [Resources & Acknowledgements](#resources--acknowledgements)

---

## Features

* **Streaming Chat**
  Real-time user ↔︎ assistant streaming via Server-Sent Events
* **Multi-Modal Support**
  Text, image, PDF, Word, CSV & JSON file understanding
* **Document Analysis**
  Instant summarization, table parsing, and content extraction
* **Vision Intelligence**
  Image description via the Google Gemini API
* **Frontend UX**
  Markdown, code syntax highlighting, file previews, copy/collapse controls, a live backend status badge and a layout that works on phones

---

## Architecture

```
┌────────┐      HTTP      ┌─────────┐      gRPC/REST    ┌─────────────┐
│ Client │ ──────────── ▶ │ FastAPI │ ── ▶ Google Gemini API │
│ (React)│                │ Server  │                  │ AI Services  │
└────────┘                └─────────┘                  └─────────────┘
```

* **Client**

  * React + TypeScript
  * Redux Toolkit for state & streaming slices
  * Tailwind CSS for styling
* **Server**

  * FastAPI with CORS & SSE support
  * Pydantic schemas for request/response models
  * Google GenAI (Gemini) integration
  * StreamingResponse for real-time tokens

---

## Tech Stack

* **Backend**

  * Python 3.10+
  * FastAPI, Uvicorn
  * Pydantic
  * google-genai SDK
* **Frontend**

  * React 19, Next.js 15 (app router)
  * TypeScript
  * Redux Toolkit
  * Tailwind CSS
  * react-markdown + highlight.js

---

## Prerequisites

* Node.js 20+ & npm
* Python 3.10+
* Git
* A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

---

## Installation & Setup

```bash
git clone https://github.com/Aman4563/chatbot.git
cd chatbot
```

### Backend (FastAPI)

From the repository root (the folder name is `Server`, with a capital S):

```bash
cd Server
python3 -m venv .venv
source .venv/bin/activate        # Mac/Linux
# .venv\Scripts\activate         # Windows
pip install -r requirements.txt
```

### Frontend (Next.js + Redux)

In a second terminal, from the repository root:

```bash
cd client
npm ci
```

---

## Configuration

Copy `Server/.env.example` to `Server/.env` and add your key:

```dotenv
# Server/.env
GEMINI_API_KEY=your_google_gemini_api_key
```

The server starts without a key, but the app shows **No API key** and cannot answer until you add one and restart the server.

The client talks to `http://localhost:8000`. To use another address, create `client/.env.local`:

```dotenv
# client/.env.local
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

The server accepts browser requests from `http://localhost:3000` and `http://127.0.0.1:3000`. If you serve the client from somewhere else, update `allow_origins` in `Server/main.py`.

---

## Usage

### Running the Backend

```bash
# From Server/, with the virtual environment active
uvicorn main:app --reload --port 8000
```

* Open Swagger UI:  `http://localhost:8000/docs`

### Running the Frontend

```bash
# From client/
npm run dev
```

* Visit  `http://localhost:3000`

For a production build, run `npm run build` and then `npm start`.

---

## Tests

The tests replace the model provider with a stub, so they need no API key.

```bash
# From Server/
pip install -r requirements-dev.txt
pytest

# From client/
npm run typecheck
npm run lint
npm test
```

---

## API Reference

### `POST /chat`

Start a streaming chat.

* **Request**: `ChatRequest` (message, attached files as base64, history, model name)
* **Response**: a stream of `data:` lines, each a JSON object: `{"chunk": "..."}`, then `{"done": true}`, or `{"error": "..."}` if the reply fails
* Returns `503` with an explanation if no API key is configured

### `POST /file/upload`

Upload a file for processing.

* **Request**: multipart `UploadFile`
* **Response**: `FileUploadResponse` (filename, data URL, mime type, size)

### `GET /models`

List model information (`ModelInfo[]`)

### `GET /health`

Service health check. Includes `"status": "healthy"` and `"api_key_configured"` (`true` or `false`). It does not call the model provider.

### `GET /`

Root endpoint: service metadata & features

---

## Directory Structure

```
.
├── client/                  # Next.js frontend
│   ├── app/                 # page.tsx, layout.tsx, globals.css
│   ├── Component/           # Chat, Sidebar, Markdown, CodeBlock
│   ├── tests/
│   ├── api.ts               # Backend address, status check, error messages
│   ├── chatSlice.ts
│   ├── store.ts
│   └── package.json
└── Server/                  # FastAPI backend
    ├── tests/
    ├── main.py
    ├── model.py
    ├── schemas.py
    ├── requirements.txt
    └── .env.example
```

---

## Contributing

1. Fork & clone
2. Create feature branch
3. Run tests & linters
4. Submit PR with clear description

Please follow [Conventional Commits](https://www.conventionalcommits.org/) and adhere to code style guidelines.

---

## Resources & Acknowledgements

* [FastAPI Documentation](https://fastapi.tiangolo.com/)
* [Google Gemini API Reference](https://cloud.google.com/vertex-ai/docs/)
* [Redux Toolkit](https://redux-toolkit.js.org/)
* [Tailwind CSS](https://tailwindcss.com/)
* Inspired by modern AI chat platforms and best practices in frontend/backend design.
