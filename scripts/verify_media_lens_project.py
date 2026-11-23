#!/usr/bin/env python3
"""Verify Media Forensics hydration and durable receipts for a saved project."""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.error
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
    parser.add_argument("project_id")
    parser.add_argument("--workspace", default="default")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    args = parser.parse_args()

    catalogue = json.loads((RESULTS / "catalogue_index.json").read_text(encoding="utf-8"))
    analyses = [
        (analysis_id, row)
        for analysis_id, row in catalogue.get("analyses", {}).items()
        if row.get("project_id") == args.project_id
    ]
    if not analyses:
        print(f"No saved analyses found for project {args.project_id}", file=sys.stderr)
        return 2

    session = request_json(
        f"{args.base_url}/api/auth/local/runtime-session",
        payload={"project_id": args.project_id, "workspace_id": args.workspace},
    )
    token = session["session_token"]
    failures = 0
    for analysis_id, catalogue_row in analyses:
        query = urllib.parse.urlencode({"project_id": args.project_id, "workspace_id": args.workspace})
        try:
            projection = request_json(
                f"{args.base_url}/api/forensic-board/{analysis_id}/lenses/media?{query}",
                token=token,
            )
            profile = projection["profile"]["media"]
            receipt_path = RESULTS / analysis_id / "media_profile.json"
            receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
            digest = hashlib.sha256(
                json.dumps(profile, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
            ).hexdigest()
            production = next(row for row in profile["families"] if row["family_id"] == "production_form")
            classifications = [
                row["label"]
                for row in production["observations"]
                if row.get("status") == "candidate"
            ]
            valid = (
                receipt.get("analysis_id") == analysis_id
                and receipt.get("project_id") == args.project_id
                and receipt.get("profile_sha256") == digest
                and receipt.get("profile") == profile
            )
            if not valid:
                failures += 1
            print(json.dumps({
                "analysis_id": analysis_id,
                "filename": catalogue_row.get("filename"),
                "lens_status": projection.get("status"),
                "available_fields": profile.get("summary", {}).get("available_fields"),
                "timestamped_observations": profile.get("summary", {}).get("timestamped_observations"),
                "production_form_candidates": classifications,
                "receipt_valid": valid,
            }, ensure_ascii=False))
        except (KeyError, OSError, ValueError, urllib.error.URLError) as exc:
            failures += 1
            print(json.dumps({
                "analysis_id": analysis_id,
                "filename": catalogue_row.get("filename"),
                "error": str(exc),
            }, ensure_ascii=False))

    print(json.dumps({"project_id": args.project_id, "analyses": len(analyses), "failures": failures}))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
