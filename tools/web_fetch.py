"""Fetch and extract readable web page text for the assistant."""

from __future__ import annotations

import html
import ipaddress
import re
import socket
import urllib.parse
import urllib.request
from typing import Any

from .base import BaseTool, ToolMetadata, ToolParameter

from .http import USER_AGENT, build_url_opener

MAX_FETCH_BYTES = 600_000
MAX_OUTPUT_CHARS = 4_000


class FetchSafetyError(ValueError):
    pass


def _validate_public_url(url: str) -> urllib.parse.ParseResult:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise FetchSafetyError("Only http and https URLs can be fetched.")
    if not parsed.hostname:
        raise FetchSafetyError("URL must include a hostname.")

    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
    except ValueError as exc:
        raise FetchSafetyError("URL includes an invalid port.") from exc

    try:
        addresses = socket.getaddrinfo(parsed.hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise FetchSafetyError(f"Could not resolve host: {parsed.hostname}") from exc

    if not addresses:
        raise FetchSafetyError(f"Could not resolve host: {parsed.hostname}")

    for address in addresses:
        ip = ipaddress.ip_address(address[4][0])
        if (
            ip.is_loopback
            or ip.is_private
            or ip.is_link_local
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        ):
            raise FetchSafetyError("Refusing to fetch private or local network addresses.")

    return parsed


class SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _validate_public_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


SKIP_TAG_PATTERN = re.compile(
    r"<(script|style|noscript|svg|nav|footer|header|aside)\b[^>]*>.*?</\1>",
    re.IGNORECASE | re.DOTALL,
)
BLOCK_TAG_PATTERN = re.compile(
    r"</?(article|br|div|h[1-6]|li|main|p|section|td|th|tr)\b[^>]*>",
    re.IGNORECASE,
)
TAG_PATTERN = re.compile(r"<[^>]+>")
TITLE_PATTERN = re.compile(r"<title\b[^>]*>(.*?)</title>", re.IGNORECASE | re.DOTALL)


def _html_to_readable_text(body: str) -> tuple[str, str]:
    title_match = TITLE_PATTERN.search(body)
    title = ""
    if title_match:
        title = re.sub(r"\s+", " ", html.unescape(title_match.group(1))).strip()

    cleaned = SKIP_TAG_PATTERN.sub(" ", body)
    cleaned = BLOCK_TAG_PATTERN.sub("\n", cleaned)
    cleaned = TAG_PATTERN.sub(" ", cleaned)
    cleaned = html.unescape(cleaned)
    lines = [re.sub(r"\s+", " ", line).strip() for line in cleaned.splitlines()]
    return title, "\n".join(line for line in lines if line)


def _fetch_url(url: str, *, verify_ssl: bool = True, timeout: int = 15) -> tuple[str, str]:
    request = urllib.request.Request(
        url,
        headers={
            "Accept": "text/html,text/plain;q=0.9,*/*;q=0.8",
            "User-Agent": USER_AGENT,
        },
    )
    opener = build_url_opener(SafeRedirectHandler(), verify_ssl=verify_ssl)
    with opener.open(request, timeout=timeout) as response:
        content_type = response.headers.get("Content-Type", "")
        body = response.read(MAX_FETCH_BYTES + 1)
    if len(body) > MAX_FETCH_BYTES:
        body = body[:MAX_FETCH_BYTES]
    return content_type, body.decode("utf-8", errors="replace")


def _extract_relevant(text: str, keyword: str) -> str:
    needle = keyword.strip().lower()
    if not needle:
        return text

    lines = [line for line in text.splitlines() if line.strip()]
    matches: list[str] = []
    for index, line in enumerate(lines):
        if needle in line.lower():
            start = max(0, index - 2)
            end = min(len(lines), index + 3)
            matches.extend(lines[start:end])
            matches.append("")
    return "\n".join(matches).strip() or text


class WebFetchTool(BaseTool):
    metadata = ToolMetadata(
        name="web_fetch",
        description="Fetch and summarize readable text from a public web page.",
        category="web",
        icon="file-text",
    )
    parameters = [
        ToolParameter("url", "string", "The public http or https URL to fetch.", required=True),
        ToolParameter("extract", "string", "Optional keyword to focus the extracted page text."),
    ]

    def __init__(self, *, verify_ssl: bool = True):
        self.verify_ssl = verify_ssl

    def status_label(self, arguments: dict[str, Any]) -> str:
        url = str(arguments.get("url") or "").strip()
        parsed = urllib.parse.urlparse(url)
        host = parsed.hostname or parsed.netloc if url else ""
        if host:
            return f'Reading "{host}"'
        return "Reading page"

    def execute(self, arguments: dict[str, Any]) -> str:
        url = str(arguments.get("url") or "").strip()
        if not url:
            return "URL is required."

        _validate_public_url(url)
        content_type, body = _fetch_url(url, verify_ssl=self.verify_ssl)
        if "html" in content_type.lower() or "<html" in body[:500].lower():
            title, text = _html_to_readable_text(body)
        else:
            title = ""
            text = re.sub(r"\s+", " ", body).strip()

        extract = str(arguments.get("extract") or "").strip()
        text = _extract_relevant(text, extract)
        text = text[:MAX_OUTPUT_CHARS].strip()
        if not text:
            return f"No readable content found at {url}."

        heading = f"Fetched content from {url}"
        if title:
            heading = f"{heading}\nTitle: {title}"
        return f"{heading}\n\n{text}"
