import copy
import json
from pathlib import Path

from jsonschema import Draft202012Validator

from src.backend.analysis.topic_analysis_validation import (
    load_schema as load_runtime_schema,
    validate_topic_analysis,
)


SCHEMA_PATH = (
    Path(__file__).resolve().parents[1]
    / "docs"
    / "schemas"
    / "Datascene_Topic_Analysis_Lens_0.1.1.schema.json"
)


def load_schema() -> dict:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def test_topic_analysis_schema_and_examples_are_valid() -> None:
    schema = load_schema()
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)

    for example in schema["examples"]:
        validator.validate(example)


def test_narrative_agent_topic_requires_narrative_agent_id() -> None:
    schema = load_schema()
    aggregate_schema = schema["$defs"]["aggregate"]
    validator = Draft202012Validator(aggregate_schema)
    aggregate = copy.deepcopy(schema["examples"][1]["aggregates"][0])
    aggregate["metric"] = "narrative_agent_topic"
    aggregate["topic_ids"] = ["topic1"]
    aggregate.pop("narrative_agent_id", None)

    errors = list(validator.iter_errors(aggregate))
    assert any("narrative_agent_id" in error.message for error in errors)

    aggregate["narrative_agent_id"] = "narrative-agent:1"
    validator.validate(aggregate)


def test_runtime_validator_accepts_vendored_examples_without_writing() -> None:
    for example in load_runtime_schema()["examples"]:
        result = validate_topic_analysis(example, expected_analysis_id=example["analysis_id"])
        assert result["valid"] is True
        assert result["non_writing"] is True
        assert result["issues"] == []


def test_runtime_validator_rejects_analysis_boundary_mismatch() -> None:
    example = load_runtime_schema()["examples"][0]
    result = validate_topic_analysis(example, expected_analysis_id="another-analysis")

    assert result["structural_valid"] is True
    assert result["semantic_valid"] is False
    assert result["issues"][0]["code"] == "analysis_boundary_mismatch"


def test_runtime_validator_rejects_duplicate_ids_and_unresolved_references() -> None:
    example = copy.deepcopy(load_runtime_schema()["examples"][0])
    example["units"][1]["id"] = example["units"][0]["id"]
    example["coverage"][0]["pointer_ids"] = ["missing-pointer"]
    result = validate_topic_analysis(example)

    assert result["structural_valid"] is True
    assert result["semantic_valid"] is False
    codes = {issue["code"] for issue in result["issues"]}
    assert "duplicate_identifier" in codes
    assert "unresolved_reference" in codes


def test_runtime_validator_rejects_empty_text_range() -> None:
    example = copy.deepcopy(load_runtime_schema()["examples"][0])
    example["pointers"][0]["text_range"]["end_char"] = example["pointers"][0]["text_range"]["start_char"]
    result = validate_topic_analysis(example)

    assert any(issue["code"] == "invalid_half_open_range" for issue in result["issues"])


def test_narrative_agent_topic_membership_must_match_occurrences() -> None:
    example = copy.deepcopy(load_runtime_schema()["examples"][1])
    aggregate = example["aggregates"][0]
    aggregate["metric"] = "narrative_agent_topic"
    aggregate["narrative_agent_id"] = "narrative-agent:bond"
    aggregate["topic_ids"] = ["topic1"]
    result = validate_topic_analysis(example)

    assert any(issue["code"] == "aggregate_membership_mismatch" for issue in result["issues"])

    for occurrence in example["occurrences"]:
        occurrence["narrative_agent_ids"] = ["narrative-agent:bond"]
    result = validate_topic_analysis(example)
    assert result["valid"] is True


def test_api_exposes_non_writing_topic_validation_boundary() -> None:
    source = Path("api_server.py").read_text(encoding="utf-8")

    assert '@app.post("/api/analysis/{analysis_id}/communication/topic-analysis/validate"' in source
    assert "return validate_topic_analysis(payload, expected_analysis_id=analysis_id)" in source
