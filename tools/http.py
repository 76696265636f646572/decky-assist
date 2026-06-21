"""Shared HTTP helpers for web tools."""

from __future__ import annotations

import ssl
import urllib.error
import urllib.request

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)


def ssl_context(verify_ssl: bool) -> ssl.SSLContext | None:
    if verify_ssl:
        return None
    context = ssl.create_default_context()
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    return context


def build_url_opener(
    *handlers: urllib.request.BaseHandler,
    verify_ssl: bool = True,
) -> urllib.request.OpenerDirector:
    opener_handlers: list[urllib.request.BaseHandler] = list(handlers)
    context = ssl_context(verify_ssl)
    if context is not None:
        opener_handlers.append(urllib.request.HTTPSHandler(context=context))
    return urllib.request.build_opener(*opener_handlers)


def request_text(
    url: str,
    *,
    method: str = "GET",
    data: bytes | None = None,
    headers: dict[str, str] | None = None,
    timeout: int = 10,
    verify_ssl: bool = True,
) -> str:
    request_headers = {
        "Accept": "application/json,text/html;q=0.9,*/*;q=0.8",
        "User-Agent": USER_AGENT,
    }
    if headers:
        request_headers.update(headers)

    request = urllib.request.Request(url, data=data, headers=request_headers, method=method)
    try:
        with urllib.request.urlopen(
            request,
            timeout=timeout,
            context=ssl_context(verify_ssl),
        ) as response:
            return response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise urllib.error.URLError(
            f"HTTP {exc.code}: {detail or exc.reason}",
        ) from exc
