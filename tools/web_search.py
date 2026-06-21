"""Web search tool with DuckDuckGo and optional SearXNG support."""

from __future__ import annotations

import html
import json
import re
import urllib.parse
from typing import Any

from .base import BaseTool, ToolMetadata, ToolParameter
from .http import request_text

MAX_RESULTS = 8


def _clean_text(value: str) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", value))
    return re.sub(r"\s+", " ", text).strip()


def _request(
    url: str,
    *,
    method: str = "GET",
    data: bytes | None = None,
    headers: dict[str, str] | None = None,
    timeout: int = 10,
    verify_ssl: bool = True,
) -> str:
    return request_text(
        url,
        method=method,
        data=data,
        headers=headers,
        timeout=timeout,
        verify_ssl=verify_ssl,
    )


def _format_results(results: list[dict[str, str]], source: str) -> str:
    if not results:
        return f"No web results found from {source}."

    lines = [f"Search results from {source}:"]
    for index, result in enumerate(results, 1):
        title = result.get("title") or "Untitled"
        url = result.get("url") or ""
        snippet = result.get("snippet") or ""
        lines.append(f"\n{index}. {title}")
        if snippet:
            lines.append(f"   {snippet[:500]}")
        if url:
            lines.append(f"   URL: {url}")
    return "\n".join(lines)


def _parse_searxng(payload: dict[str, Any], limit: int) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    for item in payload.get("results", []):
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        url = str(item.get("url") or "").strip()
        snippet = str(item.get("content") or item.get("snippet") or "").strip()
        if title and url:
            results.append({"title": title, "url": url, "snippet": snippet})
        if len(results) >= limit:
            break
    return results


def _duckduckgo_related_topics(topics: list[Any], limit: int) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    for item in topics:
        if len(results) >= limit:
            break
        if not isinstance(item, dict):
            continue
        if isinstance(item.get("Topics"), list):
            results.extend(_duckduckgo_related_topics(item["Topics"], limit - len(results)))
            continue
        title = str(item.get("Text") or "").strip()
        url = str(item.get("FirstURL") or "").strip()
        if title and url:
            results.append({"title": title, "url": url, "snippet": title})
    return results[:limit]


def _parse_duckduckgo_instant(payload: dict[str, Any], limit: int) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    abstract = str(payload.get("AbstractText") or "").strip()
    abstract_url = str(payload.get("AbstractURL") or "").strip()
    heading = str(payload.get("Heading") or "").strip()
    if abstract and abstract_url:
        results.append({"title": heading or "DuckDuckGo result", "url": abstract_url, "snippet": abstract})

    topics = payload.get("RelatedTopics")
    if isinstance(topics, list) and len(results) < limit:
        results.extend(_duckduckgo_related_topics(topics, limit - len(results)))
    return results[:limit]


def _parse_duckduckgo_lite(body: str, limit: int) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    row_pattern = re.compile(
        r'<tr[^>]*>\s*<td[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>.*?</tr>',
        re.S | re.IGNORECASE,
    )
    for match in row_pattern.finditer(body):
        if len(results) >= limit:
            break
        raw_url = html.unescape(match.group(1))
        title = _clean_text(match.group(2))
        if title and raw_url.startswith("http"):
            results.append({"title": title, "url": raw_url, "snippet": title})
    return results


def _parse_duckduckgo_html(body: str, limit: int) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    blocks = re.split(r'<div[^>]+class="[^"]*result[^"]*"[^>]*>', body)
    for block in blocks:
        if len(results) >= limit:
            break
        link_match = re.search(
            r'<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>(.*?)</a>',
            block,
            re.S,
        )
        if not link_match:
            continue
        raw_url = html.unescape(link_match.group(1))
        parsed_url = urllib.parse.urlparse(raw_url)
        query = urllib.parse.parse_qs(parsed_url.query)
        url = query.get("uddg", [raw_url])[0]
        snippet_match = re.search(
            r'<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</a>|'
            r'<div[^>]+class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</div>',
            block,
            re.S,
        )
        snippet = _clean_text("".join(part or "" for part in (snippet_match.groups() if snippet_match else [])))
        title = _clean_text(link_match.group(2))
        if title and url:
            results.append({"title": title, "url": url, "snippet": snippet})
    return results


