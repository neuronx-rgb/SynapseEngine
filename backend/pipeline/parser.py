"""
backend/pipeline/parser.py
Parses raw requirement text into atomic requirements with IDs.
Extracts entities, actions, and structured constraints.
"""
from __future__ import annotations

import json
import re
from typing import List

from backend.llm import generate_json
from backend.models import ParseResult, ParsedRequirement, ConstraintSchema


# Use string concatenation to avoid .format() conflicts with JSON braces in template
def _build_parse_prompt(text: str) -> str:
    return (
        "You are a requirements engineer. Split the following product requirements text into\n"
        "individual atomic requirements. For each requirement:\n"
        "- Assign an ID like REQ-001, REQ-002, etc.\n"
        "- Write a clear, standalone requirement text (restate it, do not abbreviate)\n"
        "- Extract the original source_sentence from the input\n"
        "- List up to 4 key entities (nouns: users, accounts) and up to 4 key actions (verbs: create, share, validate)\n"
        "- Extract structured constraints as a list of objects with fields:\n"
        "  subject (string), attribute (string), op (one of ==, !=, <, <=, >, >=), value (any)\n"
        "  Include constraints for numeric bounds or mutually exclusive policies (e.g. storage location).\n"
        '  Example: "orders over $500" -> {"subject":"order","attribute":"amount","op":">","value":500}\n'
        "\n"
        "Return ONLY compact valid JSON (no extra indentation or prose) matching this schema:\n"
        '{"requirements":[{"req_id":"REQ-001","text":"...","source_sentence":"...","entities":["..."],"actions":["..."],"constraints":[]}]}\n'
        "\n"
        "Requirements text:\n"
        "---\n"
        f"{text.strip()}\n"
        "---\n"
    )


_STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "could", "do",
    "for", "from", "has", "have", "in", "into", "is", "it", "its", "may",
    "might", "must", "not", "of", "on", "only", "or", "should", "that", "the",
    "their", "there", "these", "this", "to", "where", "which", "will", "with",
    "would",
}

_ACTION_VERBS = {
    "create", "view", "read", "book", "schedule", "update", "edit", "delete",
    "remove", "store", "save", "approve", "reject", "authenticate", "login",
    "register", "share", "send", "receive", "validate", "verify", "search",
    "list", "export", "download", "upload", "manage", "notify", "encrypt",
}


def _extract_deterministic_constraints(sentence: str) -> List[ConstraintSchema]:
    constraints: List[ConstraintSchema] = []
    lower = sentence.lower()

    # Storage location rules (e.g., local servers vs public cloud)
    if re.search(r"\b(local\s+servers?|on[- ]premise|on[- ]prem)\b", lower):
        constraints.append(ConstraintSchema(
            subject="data", attribute="storage_location", op="==", value="local_servers"
        ))
    elif re.search(r"\b(public\s+cloud|cloud\s+service)\b", lower):
        constraints.append(ConstraintSchema(
            subject="data", attribute="storage_location", op="==", value="public_cloud"
        ))

    # Numeric bounds (e.g., "over $500", "at least 8", "under 100")
    num_patterns = [
        (r"\b(?:over|above|more than|greater than)\s+\$?(\d+(?:\.\d+)?)\b", ">"),
        (r"\b(?:under|below|less than)\s+\$?(\d+(?:\.\d+)?)\b", "<"),
        (r"\b(?:at least|minimum of|minimum)\s+\$?(\d+(?:\.\d+)?)\b", ">="),
        (r"\b(?:at most|maximum of|maximum|up to)\s+\$?(\d+(?:\.\d+)?)\b", "<="),
    ]
    for pat, op in num_patterns:
        for m in re.finditer(pat, lower):
            val_str = m.group(1)
            val = float(val_str) if "." in val_str else int(val_str)
            constraints.append(ConstraintSchema(
                subject="system", attribute="threshold", op=op, value=val
            ))

    return constraints


def _deterministic_parse(text: str) -> ParseResult:
    """Fallback sentence-level parser when all LLM providers are unavailable."""
    raw_sentences = [
        s.strip()
        for s in re.split(r"(?<=[.!?])\s+|\n+", text.strip())
        if s.strip()
    ]
    reqs: List[ParsedRequirement] = []
    for i, sent in enumerate(raw_sentences, start=1):
        words = re.findall(r"[A-Za-z][A-Za-z0-9_]*", sent.lower())
        actions = list(dict.fromkeys(w for w in words if w in _ACTION_VERBS))
        entities = list(dict.fromkeys(
            w for w in words if len(w) > 2 and w not in _STOPWORDS and w not in _ACTION_VERBS
        ))[:8]
        reqs.append(ParsedRequirement(
            req_id=f"REQ-{i:03d}",
            text=sent,
            source_sentence=sent,
            entities=entities,
            actions=actions,
            constraints=_extract_deterministic_constraints(sent),
        ))
    return ParseResult(requirements=reqs)


def parse_requirements(text: str) -> ParseResult:
    """
    Split raw text into atomic ParsedRequirements.
    In MOCK_MODE the LLM layer returns fixture data.
    Falls back to deterministic sentence parsing if LLM returns empty.
    """
    prompt = _build_parse_prompt(text)
    result = generate_json(prompt, ParseResult)
    if not result.requirements and text.strip():
        result = _deterministic_parse(text)
    # Ensure IDs are unique and well-formed
    seen: set[str] = set()
    cleaned: List[ParsedRequirement] = []
    for i, req in enumerate(result.requirements, start=1):
        if not req.req_id or req.req_id in seen:
            req = req.model_copy(update={"req_id": f"REQ-{i:03d}"})
        seen.add(req.req_id)
        cleaned.append(req)
    return ParseResult(requirements=cleaned)
