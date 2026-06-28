/**
 * background.js — Chrome Extension Service Worker
 * =================================================
 * Runs in the background (even when popup is closed).
 * Handles:
 *   - Extension install / update events
 *   - Ping messages from popup for keep-alive
 *   - Badge text updates to show server status
 */

// ── On install ─────────────────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    console.log("[SES] Smart Email Summarizer installed.");
    // Set initial badge to show server is unchecked
    chrome.action.setBadgeText({ text: "?" });
    chrome.action.setBadgeBackgroundColor({ color: "#9ca3af" });
  }
  if (details.reason === "update") {
    console.log(`[SES] Updated to v${chrome.runtime.getManifest().version}`);
  }
});

/**
 * Update the extension badge based on server status.
 * Called by the popup after health check.
 *   status: "online" → green dot
 *   status: "offline" → red dot
 */
function updateBadge(status) {
  if (status === "online") {
    chrome.action.setBadgeText({ text: "✓" });
    chrome.action.setBadgeBackgroundColor({ color: "#22c55e" });
  } else {
    chrome.action.setBadgeText({ text: "!" });
    chrome.action.setBadgeBackgroundColor({ color: "#ef4444" });
  }
}

// ── Message listener ───────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  switch (message.action) {

    case "ping":
      // Popup checks if background is alive
      sendResponse({ alive: true });
      break;

    case "updateBadge":
      // Popup tells us whether Flask server is online or offline
      updateBadge(message.status);
      sendResponse({ ok: true });
      break;

    default:
      sendResponse({ error: "Unknown action" });
  }
  return true; // Keep message channel open for async responses
});
