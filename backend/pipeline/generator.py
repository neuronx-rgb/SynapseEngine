"""
backend/pipeline/generator.py
Generates three artifacts from resolved requirements:
1. OpenAPI 3 YAML
2. SQL DDL
3. Test Plan JSON

Each artifact carries source_req_ids for full traceability.
Splits into separate LLM calls to stay within token limits.
"""
from __future__ import annotations

import json
import re
from typing import List

import yaml

from backend.llm import generate_json
from backend.models import (
    ArtifactOut,
    ArtifactType,
    IssueOut,
    OpenAPIGenerateResult,
    ParsedRequirement,
    ParseResult,
    SQLGenerateResult,
    TestCase,
    TestPlanResult,
)

# ---------------------------------------------------------------------------
# OpenAPI generation
# ---------------------------------------------------------------------------

OPENAPI_PROMPT = """
You are an API designer. Generate a concise, valid OpenAPI 3.0.3 YAML specification for these requirements.

Requirements:
{reqs_json}

Rules:
- Keep YAML compact (under 65 lines) with inline schemas and concise descriptions
- Include core endpoints (GET/POST/etc.) implied by the requirements
- Include 200/201 and 400/500 responses (inline, avoid $ref to missing components)
- Add x-source-requirements: [REQ-...] on each operation

Return ONLY compact JSON:
{{"yaml_content":"<valid OpenAPI 3.0.3 YAML>","source_req_ids":["REQ-001"]}}
"""


def _fallback_openapi(requirements: List[ParsedRequirement]) -> str:
    paths = {}
    for idx, r in enumerate(requirements, start=1):
        ent = next((e for e in r.entities if re.match(r"^[a-zA-Z][a-zA-Z0-9_]*$", e)), f"resource_{idx}")
        slug = re.sub(r"[^a-z0-9_]+", "_", ent.lower()).strip("_") or f"resource_{idx}"
        path_key = f"/{slug}"
        if path_key not in paths:
            paths[path_key] = {}
        method = "post" if any(a in ("create", "book", "schedule", "register", "store", "save") for a in r.actions) else "get"
        if method in paths[path_key]:
            method = "post" if method == "get" else "put"
        paths[path_key][method] = {
            "summary": f"Handle {slug} ({r.req_id})",
            "description": r.text,
            "x-source-requirements": [r.req_id],
            "responses": {
                "200": {"description": "Successful response"},
                "400": {"description": "Bad request"},
                "422": {"description": "Validation error"},
                "500": {"description": "Internal server error"},
            },
        }
    if not paths:
        paths["/items"] = {
            "get": {
                "summary": "List items",
                "x-source-requirements": [r.req_id for r in requirements],
                "responses": {"200": {"description": "OK"}},
            }
        }
    spec = {
        "openapi": "3.0.3",
        "info": {"title": "Synapse Generated API", "version": "1.0.0"},
        "paths": paths,
    }
    return yaml.safe_dump(spec, sort_keys=False)


def _fallback_sql(requirements: List[ParsedRequirement]) -> str:
    tables_seen = set()
    ddl_parts: List[str] = []
    for idx, r in enumerate(requirements, start=1):
        ent = next((e for e in r.entities if re.match(r"^[a-zA-Z][a-zA-Z0-9_]*$", e)), f"record_{idx}")
        tname = re.sub(r"[^a-z0-9_]+", "_", ent.lower()).strip("_") or f"record_{idx}"
        if tname in ("system", "user", "order", "group", "table"):
            tname = f"{tname}_items"
        if tname in tables_seen:
            continue
        tables_seen.add(tname)
        ddl_parts.append(
            f"-- Source: {r.req_id}\n"
            f"CREATE TABLE IF NOT EXISTS {tname} (\n"
            f"    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
            f"    name TEXT NOT NULL,\n"
            f"    details TEXT,\n"
            f"    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n"
            f"    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n"
            f");"
        )
    return "\n\n".join(ddl_parts)


