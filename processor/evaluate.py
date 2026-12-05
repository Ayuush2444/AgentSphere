import json
from pathlib import Path

from processor.main import Generation, generate

dataset = Path(__file__).resolve().parents[1] / "sample_data/prompt-evaluations.json"
results = []
for row in json.loads(dataset.read_text(encoding="utf-8")):
    generated = generate(Generation.model_validate(row))
    checks = {
        "bounded_text": isinstance(generated.get("text"), str) and len(generated["text"]) <= 12000,
        "provider": generated.get("provider") == row["expectedProvider"],
        "expected_text": row["contains"] in generated.get("text", ""),
        "response_fields": set(generated) == {"text", "provider"},
    }
    results.append({"case": row["name"], "checks": checks, "passed": all(checks.values())})
print(json.dumps({"adapter":"mock","results":results}, indent=2))
if not all(result["passed"] for result in results):
    raise SystemExit(1)
