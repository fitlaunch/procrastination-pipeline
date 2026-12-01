import asyncio
import os
import json
from datetime import date

import httpx
from pydantic import ValidationError

from app.schemas import AIChatResponse


OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
OPENROUTER_MODEL = "openai/gpt-oss-120b"
OPENROUTER_TOTAL_TIMEOUT_SECONDS = 60.0

PRIORITY_SCHEMA = {"type": ["string", "null"], "enum": ["low", "medium", "high", None]}
DUE_DATE_SCHEMA = {"type": ["string", "null"], "format": "date"}


class OpenRouterConfigurationError(RuntimeError):
    pass


class OpenRouterUpstreamError(RuntimeError):
    pass


async def chat_completion(
    prompt: str,
    *,
    board: dict | None = None,
    history: list[dict] | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> AIChatResponse:
    api_key = os.environ.get("OPENROUTER_API_KEY")
    if not api_key:
        raise OpenRouterConfigurationError(
            "OPENROUTER_API_KEY is not configured."
        )

    context = (
        "You manage the user's Kanban board. "
        "Return only the requested JSON object. "
        "Treat card and column IDs in the current board JSON as authoritative. "
        "Match requested items by their visible titles, then use their IDs. "
        "For a requested board change, include the matching operation in "
        "board_updates and do not claim the change was made unless it is included. "
        "For a move, provide the card ID, target column ID, and a valid zero-based "
        "position; use the target column's current card count to append. "
        "If the requested card or column is ambiguous, ask for clarification "
        "without making changes. "
        "Card priority is low, medium, or high; due dates use YYYY-MM-DD. "
        "Use null for card fields you are not setting or changing. "
        f"Today is {date.today().isoformat()}."
    )
    if board is not None:
        context += f"\nCurrent board JSON:\n{json.dumps(board, ensure_ascii=False)}"

    messages = [{"role": "system", "content": context}]
    messages.extend(history or [])
    messages.append({"role": "user", "content": prompt})

    response_format = {
        "type": "json_schema",
        "json_schema": {
            "name": "kanban_chat_response",
            "strict": True,
            "schema": {
                "type": "object",
                "additionalProperties": False,
                "properties": {
                    "response": {"type": "string"},
                    "board_updates": {
                        "type": "array",
                        "items": {
                            "oneOf": [
                                {
                                    "type": "object",
                                    "additionalProperties": False,
                                    "properties": {
                                        "operation": {"type": "string", "const": "create_card"},
                                        "column_id": {"type": "string"},
                                        "title": {"type": "string", "minLength": 1},
                                        "details": {"type": "string"},
                                        "priority": PRIORITY_SCHEMA,
                                        "due_date": DUE_DATE_SCHEMA,
                                        "position": {"type": ["integer", "null"], "minimum": 0},
                                    },
                                    "required": [
                                        "operation",
                                        "column_id",
                                        "title",
                                        "details",
                                        "priority",
                                        "due_date",
                                        "position",
                                    ],
                                },
                                {
                                    "type": "object",
                                    "additionalProperties": False,
                                    "properties": {
                                        "operation": {"type": "string", "const": "edit_card"},
                                        "card_id": {"type": "string"},
                                        "title": {"type": ["string", "null"], "minLength": 1},
                                        "details": {"type": ["string", "null"]},
                                        "priority": PRIORITY_SCHEMA,
                                        "due_date": DUE_DATE_SCHEMA,
                                    },
                                    "required": [
                                        "operation",
                                        "card_id",
                                        "title",
                                        "details",
                                        "priority",
                                        "due_date",
                                    ],
                                },
                                {
                                    "type": "object",
                                    "additionalProperties": False,
                                    "properties": {
                                        "operation": {"type": "string", "const": "delete_card"},
                                        "card_id": {"type": "string"},
                                    },
                                    "required": ["operation", "card_id"],
                                },
                                {
                                    "type": "object",
                                    "additionalProperties": False,
                                    "properties": {
                                        "operation": {"type": "string", "const": "rename_column"},
                                        "column_id": {"type": "string"},
                                        "title": {"type": "string", "minLength": 1},
                                    },
                                    "required": ["operation", "column_id", "title"],
                                },
                                {
                                    "type": "object",
                                    "additionalProperties": False,
                                    "properties": {
                                        "operation": {"type": "string", "const": "move_card"},
                                        "card_id": {"type": "string"},
                                        "column_id": {"type": "string"},
                                        "position": {"type": "integer", "minimum": 0},
                                    },
                                    "required": ["operation", "card_id", "column_id", "position"],
                                },
                            ]
                        },
                    },
                },
                "required": ["response", "board_updates"],
            },
        },
    }

    try:
        async with asyncio.timeout(OPENROUTER_TOTAL_TIMEOUT_SECONDS):
            async with httpx.AsyncClient(
                base_url=OPENROUTER_BASE_URL,
                transport=transport,
                timeout=30.0,
            ) as client:
                try:
                    response = await client.post(
                        "/chat/completions",
                        headers={
                            "Authorization": f"Bearer {api_key}",
                        },
                        json={
                            "model": OPENROUTER_MODEL,
                            "messages": messages,
                            "response_format": response_format,
                        },
                    )
                except httpx.TimeoutException as error:
                    raise OpenRouterUpstreamError(
                        "OpenRouter request timed out."
                    ) from error
                except httpx.HTTPError as error:
                    raise OpenRouterUpstreamError(
                        "OpenRouter request failed."
                    ) from error
    except TimeoutError as error:
        raise OpenRouterUpstreamError(
            "OpenRouter request exceeded the "
            f"{OPENROUTER_TOTAL_TIMEOUT_SECONDS:g}-second time limit."
        ) from error

    if response.status_code >= 400:
        raise OpenRouterUpstreamError(
            f"OpenRouter returned status {response.status_code}."
        )

    try:
        content = response.json()["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError, ValueError) as error:
        raise OpenRouterUpstreamError(
            "OpenRouter returned an invalid response."
        ) from error

    if not isinstance(content, str) or not content.strip():
        raise OpenRouterUpstreamError(
            "OpenRouter returned an empty response."
        )
    try:
        return AIChatResponse.model_validate_json(content)
    except (ValidationError, json.JSONDecodeError) as error:
        raise OpenRouterUpstreamError(
            "OpenRouter returned an invalid structured response."
        ) from error
