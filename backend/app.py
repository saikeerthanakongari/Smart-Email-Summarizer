"""
Smart Email Summarizer — Flask Backend
=======================================
NLP model : sshleifer/distilbart-cnn-12-6  (HuggingFace Transformers)
Upgrade to: facebook/bart-large-cnn for higher quality

Run:
    pip install -r requirements.txt
    python app.py
API base  : http://localhost:5000
"""

import re
import logging
from flask import Flask, request, jsonify
from flask_cors import CORS
from transformers import pipeline, logging as hf_logging

# ── Logging setup ──────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger(__name__)
hf_logging.set_verbosity_error()   # silence HuggingFace download logs

# ── Flask app ──────────────────────────────────────────────────────────────────
app = Flask(__name__)
CORS(app)   # Required so the Chrome extension (different origin) can call this API

# ── Load HuggingFace model ─────────────────────────────────────────────────────
# sshleifer/distilbart-cnn-12-6  →  ~900 MB, fast on CPU, great for emails
# facebook/bart-large-cnn        →  ~1.6 GB, higher quality, slower
MODEL_NAME = "sshleifer/distilbart-cnn-12-6"

logger.info(f"Loading NLP model: {MODEL_NAME} (first run downloads ~900 MB) ...")
from transformers import BartForConditionalGeneration, BartTokenizer
tokenizer = BartTokenizer.from_pretrained(MODEL_NAME)
model = BartForConditionalGeneration.from_pretrained(MODEL_NAME)
logger.info("✅ Model loaded and ready!")


# ══════════════════════════════════════════════════════════════════════════════
#  Helper functions
# ══════════════════════════════════════════════════════════════════════════════

def clean_text(text: str) -> str:
    """
    Pre-process raw email/article text before sending to the model.
    - Collapses repeated blank lines
    - Collapses repeated spaces / tabs
    - Removes common email signature blocks (everything after "Best regards," etc.)
    """
    # Collapse 3+ blank lines → 1 blank line
    text = re.sub(r'\n{3,}', '\n\n', text)

    # Collapse tabs and multiple spaces → single space
    text = re.sub(r'[ \t]{2,}', ' ', text)

    # Strip email signatures — these add noise the model doesn't need
    signature_patterns = [
        r'\n--\s*\n',           # standard email "--" separator
        r'\nBest regards,',
        r'\nKind regards,',
        r'\nWarm regards,',
        r'\nThanks,',
        r'\nThank you,',
        r'\nSincerely,',
        r'\nCheers,',
        r'\nWith love,',
        r'\nYours truly,',
    ]
    for pattern in signature_patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            text = text[:match.start()]
            break   # stop at the first signature found

    return text.strip()


def chunk_text(text: str, max_words: int = 900) -> list[str]:
    """
    BART has a hard 1024-token input limit (~750-900 words).
    Split long text into sentence-aware chunks so each fits within the window.

    Strategy:
      - Split on sentence boundaries (., !, ?)
      - Accumulate sentences into a chunk until word limit is reached
      - Start a new chunk for the next sentence
    """
    sentences = re.split(r'(?<=[.!?])\s+', text)
    chunks: list[str] = []
    current_sentences: list[str] = []
    current_word_count = 0

    for sentence in sentences:
        sentence_words = len(sentence.split())
        if current_word_count + sentence_words > max_words:
            if current_sentences:
                chunks.append(' '.join(current_sentences))
            current_sentences = [sentence]
            current_word_count = sentence_words
        else:
            current_sentences.append(sentence)
            current_word_count += sentence_words

    if current_sentences:
        chunks.append(' '.join(current_sentences))

    return chunks if chunks else [text]


