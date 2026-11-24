import os

import httpx


OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
OPENROUTER_MODEL = "openai/gpt-oss-120b"


class OpenRouterConfigurationError(RuntimeError):
    pass


class OpenRouterUpstreamError(RuntimeError):
    pass


async def chat_completion(
    prompt: str,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> str:
    api_key = os.environ.get("OPENROUTER_API_KEY")
    if not api_key:
        raise OpenRouterConfigurationError(
            "OPENROUTER_API_KEY is not configured."
        )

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
                    "messages": [{"role": "user", "content": prompt}],
                },
            )
        except httpx.HTTPError as error:
            raise OpenRouterUpstreamError(
                "OpenRouter request failed."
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
    return content
