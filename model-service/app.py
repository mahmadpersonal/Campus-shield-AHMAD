"""Optional CPU inference service for a self-hosted URLBERT Tiny v4."""
import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
from urllib.parse import urlsplit

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer

MODEL = "CrabInHoney/urlbert-tiny-v4-phishing-classifier"
REVISION = "fd962a5"
TOKEN = os.environ["CAMPUSSHIELD_MODEL_TOKEN"]
if len(TOKEN) < 32:
    raise RuntimeError("Set a model service token at least 32 characters long.")

tokenizer = AutoTokenizer.from_pretrained(MODEL, revision=REVISION, trust_remote_code=False)
model = AutoModelForSequenceClassification.from_pretrained(
    MODEL, revision=REVISION, use_safetensors=True, trust_remote_code=False
).eval()
model_lock = Lock()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def send_json(self, status, message):
        payload = json.dumps(message).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def do_POST(self):
        if self.path != "/predict":
            return self.send_json(404, {"error": "Endpoint not found."})
        auth = self.headers.get("Authorization", "").encode()
        if not hmac.compare_digest(auth, f"Bearer {TOKEN}".encode()):
            return self.send_json(401, {"error": "Unauthorized."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= 4096:
                raise ValueError()
            address = urlsplit(json.loads(self.rfile.read(size))["url"])
            if address.scheme not in ("http", "https") or not address.hostname:
                raise ValueError()
            if address.username or address.password or address.path not in ("", "/") or address.query or address.fragment:
                raise ValueError()
        except (ValueError, KeyError, TypeError):
            return self.send_json(400, {"error": "Expected a redacted URL."})
        model_input = f"{address.scheme}://{address.netloc}/"
        tokens = tokenizer(model_input, return_tensors="pt", max_length=128, truncation=True)
        with model_lock, torch.inference_mode():
            logits = model(**tokens).logits
            probability = torch.softmax(logits, dim=-1)[0, 1].item()
        return self.send_json(200, {"phishingProbability": probability})


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8080"))
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
