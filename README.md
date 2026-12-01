# Serverless AI Chatbot

A clean, zero-dependency **Serverless AI Chatbot** built with a Node.js serverless handler (`api/chat.js`), a responsive web chat interface (`index.html`, `styles.css`, `app.js`), and a lightweight local dev server (`server.js`).

---

## Architecture

```text
serverless-ai-chatbot/
├── api/
│   └── chat.js        # Vercel-compatible Node.js serverless handler (POST /api/chat)
├── server.js          # Local HTTP server serving static assets & routing /api/chat
├── index.html         # Responsive chat UI with starter prompts & error banner
├── styles.css         # Accessible WCAG AA styling & mobile/desktop layout
├── app.js             # Real-time chat client, history state & error handling
├── package.json       # Project metadata and start/dev scripts
├── .env.example       # Sample environment variable configuration
├── .gitignore         # Ignores .env, node_modules, and .vercel artifacts
└── README.md          # Project documentation
```

### Request Flow

1. The browser UI (`app.js`) sends `POST /api/chat` with `{ message, history }`.
2. `api/chat.js` validates the HTTP method, JSON body, `message` (non-empty string, `<= 2000` chars), and `history` (array of valid `{ role, content }` turns, capped to the most recent 12 entries).
3. `api/chat.js` constructs a structured prompt array (`system` instruction + sanitized conversation history + current user message) and calls `https://api.openai.com/v1/chat/completions` using `gpt-4o-mini` (configurable via `OPENAI_MODEL`).
4. The assistant reply is returned as `{ reply, model, usage }`, or a structured JSON error is returned.

---

## Environment Variables

Copy `.env.example` to `.env` before running locally:

```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `OPENAI_API_KEY` | Yes (or `LLM_API_KEY`) | — | OpenAI secret key read from `process.env` |
| `LLM_API_KEY` | Fallback | — | Alternative key name checked if `OPENAI_API_KEY` is unset |
| `OPENAI_MODEL` | No | `gpt-4o-mini` | Chat Completions model identifier |
| `PORT` | No | `3000` | Port used by `server.js` for local development |

> **Security:** Never commit `.env` or hardcode API keys in source files. `.gitignore` excludes `.env*` files automatically.

---

## Error Handling

| HTTP Status | Condition | JSON Response Example |
| :--- | :--- | :--- |
| `400 Bad Request` | Empty/missing `message`, message `> 2000` chars, invalid JSON, or non-array `history` | `{ "error": "Field 'message' must be a non-empty string." }` |
| `405 Method Not Allowed` | Non-`POST` request to `/api/chat` | `{ "error": "Method not allowed. Use POST with JSON body { message, history }." }` |
| `500 Internal Server Error` | Missing `OPENAI_API_KEY` and `LLM_API_KEY` | `{ "error": "Server configuration error: OPENAI_API_KEY (or LLM_API_KEY) is not set." }` |
| `502 Bad Gateway` | Upstream OpenAI error, empty completion, or network failure | `{ "error": "Upstream AI provider request failed.", "details": "..." }` |

---

## Local Testing

Requires **Node.js >= 18** (uses built-in `fetch`, zero external npm packages required).

1. Create `.env` from `.env.example` and add your `OPENAI_API_KEY`.
2. Start the local server:
   ```bash
   npm start
   # or
   npm run dev
   ```
3. Open `http://localhost:3000` in your browser.
4. Optionally test `POST /api/chat` directly with `curl`:
   ```bash
   curl -X POST http://localhost:3000/api/chat \
     -H "Content-Type: application/json" \
     -d '{"message":"Hello!","history":[]}'
   ```

---

## Cloud Deployment (Vercel)

Because `api/chat.js` exports a standard `(req, res)` handler and static assets live at the repository root, this project deploys directly to **Vercel** with zero configuration:

1. Push the repository to GitHub (`main` branch).
2. Import the repository in **Vercel**.
3. Add `OPENAI_API_KEY` under **Project Settings > Environment Variables**.
4. Deploy—Vercel automatically serves `index.html` and exposes `api/chat.js` at `/api/chat`.
