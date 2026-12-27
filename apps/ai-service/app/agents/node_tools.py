"""Delegated, bounded calls to the authoritative Node tool registry."""

import json
from typing import Any

import httpx

from app.config import settings
from app.providers.factory import get_http_client

MAX_TOOL_RESULT_CHARS = 12_000


def _endpoint(path: str) -> str:
    return f"{settings.opspilot_api_url.rstrip('/')}/api/v1/internal/agent/{path}"


def _error_message(response: httpx.Response) -> str:
    try:
        payload = response.json()
        message = payload.get("error", {}).get("message") or payload.get("message")
        if message:
            return str(message)[:240]
    except Exception:
        pass
    return f"Node tool service returned HTTP {response.status_code}"


async def discover_authorized_tools(delegation_token: str) -> list[dict[str, Any]]:
    if not delegation_token:
        return []
    client = get_http_client()
    response = await client.post(
        _endpoint("tools"),
        headers={"Authorization": f"Bearer {delegation_token}"},
        json={},
        timeout=httpx.Timeout(20.0, connect=5.0),
    )
    response.raise_for_status()
    payload = response.json()
    tools = payload.get("data", {}).get("tools", [])
    return [tool for tool in tools if isinstance(tool, dict) and isinstance(tool.get("name"), str)]


async def execute_authorized_tool(
    *,
    delegation_token: str,
    tool_name: str,
    args: dict[str, Any],
    idempotency_key: str,
    workspace_id: str | None,
    thread_id: str | None,
    request_id: str | None,
) -> dict[str, Any]:
    client = get_http_client()
    response = await client.post(
        _endpoint("tools/execute"),
        headers={
            "Authorization": f"Bearer {delegation_token}",
            **({"x-request-id": request_id} if request_id else {}),
        },
        json={
            "toolName": tool_name,
            "args": args,
            "idempotencyKey": idempotency_key,
            "workspaceId": workspace_id,
            "threadId": thread_id,
        },
        timeout=httpx.Timeout(52.0, connect=5.0),
    )
    if response.status_code >= 400:
        return {"status": "failed", "error": _error_message(response), "httpStatus": response.status_code}
    payload = response.json().get("data", {})
    serialized = json.dumps(payload, ensure_ascii=False, default=str)
    if len(serialized) > MAX_TOOL_RESULT_CHARS:
        return {
            "status": payload.get("status", "succeeded"),
            "executionId": payload.get("executionId"),
            "risk": payload.get("risk"),
            "approvalRequestId": payload.get("approvalRequestId"),
            "action": payload.get("action"),
            "evidence": payload.get("evidence"),
            "data": serialized[:MAX_TOOL_RESULT_CHARS] + "… [tool result truncated]",
            "truncated": True,
        }
    return payload
