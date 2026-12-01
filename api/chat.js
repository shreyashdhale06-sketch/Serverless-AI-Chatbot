const OPENAI_ENDPOINT = "https://api.openai.com/v1/chat/completions";
const DEFAULT_MODEL = "gpt-4o-mini";
const MAX_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_ITEMS = 12;

const SYSTEM_INSTRUCTION = [
  "You are a helpful, concise, and accurate AI assistant running inside a serverless web chatbot.",
  "Provide clear, structured answers, acknowledge uncertainty when appropriate, and avoid fabricating facts."
].join(" ");

/**
 * Parse request body safely across Vercel (pre-parsed req.body) and raw Node HTTP streams.
 */
async function parseJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    if (typeof req.body === "object") {
      return req.body;
    }
  }

  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 100_000) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

/**
 * Send a consistent JSON response compatible with both Vercel res.status().json() and Node http.ServerResponse.
 */
function sendJson(res, statusCode, payload, extraHeaders = {}) {
  Object.entries(extraHeaders).forEach(([key, value]) => {
    res.setHeader(key, value);
  });

  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(statusCode).json(payload);
  }

  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

/**
 * Validate and normalize conversation history into OpenAI message objects.
 */
function sanitizeHistory(history) {
  if (history === undefined) {
    return { ok: true, items: [] };
  }
  if (!Array.isArray(history)) {
    return { ok: false, error: "Field 'history' must be an array of { role, content } objects." };
  }

  const sanitized = [];
  const recentSlice = history.slice(-MAX_HISTORY_ITEMS);

  for (const entry of recentSlice) {
    if (!entry || typeof entry !== "object") continue;
    const role = entry.role === "assistant" ? "assistant" : entry.role === "user" ? "user" : null;
    const content = typeof entry.content === "string" ? entry.content.trim() : "";
    if (!role || !content) continue;
    sanitized.push({
      role,
      content: content.slice(0, MAX_MESSAGE_LENGTH)
    });
  }

  return { ok: true, items: sanitized };
}

/**
 * Build the structured prompt payload for OpenAI Chat Completions.
 */
function buildConversationMessages(message, historyItems) {
  return [
    { role: "system", content: SYSTEM_INSTRUCTION },
    ...historyItems,
    { role: "user", content: message }
  ];
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    return sendJson(res, 200, { ok: true }, { Allow: "POST, OPTIONS" });
  }

  if (req.method !== "POST") {
    return sendJson(
      res,
      405,
      { error: "Method not allowed. Use POST with JSON body { message, history }." },
      { Allow: "POST" }
    );
  }

  let body;
  try {
    body = await parseJsonBody(req);
  } catch (err) {
    const msg =
      err && err.message === "PAYLOAD_TOO_LARGE"
        ? "Request body exceeds maximum allowed size."
        : "Invalid JSON payload.";
    return sendJson(res, 400, { error: msg });
  }

  const rawMessage = body && body.message;
  if (typeof rawMessage !== "string" || !rawMessage.trim()) {
    return sendJson(res, 400, { error: "Field 'message' must be a non-empty string." });
  }

  const message = rawMessage.trim();
  if (message.length > MAX_MESSAGE_LENGTH) {
    return sendJson(res, 400, {
      error: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters.`
    });
  }

  const historyResult = sanitizeHistory(body.history);
  if (!historyResult.ok) {
    return sendJson(res, 400, { error: historyResult.error });
  }

  const apiKey = (process.env.OPENAI_API_KEY || process.env.LLM_API_KEY || "").trim();
  if (!apiKey) {
    return sendJson(res, 500, {
      error: "Server configuration error: OPENAI_API_KEY (or LLM_API_KEY) is not set."
    });
  }

  const model = (process.env.OPENAI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const messages = buildConversationMessages(message, historyResult.items);

  try {
    const upstreamRes = await fetch(OPENAI_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.7,
        max_tokens: 700
      })
    });

    const data = await upstreamRes.json().catch(() => null);

    if (!upstreamRes.ok) {
      const upstreamMessage =
        (data && data.error && data.error.message) ||
        `Upstream LLM API returned status ${upstreamRes.status}.`;
      return sendJson(res, 502, {
        error: "Upstream AI provider request failed.",
        details: upstreamMessage
      });
    }

    const reply =
      data &&
      Array.isArray(data.choices) &&
      data.choices[0] &&
      data.choices[0].message &&
      typeof data.choices[0].message.content === "string"
        ? data.choices[0].message.content.trim()
        : "";

    if (!reply) {
      return sendJson(res, 502, {
        error: "Upstream AI provider returned an empty response."
      });
    }

    return sendJson(res, 200, {
      reply,
      model: data.model || model,
      usage: data.usage || null
    });
  } catch (err) {
    return sendJson(res, 502, {
      error: "Unable to reach upstream AI provider.",
      details: err && err.message ? err.message : "Network error"
    });
  }
};
