import base64
import csv
import hashlib
import io
import json
import math
import os
import re
import time
import zipfile
from pathlib import Path

import httpx
from docx import Document
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from pypdf import PdfReader

app = FastAPI(title="AgentSphere Processing Gateway", version="1.0.0")

class Ingestion(BaseModel):
    name: str = Field(max_length=240)
    content: str = Field(max_length=2_800_000)
    size: int = Field(default=480, ge=100, le=2000)
    overlap: int = Field(default=60, ge=0, le=300)

class Generation(BaseModel):
    instruction: str = Field(max_length=4000)
    input: str = Field(max_length=12000)
    provider: str = Field(default="mock", pattern="^(mock|openai)$")
    model: str = Field(default="gpt-4.1-mini", max_length=100)
    fallback: bool = True

class Embedding(BaseModel):
    text: str = Field(max_length=12000)

def embed(text: str):
    vector = [0] * 64
    for token in re.findall(r"\w+", text.lower()):
        digest = hashlib.blake2b(token.encode(), digest_size=2).digest()
        vector[digest[0] % len(vector)] += 1 if digest[1] % 2 else -1
    norm = math.sqrt(sum(value * value for value in vector)) or 1
    return [value / norm for value in vector]

def extract(name: str, data: bytes):
    extension = Path(name).suffix.lower()
    if extension == ".pdf" and data.startswith(b"%PDF-"):
        reader = PdfReader(io.BytesIO(data))
        if len(reader.pages) > 100:
            raise ValueError("PDF exceeds 100 pages")
        return "\n".join(page.extract_text() for page in reader.pages)
    if extension == ".docx" and data.startswith(b"PK"):
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > 250 or sum(entry.file_size for entry in entries) > 12_000_000:
                raise ValueError("DOCX exceeds extraction limits")
        document = Document(io.BytesIO(data))
        paragraphs = [paragraph.text for paragraph in document.paragraphs]
        for table in document.tables:
            paragraphs.extend(" | ".join(cell.text for cell in row.cells) for row in table.rows)
        return "\n".join(paragraphs)
    if extension in {".txt", ".md", ".csv"}:
        text = data.decode("utf-8-sig")
        if any(ord(char) < 32 and char not in "\n\r\t" for char in text):
            raise ValueError("Invalid text document")
        if extension == ".csv":
            return "\n".join(" | ".join(row) for row in csv.reader(io.StringIO(text), strict=True))
        return text
    raise ValueError("Unsupported file type or invalid signature")

@app.get("/health")
def health():
    return {"status": "ok", "providers": {"mock": "ready", "openai": "configured" if os.getenv("OPENAI_API_KEY") else "missing_credentials"}}

@app.post("/embed")
def embedding(body: Embedding):
    return {"vector": embed(body.text)}

@app.post("/ingest")
def ingest(body: Ingestion):
    if body.overlap >= body.size:
        raise HTTPException(422, "Overlap must be smaller than chunk size")
    try:
        data = base64.b64decode(body.content, validate=True)
        if not data or len(data) > 2_000_000:
            raise ValueError("File must be between 1 byte and 2 MB")
        content = extract(body.name, data).strip()
        if not content or len(content) > 120_000:
            raise ValueError("Extracted text must be between 1 and 120,000 characters")
    except Exception as error:
        raise HTTPException(422, "Document extraction failed or file exceeds limits") from error
    chunks = []
    for start in range(0, len(content), body.size - body.overlap):
        chunk = content[start:start + body.size]
        chunks.append({"text": chunk, "vector": embed(chunk)})
        if start + body.size >= len(content):
            break
    return {"checksum": hashlib.sha256(data).hexdigest(), "bytes": len(data), "chunks": chunks}

def generate(body: Generation):
    key = os.getenv("OPENAI_API_KEY")
    if body.provider == "openai":
        if key:
            for attempt in range(2):
                try:
                    response = httpx.post(
                        "https://api.openai.com/v1/chat/completions",
                        headers={"Authorization": f"Bearer {key}"},
                        json={"model": body.model, "max_completion_tokens": 256, "messages": [
                            {"role": "system", "content": body.instruction},
                            {"role": "user", "content": body.input},
                        ]},
                        timeout=httpx.Timeout(3, connect=2),
                    )
                    response.raise_for_status()
                    text = response.json()["choices"][0]["message"]["content"]
                    if not isinstance(text, str):
                        raise ValueError("Unexpected provider response")
                    return {"text": text[:12000], "provider": "openai"}
                except httpx.HTTPStatusError as error:
                    if error.response.status_code < 500 and error.response.status_code != 429:
                        break
                except (httpx.RequestError, ValueError, KeyError, TypeError, IndexError):
                    pass
                if attempt == 0:
                    time.sleep(0.15)
        if not body.fallback:
            raise HTTPException(503, "Model provider unavailable")
    return {"text": "Mock response\n" + body.input[:600], "provider": "mock"}

@app.post("/generate")
def generation(body: Generation):
    return generate(body)

@app.post("/stream")
def stream(body: Generation):
    result = generate(body)
    def events():
        for word in result["text"].splitlines(keepends=True):
            yield "data: " + json.dumps({"text": word}) + "\n\n"
        yield "event: complete\ndata: " + json.dumps({"provider": result["provider"]}) + "\n\n"
    return StreamingResponse(events(), media_type="text/event-stream")
