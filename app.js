(function () {
  "use strict";

  const MAX_LENGTH = 2000;
  const WELCOME_TEXT =
    "Hello! Ask me anything or pick a starter prompt above. Your recent conversation context is sent securely to /api/chat.";

  const state = {
    history: [],
    isSending: false
  };

  const form = document.getElementById("chat-form");
  const input = document.getElementById("message-input");
  const sendBtn = document.getElementById("send-btn");
  const clearBtn = document.getElementById("clear-btn");
  const messagesEl = document.getElementById("messages");
  const errorBanner = document.getElementById("error-banner");
  const errorText = document.getElementById("error-text");
  const dismissErrorBtn = document.getElementById("dismiss-error");
  const charCounter = document.getElementById("char-counter");
  const modelBadge = document.getElementById("model-badge");
  const promptChips = document.querySelectorAll(".prompt-chip");

  function formatTime() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function showError(message) {
    if (!errorBanner || !errorText) return;
    errorText.textContent = message;
    errorBanner.hidden = false;
  }

  function clearError() {
    if (!errorBanner || !errorText) return;
    errorText.textContent = "";
    errorBanner.hidden = true;
  }

  function updateCounter() {
    if (!input || !charCounter) return;
    charCounter.textContent = input.value.length + " / " + MAX_LENGTH;
  }

  function appendBubble(role, text, extraClass) {
    const article = document.createElement("article");
    article.className = "message message--" + role + (extraClass ? " " + extraClass : "");

    const meta = document.createElement("div");
    meta.className = "message__meta";

    const roleSpan = document.createElement("span");
    roleSpan.className = "message__role";
    roleSpan.textContent = role === "user" ? "You" : "Assistant";

    const timeSpan = document.createElement("span");
    timeSpan.className = "message__time";
    timeSpan.textContent = formatTime();

    meta.appendChild(roleSpan);
    meta.appendChild(timeSpan);

    const bubble = document.createElement("div");
    bubble.className = "message__bubble";
    bubble.textContent = text;

    article.appendChild(meta);
    article.appendChild(bubble);
    messagesEl.appendChild(article);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return article;
  }

  function setLoading(loading) {
    state.isSending = loading;
    if (sendBtn) {
      sendBtn.disabled = loading;
      sendBtn.textContent = loading ? "Sending..." : "Send";
    }
    if (clearBtn) {
      clearBtn.disabled = loading;
    }
  }

  async function sendMessage(rawText) {
    if (state.isSending) return;
    clearError();

    const text = (rawText || "").trim();
    if (!text) {
      showError("Please enter a non-empty message before sending.");
      if (input) input.focus();
      return;
    }

    if (text.length > MAX_LENGTH) {
      showError("Message exceeds the 2,000 character limit.");
      return;
    }

    appendBubble("user", text);
    if (input) {
      input.value = "";
      updateCounter();
    }

    const loadingBubble = appendBubble("assistant", "Thinking...", "message--loading");
    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history: state.history
        })
      });

      const payload = await response.json().catch(() => ({}));
      loadingBubble.remove();

      if (!response.ok) {
        const errMsg =
          payload.details
            ? `${payload.error || "Request failed"} (${payload.details})`
            : payload.error || `Request failed with status ${response.status}.`;
        showError(errMsg);
        return;
      }

      const reply = typeof payload.reply === "string" ? payload.reply : "";
      if (!reply) {
        showError("Received an empty response from the assistant.");
        return;
      }

      if (payload.model && modelBadge) {
        modelBadge.textContent = payload.model;
      }

      appendBubble("assistant", reply);
      state.history.push({ role: "user", content: text });
      state.history.push({ role: "assistant", content: reply });
    } catch {
      loadingBubble.remove();
      showError("Network error: unable to reach /api/chat. Check your server connection.");
    } finally {
      setLoading(false);
      if (input) input.focus();
    }
  }

  function clearConversation() {
    if (state.isSending) return;
    state.history = [];
    clearError();
    messagesEl.innerHTML = "";
    appendBubble("assistant", WELCOME_TEXT);
    if (input) input.focus();
  }

  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      sendMessage(input ? input.value : "");
    });
  }

  if (input) {
    input.addEventListener("input", updateCounter);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendMessage(input.value);
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", clearConversation);
  }

  if (dismissErrorBtn) {
    dismissErrorBtn.addEventListener("click", clearError);
  }

  promptChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const prompt = chip.getAttribute("data-prompt") || "";
      if (input) {
        input.value = prompt;
        updateCounter();
        input.focus();
      }
    });
  });

  updateCounter();
})();
