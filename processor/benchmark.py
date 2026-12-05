import base64
import json
import statistics
import time
from processor.main import Ingestion, ingest

payload = b"release notes and review queue " * 2000
body = Ingestion(name="benchmark.txt", content=base64.b64encode(payload).decode())
times = []
reference = ingest(body)
for _ in range(30):
    start = time.perf_counter()
    result = ingest(body)
    times.append((time.perf_counter() - start) * 1000)
    assert result == reference
print(json.dumps({
    "samples": len(times), "bytes": len(payload), "chunks": len(reference["chunks"]),
    "median_ms": round(statistics.median(times), 3),
    "p95_ms": round(sorted(times)[28], 3), "result": "all outputs matched reference",
    "scope": "in-process extraction, chunking and hashing"
}, indent=2))