def _fallback_tests(requirements: List[ParsedRequirement]) -> TestPlanResult:
    cases: List[TestCase] = []
    tc_num = 1
    for r in requirements:
        cases.append(TestCase(
            test_id=f"TC-{tc_num:03d}",
            name=f"Verify {r.req_id} positive path",
            category="positive",
            req_ids=[r.req_id],
            description=f"Verify valid execution for: {r.text}",
            input_data={"requirement": r.req_id},
            expected_outcome="Operation succeeds with HTTP 200 and expected state change.",
        ))
        tc_num += 1
        cases.append(TestCase(
            test_id=f"TC-{tc_num:03d}",
            name=f"Verify {r.req_id} invalid/unauthorized handling",
            category="negative",
            req_ids=[r.req_id],
            description=f"Verify invalid input or unauthorized access for: {r.text}",
            input_data={"invalid": True},
            expected_outcome="Operation rejects request with HTTP 400/401/422.",
        ))
        tc_num += 1
    return TestPlanResult(test_cases=cases)


def generate_openapi(requirements: List[ParsedRequirement]) -> ArtifactOut:
    reqs_simple = [{"id": r.req_id, "text": r.text} for r in requirements]
    prompt = OPENAPI_PROMPT.format(reqs_json=json.dumps(reqs_simple))
    result = generate_json(prompt, OpenAPIGenerateResult)
    yaml_content = result.yaml_content if result.yaml_content.strip() else _fallback_openapi(requirements)
    return ArtifactOut(
        artifact_type=ArtifactType.openapi,
        content=yaml_content,
        is_valid=False,
        validation_errors=[],
    )


# ---------------------------------------------------------------------------
# SQL DDL generation
# ---------------------------------------------------------------------------

SQL_PROMPT = """
You are a database architect. Generate a concise SQLite-compatible SQL DDL (CREATE TABLE statements) for these requirements.

Requirements:
{reqs_json}

Rules:
- Keep DDL compact (under 45 lines) covering the core tables
- Add PRIMARY KEY, NOT NULL, UNIQUE, FOREIGN KEY constraints where needed
- Add a brief `-- Source: REQ-...` comment above each table

Return ONLY compact JSON:
{{"ddl_content":"<valid SQLite CREATE TABLE DDL>","source_req_ids":["REQ-001"]}}
"""


def generate_sql(requirements: List[ParsedRequirement]) -> ArtifactOut:
    reqs_simple = [{"id": r.req_id, "text": r.text, "constraints": [c.model_dump() for c in r.constraints]}
                   for r in requirements]
    prompt = SQL_PROMPT.format(reqs_json=json.dumps(reqs_simple))
    result = generate_json(prompt, SQLGenerateResult)
    ddl_content = result.ddl_content if result.ddl_content.strip() else _fallback_sql(requirements)
    return ArtifactOut(
        artifact_type=ArtifactType.sql_ddl,
        content=ddl_content,
        is_valid=False,
        validation_errors=[],
    )


# ---------------------------------------------------------------------------
# Test plan generation
# ---------------------------------------------------------------------------

TEST_PLAN_PROMPT = """
You are a QA engineer. Generate a concise test plan covering positive, negative, and boundary test cases.

Requirements:
{reqs_json}

Rules:
- Generate 1 to 2 concise test cases per requirement (maximum 6 test cases total)
- Reference source requirement IDs in req_ids and keep descriptions to 1 short sentence

Return ONLY compact JSON:
{{"test_cases":[{{"test_id":"TC-001","name":"...","category":"positive|negative|boundary","req_ids":["REQ-001"],"description":"...","input_data":{{}},"expected_outcome":"..."}}]}}
"""


def generate_tests(requirements: List[ParsedRequirement]) -> ArtifactOut:
    reqs_simple = [{"id": r.req_id, "text": r.text, "constraints": [c.model_dump() for c in r.constraints]}
                   for r in requirements]
    prompt = TEST_PLAN_PROMPT.format(reqs_json=json.dumps(reqs_simple))
    result = generate_json(prompt, TestPlanResult)
    if not result.test_cases:
        result = _fallback_tests(requirements)
    return ArtifactOut(
        artifact_type=ArtifactType.test_plan,
        content=result.model_dump_json(indent=2),
        is_valid=False,
        validation_errors=[],
    )


# ---------------------------------------------------------------------------
# Orchestrator
# ---------------------------------------------------------------------------

def generate_all(parse_result: ParseResult, issues: List[IssueOut]) -> List[ArtifactOut]:
    """
    Generate all three artifacts. Raises if blocking issues remain open.
    """
    from backend.pipeline.clarifier import has_blocking_issues
    if has_blocking_issues(issues):
        raise ValueError("Cannot generate artifacts while blocking issues are open.")

    requirements = parse_result.requirements
    artifacts = [
        generate_openapi(requirements),
        generate_sql(requirements),
        generate_tests(requirements),
    ]
    return artifacts
