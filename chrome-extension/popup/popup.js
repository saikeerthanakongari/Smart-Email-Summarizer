"use strict";

const API_BASE = "http://127.0.0.1:5000";
const TIMEOUT_MS = 90000;
let currentStyle = "brief";

document.addEventListener("DOMContentLoaded", () => {
  checkServer();
  document.getElementById("inputText").addEventListener("input", updateCharCount);

  document.querySelectorAll(".style-btn").forEach(btn => {
    btn.addEventListener("click", () => setStyle(btn));
  });

  document.getElementById("sumBtn").addEventListener("click", doSummarize);
});

async function checkServer() {
  const dot = document.getElementById("serverDot");
  const msg = document.getElementById("serverMsg");
  try {
    const r = await fetch("http://127.0.0.1:5000/health");
    const data = await r.json();
    dot.className = "status-dot online";
    msg.textContent = "Server online · " + data.model.split("/")[1];
  } catch (e) {
    dot.className = "status-dot offline";
    msg.textContent = "Server offline — run: python app.py";
  }
}

function setStyle(btn) {
  document.querySelectorAll(".style-btn").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  currentStyle = btn.dataset.style;
  chrome.storage.local.set({ lastStyle: currentStyle });
}

async function switchTab(tab) {
  document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
  document.getElementById("tab-" + tab).classList.add("active");
  clearStatus();

  if (tab === "paste") {
    document.getElementById("inputText").placeholder = "Paste your email or article here…";
    return;
  }

  if (tab === "page") {
    setStatus("Extracting page content…");
    const text = await extractFromPage("extractPage");
    if (text) setStatus("Extracted " + wordCount(text) + " words from page.");
    return;
  }

  if (tab === "gmail") {
    setStatus("Extracting Gmail email…");
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab.url.includes("mail.google.com")) {
      setStatus("Open Gmail and click an email first.", true);
      return;
    }
    const text = await extractFromPage("extractGmail");
    if (text) setStatus("Gmail email extracted!");
    return;
  }

  if (tab === "outlook") {
    setStatus("Extracting Outlook email…");
    const text = await extractFromPage("extractOutlook");
    if (text) setStatus("Outlook email extracted!");
    return;
  }
}

async function extractFromPage(action) {
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const response = await chrome.tabs.sendMessage(activeTab.id, { action });
    if (!response || !response.success) {
      setStatus(response ? response.error : "Extraction failed.", true);
      return null;
    }
    document.getElementById("inputText").value = response.text;
    updateCharCount();
    return response.text;
  } catch (err) {
    setStatus("Extraction error: " + err.message, true);
    return null;
  }
}

async function doSummarize() {
  const text = document.getElementById("inputText").value.trim();

  if (!text) { setStatus("Please paste some text first.", true); return; }
  if (text.length < 50) { setStatus("Text too short — need at least 50 characters.", true); return; }

  setLoading(true);
  setStatus("Sending to HuggingFace model…");
  document.getElementById("resultCard").style.display = "none";

  try {
    const response = await fetch("http://127.0.0.1:5000/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text, style: currentStyle }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const data = await response.json();

    if (!response.ok) {
      setStatus(data.error || "Server error.", true);
      return;
    }

    renderResult(data);
    setStatus("");

  } catch (err) {
    if (err.name === "TimeoutError") {
      setStatus("Timed out — model warming up, try again.", true);
    } else {
      setStatus("Cannot reach server: " + err.message, true);
    }
  } finally {
    setLoading(false);
  }
}

function renderResult(data) {
  const labels = { brief: "Brief", bullets: "Bullets", detailed: "Detailed", tldr: "TL;DR" };
  document.getElementById("resultBadge").textContent = labels[data.style] || data.style;
  document.getElementById("summaryText").textContent = data.summary;
  document.getElementById("statOrig").textContent = data.original_words;
  document.getElementById("statSumm").textContent = data.summary_words;
  document.getElementById("statRed").textContent = data.reduction_pct + "%";
  document.getElementById("statChunks").textContent = data.chunks_processed;
  document.getElementById("resultCard").style.display = "block";
}

async function copyResult() {
  const text = document.getElementById("summaryText").textContent;
  if (!text) return;
  await navigator.clipboard.writeText(text);
  setStatus("Copied to clipboard!");
  setTimeout(clearStatus, 2000);
}

function clearAll() {
  document.getElementById("inputText").value = "";
  updateCharCount();
  document.getElementById("resultCard").style.display = "none";
  clearStatus();
}

function clearResult() {
  document.getElementById("resultCard").style.display = "none";
}

function setLoading(on) {
  document.getElementById("sumBtn").disabled = on;
  document.getElementById("btnIcon").textContent = on ? "⏳" : "⚡";
  document.getElementById("btnText").textContent = on ? "Summarizing…" : "Summarize";
}

function setStatus(msg, isError = false) {
  const el = document.getElementById("status");
  el.textContent = msg;
  el.className = "status" + (isError ? " error" : "");
}

function clearStatus() { setStatus(""); }

function updateCharCount() {
  const len = document.getElementById("inputText").value.length;
  document.getElementById("charCount").textContent = len.toLocaleString() + " characters";
}

function wordCount(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}