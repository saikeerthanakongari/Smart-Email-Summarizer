# 📧 Smart Email Summarizer

> Summarize long emails and articles in one click using **HuggingFace DistilBART** (local NLP, no API key needed) — packaged as a Chrome Extension with a Flask backend.

---

## 📁 Project Structure

```
smart-email-summarizer/
│
├── backend/
│   ├── app.py                  ← Flask REST API + HuggingFace pipeline
│   └── requirements.txt        ← Python dependencies
│
├── chrome-extension/
│   ├── manifest.json           ← Chrome Manifest v3 config
│   ├── background.js           ← Service worker (badge updates)
│   ├── content.js              ← Page text extractor (injected into tabs)
│   ├── icons/
│   │   ├── icon16.png          ← Add your own PNG icons here
│   │   ├── icon48.png
│   │   └── icon128.png
│   └── popup/
│       ├── popup.html          ← Extension UI (400px popup)
│       └── popup.js            ← All popup logic
│
└── README.md
```

---

## ⚙️ Backend Setup

### 1 · Create a virtual environment
```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
```

### 2 · Install dependencies
```bash
pip install -r requirements.txt
```
> First run downloads DistilBART (~900 MB). One-time only.

### 3 · Start the server
```bash
python app.py
```
```
✅ Model loaded and ready!
🚀 Starting Flask server at http://localhost:5000
```

### 4 · Test with curl
```bash
# Health check
curl http://localhost:5000/health

# Summarize
curl -X POST http://localhost:5000/summarize \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Dear Team, Following our quarterly review...",
    "style": "bullets"
  }'
```

**Sample response:**
```json
{
  "summary": "• Q3 showed 12% growth in acquisition\n• Retention dropped 5%\n• Q4 budget review scheduled for Friday",
  "original_words": 320,
  "summary_words": 24,
  "reduction_pct": 93,
  "chunks_processed": 1,
  "model": "sshleifer/distilbart-cnn-12-6",
  "style": "bullets"
}
```

---

## 🌐 Chrome Extension Setup

### 1 · Add icons (required by Chrome)
Place 3 PNG files in `chrome-extension/icons/`:
- `icon16.png`  → 16 × 16 px
- `icon48.png`  → 48 × 48 px
- `icon128.png` → 128 × 128 px

Free icon generator: https://favicon.io

### 2 · Load into Chrome
1. Open `chrome://extensions/`
2. Toggle **Developer mode** on (top-right)
3. Click **Load unpacked**
4. Select the `chrome-extension/` folder
5. The ✉️ icon appears in your toolbar

### 3 · Make sure Flask is running first!
The extension talks to `http://localhost:5000` — the green dot in the extension confirms the server is up.

---

## 🧠 NLP Model Details

| Property | Value |
|---|---|
| Model | `sshleifer/distilbart-cnn-12-6` |
| Task | Abstractive summarization (BART) |
| Size | ~900 MB |
| Speed (CPU) | 3–8 sec / email |
| Better quality | `facebook/bart-large-cnn` (~1.6 GB) |

### Summary styles

| Style | Output | Tokens |
|---|---|---|
| **Brief** | 2–3 sentence overview | 30–80 |
| **Bullets** | Key points as `•` list | 60–150 |
| **Detailed** | Full comprehensive paragraph | 80–220 |
| **TL;DR** | One punchy sentence | 15–40 |

---

## ✨ Chrome Extension Features

| Feature | Description |
|---|---|
| **Paste text** | Manually paste any email or article |
| **Extract page** | Scrapes `<article>` / `<main>` from the current tab |
| **Gmail** | Extracts open Gmail email subject + body via DOM |
| **Outlook** | Extracts open Outlook Web email via DOM |
| **Style memory** | Remembers last-chosen style via `chrome.storage.local` |
| **Copy result** | One-click clipboard copy of the summary |
| **Server badge** | Extension icon shows ✓ (green) or ! (red) for server status |
| **Stats strip** | Shows original words, summary words, % reduction, chunks |

---

## 🚀 Upgrade ideas

- [ ] Use `facebook/bart-large-cnn` for higher quality summaries
- [ ] Add `LED` (Longformer) for documents > 10k tokens
- [ ] Support PDF upload via PyMuPDF in the backend
- [ ] Deploy backend to Render / Railway (remove localhost dependency)
- [ ] Inject a floating "Summarize" button directly into Gmail via content.js
- [ ] Add export to Notion / Google Docs
- [ ] Add multi-language support via `Helsinki-NLP/opus-mt-*`

---

## 📡 API Reference

### `GET /health`
```json
{ "status": "ok", "model": "sshleifer/distilbart-cnn-12-6" }
```

### `POST /summarize`

**Request body:**
| Field | Type | Required | Description |
|---|---|---|---|
| `text` | string | ✅ | Input text (50–50,000 chars) |
| `style` | string | ❌ | `brief` \| `bullets` \| `detailed` \| `tldr` |

**Response:**
| Field | Type | Description |
|---|---|---|
| `summary` | string | Generated summary |
| `original_words` | int | Word count of input |
| `summary_words` | int | Word count of summary |
| `reduction_pct` | int | % reduction (e.g. 87) |
| `chunks_processed` | int | Number of chunks used |
| `model` | string | HuggingFace model name |
| `style` | string | Style applied |

---

## 🛠️ Tech Stack

| Layer | Tech |
|---|---|
| Backend | Python 3.11, Flask 3.0, Flask-CORS |
| NLP | HuggingFace Transformers, DistilBART, PyTorch |
| Frontend | Chrome Extension Manifest v3, Vanilla JS, HTML/CSS |
| Storage | `chrome.storage.local` (style preference) |
