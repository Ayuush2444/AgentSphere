import base64
import io

import httpx
import pytest
from docx import Document
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from processor.main import app, embed

client = TestClient(app)

@pytest.mark.parametrize(("name", "payload"), [
    ("note.txt", b"team policy " * 45),
    ("note.md", b"# Team policy\nReview before publishing"),
    ("note.csv", b"current,expected\nreview,required"),
])
def test_text_formats(name, payload):
    data = {"name": name, "content": base64.b64encode(payload).decode(), "size": 100, "overlap": 10}
    response = client.post("/ingest", json=data)
    assert response.status_code == 200
    result = response.json()
    assert result["bytes"] == len(payload)
    assert result["chunks"][0]["vector"] == embed(result["chunks"][0]["text"])
    assert client.post("/ingest", json=data).json() == result

def test_docx_and_bad_signature():
    buffer = io.BytesIO()
    document = Document()
    document.add_paragraph("Synthetic policy")
    document.save(buffer)
    assert client.post("/ingest", json={"name":"file.docx","content":base64.b64encode(buffer.getvalue()).decode()}).status_code == 200
    assert client.post("/ingest", json={"name":"file.pdf","content":"c3B1cmlvdXM="}).status_code == 422

def test_extracts_visible_pdf_text():
    writer = PdfWriter()
    page = writer.add_blank_page(width=300, height=200)
    font = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    })
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font}),
    })
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 20 120 Td (Synthetic release policy) Tj ET")
    page.replace_contents(stream)
    buffer = io.BytesIO()
    writer.write(buffer)
    response = client.post("/ingest", json={"name":"policy.pdf","content":base64.b64encode(buffer.getvalue()).decode()})
    assert response.status_code == 200
    assert response.json()["chunks"][0]["text"] == "Synthetic release policy"

def test_mock_stream():
    response = client.post("/stream", json={"instruction":"Write a summary", "input":"Synthetic input"})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert "event: complete" in response.text
    assert "Synthetic input" in response.text

def test_provider_fallback_and_strict_outage(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "synthetic-key-for-test")
    attempts = []
    def timeout(*args, **kwargs):
        attempts.append(kwargs["timeout"])
        raise httpx.ReadTimeout("synthetic outage")
    monkeypatch.setattr(httpx, "post", timeout)
    body = {"instruction":"Summarize","input":"Local sample","provider":"openai"}
    response = client.post("/generate",json=body)
    assert response.json()["provider"] == "mock"
    assert len(attempts) == 2
    assert client.post("/generate",json={**body,"fallback":False}).status_code == 503
    assert len(attempts) == 4