def summarize_text(text: str, style: str = "brief") -> dict:
    """
    Core summarization logic:
      1. Clean and chunk the input text
      2. Run each chunk through the BART model
      3. Concatenate chunk summaries
      4. Post-process based on style (e.g. convert bullets)
      5. Return summary + metadata

    Style configs (min_length, max_length) in tokens:
      brief    →  2-3 sentence overview
      bullets  →  key points as bullet list
      detailed →  comprehensive paragraph
      tldr     →  one punchy sentence
    """
    text = clean_text(text)
    original_word_count = len(text.split())

    style_config = {
        "brief":    {"min_length": 30,  "max_length": 80},
        "bullets":  {"min_length": 60,  "max_length": 150},
        "detailed": {"min_length": 80,  "max_length": 220},
        "tldr":     {"min_length": 15,  "max_length": 40},
    }
    cfg = style_config.get(style, style_config["brief"])

    # Split into chunks if text is long
    chunks = chunk_text(text)
    logger.info(f"Summarizing {len(chunks)} chunk(s) | style={style} | words={original_word_count}")

    chunk_summaries = []
    for i, chunk in enumerate(chunks):
        word_count = len(chunk.split())
        if word_count < 20:
            # Chunk too short — include as-is
            chunk_summaries.append(chunk)
            continue

        logger.info(f"  → chunk {i+1}/{len(chunks)}: {word_count} words")
        inputs = tokenizer(chunk, return_tensors="pt", max_length=1024, truncation=True)
        summary_ids = model.generate(
            inputs["input_ids"],
            min_length=cfg["min_length"],
            max_length=cfg["max_length"],
            do_sample=False,
)
        summary = tokenizer.decode(summary_ids[0], skip_special_tokens=True)
        chunk_summaries.append(summary)

    # Merge all chunk summaries into one
    merged_summary = " ".join(chunk_summaries)

    # Post-process: bullet style → convert sentences to "• " list
    if style == "bullets":
        sentences = re.split(r'(?<=[.!?])\s+', merged_summary)
        merged_summary = "\n".join(
            f"• {s.strip()}" for s in sentences if s.strip()
        )

    summary_word_count = len(merged_summary.split())
    reduction_pct = max(
        0, round((1 - summary_word_count / max(original_word_count, 1)) * 100)
    )

    return {
        "summary":        merged_summary,
        "original_words": original_word_count,
        "summary_words":  summary_word_count,
        "reduction_pct":  reduction_pct,
        "chunks_processed": len(chunks),
        "model":          MODEL_NAME,
        "style":          style,
    }


# ══════════════════════════════════════════════════════════════════════════════
#  API Routes
# ══════════════════════════════════════════════════════════════════════════════

@app.route("/health", methods=["GET"])
def health():
    """
    GET /health
    Returns server status and loaded model name.
    Used by the Chrome extension to show the green/red status dot.
    """
    return jsonify({
        "status": "ok",
        "model": MODEL_NAME,
    })


@app.route("/summarize", methods=["POST"])
def summarize():
    """
    POST /summarize
    Body (JSON):
        text   : str  — the email/article text to summarize (required)
        style  : str  — one of: brief | bullets | detailed | tldr (optional, default: brief)

    Response (JSON):
        summary        : str   — the generated summary
        original_words : int   — word count of input
        summary_words  : int   — word count of summary
        reduction_pct  : int   — percentage reduction (e.g. 82)
        chunks_processed: int  — how many chunks were summarized
        model          : str   — HuggingFace model used
        style          : str   — style that was applied
    """
    data = request.get_json(silent=True)

    # ── Validate request ───────────────────────────────────────────────────────
    if not data:
        return jsonify({"error": "Request body must be JSON"}), 400

    text = data.get("text", "").strip()
    style = data.get("style", "brief").strip().lower()

    if not text:
        return jsonify({"error": "Field 'text' is required"}), 400
    if len(text) < 50:
        return jsonify({"error": "Text too short — minimum 50 characters"}), 400
    if len(text) > 50_000:
        return jsonify({"error": "Text too long — maximum 50,000 characters"}), 400
    if style not in ("brief", "bullets", "detailed", "tldr"):
        return jsonify({"error": "Invalid style — choose: brief | bullets | detailed | tldr"}), 400

    # ── Run summarization ──────────────────────────────────────────────────────
    try:
        result = summarize_text(text, style)
        logger.info(f"✅ Done — {result['original_words']}w → {result['summary_words']}w ({result['reduction_pct']}% reduction)")
        return jsonify(result)
    except Exception as exc:
        logger.error(f"Summarization error: {exc}", exc_info=True)
        return jsonify({"error": "Summarization failed", "detail": str(exc)}), 500


# ══════════════════════════════════════════════════════════════════════════════
#  Entry point
# ══════════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    logger.info("🚀 Starting Flask server at http://localhost:5000")
    app.run(host="0.0.0.0", port=5000, debug=False)
