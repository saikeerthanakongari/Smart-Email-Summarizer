/**
 * content.js — Chrome Extension Content Script
 * ==============================================
 * Injected into EVERY webpage the user visits (see manifest.json).
 * Listens for messages from popup.js and extracts readable text
 * from the current page's DOM.
 *
 * Supported extractions:
 *   - Generic pages  → <article>, <main>, [role="main"], or <body>
 *   - Gmail          → .a3s.aiL (email body), h2.hP (subject), .gD (sender)
 *   - Outlook Web    → [role="document"] inside the reading pane
 */

// ── Message listener ───────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {

  // ── Extract readable content from any webpage ──────────────────────────────
  if (message.action === "extractPage") {
    try {
      // Remove noisy elements that pollute extracted text
      const noisy = ["nav", "footer", "script", "style", "noscript", "aside",
                     "header", "iframe", ".cookie-banner", "#cookie-notice"];
      noisy.forEach(sel => {
        document.querySelectorAll(sel).forEach(el => el.remove());
      });

      // Prefer semantic article/main containers over full body
      const container =
        document.querySelector("article") ||
        document.querySelector("main") ||
        document.querySelector("[role='main']") ||
        document.body;

      const rawText = container.innerText
        .replace(/\n{3,}/g, "\n\n")   // collapse blank lines
        .replace(/[ \t]{2,}/g, " ")   // collapse spaces
        .trim()
        .slice(0, 10000);             // cap at 10k chars (model limit)

      sendResponse({ success: true, text: rawText, source: "page" });
    } catch (err) {
      sendResponse({ success: false, text: "", error: err.message });
    }
  }

  // ── Extract open email from Gmail ──────────────────────────────────────────
  else if (message.action === "extractGmail") {
    try {
      // Gmail DOM selectors (as of 2024 — may need update if Gmail changes UI)
      const subjectEl = document.querySelector("h2.hP");
      const senderEl  = document.querySelector(".gD");
      const bodyEl    = document.querySelector(".a3s.aiL") ||
                        document.querySelector(".ii.gt div");

      if (!bodyEl) {
        sendResponse({ success: false, text: "", error: "No open email found. Click an email first." });
        return;
      }

      // Build a clean text block: Subject + Sender + Body
      let text = "";
      if (subjectEl) text += `Subject: ${subjectEl.innerText.trim()}\n`;
      if (senderEl)  text += `From: ${senderEl.getAttribute("email") || senderEl.innerText.trim()}\n\n`;
      text += bodyEl.innerText
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, 10000);

      sendResponse({ success: true, text, source: "gmail" });
    } catch (err) {
      sendResponse({ success: false, text: "", error: err.message });
    }
  }

  // ── Extract open email from Outlook Web ───────────────────────────────────
  else if (message.action === "extractOutlook") {
    try {
      const bodyEl = document.querySelector("[role='document']") ||
                     document.querySelector(".ReadMsgBody") ||
                     document.querySelector(".ExternalClass");

      if (!bodyEl) {
        sendResponse({ success: false, text: "", error: "No open email found in Outlook." });
        return;
      }

      const text = bodyEl.innerText
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, 10000);

      sendResponse({ success: true, text, source: "outlook" });
    } catch (err) {
      sendResponse({ success: false, text: "", error: err.message });
    }
  }

  return true; // Keep channel open for async sendResponse
});
