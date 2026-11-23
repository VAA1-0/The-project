#!/usr/bin/env python3
"""Verify a persisted Communications Forensics profile for a saved analysis."""

from __future__ import annotations

import argparse
import hashlib
import json
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "outputs" / "api_results"


def request_json(url: str, *, payload: dict | None = None, token: str | None = None) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
    with urllib.request.urlopen(request, timeout=180) as response:
        return json.loads(response.read().decode("utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("analysis_id")
    parser.add_argument("--project", required=True)
    parser.add_argument("--workspace", default="default")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    args = parser.parse_args()

    session = request_json(
        f"{args.base_url}/api/auth/local/runtime-session",
        payload={"project_id": args.project, "workspace_id": args.workspace},
    )
    query = urllib.parse.urlencode({"project_id": args.project, "workspace_id": args.workspace})
    projection = request_json(
        f"{args.base_url}/api/forensic-board/{args.analysis_id}/lenses/communication?{query}",
        token=session["session_token"],
    )
    profile = projection["profile"]["communication"]
    receipt_path = RESULTS / args.analysis_id / "communicational_profile.json"
    receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
    digest = hashlib.sha256(
        json.dumps(profile, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    ).hexdigest()
    graph = profile["argument_graph"]
    nodes = graph.get("nodes", [])
    relations = graph.get("edges", [])
    valid = (
        receipt.get("analysis_id") == args.analysis_id
        and receipt.get("project_id") == args.project
        and receipt.get("profile_sha256") == digest
        and receipt.get("profile") == profile
        and all(node.get("truth_status") == "undetermined" for node in nodes)
        and all(node.get("temporal_scope", {}).get("start") is not None for node in nodes)
        and all(relation.get("independence") == "shared_source" for relation in relations)
    )
    print(json.dumps({
        "analysis_id": args.analysis_id,
        "status": projection.get("status"),
        "families": len(profile.get("families", [])),
        "utterances": profile.get("summary", {}).get("utterances"),
        "argument_nodes": len(nodes),
        "argument_relations": len(relations),
        "truth_statuses": sorted({node.get("truth_status") for node in nodes}),
        "receipt_valid": valid,
        "receipt_path": str(receipt_path.relative_to(ROOT)),
    }, ensure_ascii=False))
    return 0 if valid else 1


if __name__ == "__main__":
    raise SystemExit(main())