class WebSearchTool(BaseTool):
    metadata = ToolMetadata(
        name="web_search",
        description="Search the web for current information, guides, and references.",
        category="web",
        icon="search",
    )
    parameters = [
        ToolParameter("query", "string", "The search query.", required=True),
        ToolParameter("num_results", "integer", "Maximum number of search results.", default=5),
        ToolParameter("gaming_focus", "boolean", "Append gaming context to the query.", default=False),
    ]

    def __init__(
        self,
        searxng_base_url: str | None = None,
        *,
        verify_ssl: bool = True,
    ):
        self.searxng_base_url = (searxng_base_url or "").strip().rstrip("/")
        self.verify_ssl = verify_ssl

    def status_label(self, arguments: dict[str, Any]) -> str:
        query = str(arguments.get("query") or "").strip()
        if query:
            return f'Searching for "{query}"'
        return "Searching web"

    def execute(self, arguments: dict[str, Any]) -> str:
        query = str(arguments.get("query") or "").strip()
        if not query:
            return "Search query is required."

        try:
            limit = int(arguments.get("num_results") or 5)
        except (TypeError, ValueError):
            limit = 5
        limit = max(1, min(limit, MAX_RESULTS))

        if bool(arguments.get("gaming_focus")):
            query = f"{query} game gaming"

        if self.searxng_base_url:
            try:
                return self._search_searxng(query, limit)
            except Exception as exc:
                # Fall back to DuckDuckGo so an unavailable self-hosted engine does not break the turn.
                fallback = self._search_duckduckgo(query, limit)
                return f"SearXNG search failed: {exc}\n\n{fallback}"

        return self._search_duckduckgo(query, limit)

    def _search_searxng(self, query: str, limit: int) -> str:
        params = urllib.parse.urlencode(
            {
                "q": query,
                "format": "json",
                "language": "en",
                "safesearch": 1,
            }
        )
        body = _request(
            f"{self.searxng_base_url}/search?{params}",
            verify_ssl=self.verify_ssl,
        )
        payload = json.loads(body)
        if not isinstance(payload, dict):
            return "No web results found from SearXNG."
        return _format_results(_parse_searxng(payload, limit), "SearXNG")

    def _search_duckduckgo(self, query: str, limit: int) -> str:
        params = urllib.parse.urlencode(
            {
                "q": query,
                "format": "json",
                "no_html": 1,
                "skip_disambig": 1,
            }
        )
        try:
            body = _request(
                f"https://api.duckduckgo.com/?{params}",
                verify_ssl=self.verify_ssl,
            )
            payload = json.loads(body)
            if isinstance(payload, dict):
                results = _parse_duckduckgo_instant(payload, limit)
                if results:
                    return _format_results(results, "DuckDuckGo")
        except Exception:
            pass

        form_data = urllib.parse.urlencode({"q": query}).encode("utf-8")
        try:
            body = _request(
                "https://html.duckduckgo.com/html/",
                method="POST",
                data=form_data,
                headers={"Content-Type": "application/x-www-form-urlencoded"},
                verify_ssl=self.verify_ssl,
            )
            results = _parse_duckduckgo_html(body, limit)
            if results:
                return _format_results(results, "DuckDuckGo")
        except Exception:
            pass

        lite_params = urllib.parse.urlencode({"q": query})
        body = _request(
            f"https://lite.duckduckgo.com/lite/?{lite_params}",
            verify_ssl=self.verify_ssl,
        )
        return _format_results(_parse_duckduckgo_lite(body, limit), "DuckDuckGo Lite")
