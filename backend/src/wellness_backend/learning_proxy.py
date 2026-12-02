"""Read-only video routing behind the existing Wellness HTTP entry point."""

from __future__ import annotations

import re
from contextlib import asynccontextmanager

import anyio
import httpx
from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import Response, StreamingResponse

VIDEO_ORIGIN = "http://127.0.0.1:18086"
READ_METHODS = ["GET", "HEAD", "OPTIONS"]
REQUEST_HEADERS = ("range", "if-range", "if-none-match", "if-modified-since")
RESPONSE_HEADERS = (
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "cache-control",
    "etag",
    "last-modified",
    "content-encoding",
    "vary",
    "x-content-type-options",
    "retry-after",
)


@asynccontextmanager
async def video_lifespan(app: FastAPI):
    # This pool is independent of account/model/provider transports. Never use
    # environment proxies for traffic to the fixed loopback video process.
    async with httpx.AsyncClient(
        timeout=httpx.Timeout(30, connect=5, pool=3),
        limits=httpx.Limits(max_connections=16, max_keepalive_connections=4),
        follow_redirects=False,
        trust_env=False,
    ) as client:
        app.state.learning_video_client = client
        yield


learning_router = APIRouter(lifespan=video_lifespan, include_in_schema=False)


class VideoStreamResponse(StreamingResponse):
    """Close upstream sockets even when the downstream disconnects mid-stream."""

    def __init__(self, upstream: httpx.Response, headers: dict[str, str]):
        self.upstream = upstream
        super().__init__(
            upstream.aiter_raw(chunk_size=256 * 1024),
            status_code=upstream.status_code,
            headers=headers,
        )

    async def __call__(self, scope, receive, send):
        try:
            await super().__call__(scope, receive, send)
        finally:
            with anyio.CancelScope(shield=True):
                await self.upstream.aclose()


async def forward_video(request: Request) -> Response:
    if request.method == "OPTIONS":
        return Response(
            status_code=204,
            headers={
                "Allow": ", ".join(READ_METHODS),
                "Access-Control-Allow-Methods": ", ".join(READ_METHODS),
                "Access-Control-Allow-Headers": ", ".join(REQUEST_HEADERS),
            },
        )
    client = getattr(request.app.state, "learning_video_client", None)
    if client is None or client.is_closed:
        raise HTTPException(
            503, "Video library unavailable.", headers={"Retry-After": "5"}
        )
    headers = {
        name: request.headers[name]
        for name in REQUEST_HEADERS
        if name in request.headers
    }
    headers["accept-encoding"] = "identity"
    # The endpoint has already validated its exact route. Query strings,
    # authentication, cookies and caller-provided hosts never reach the media
    # process; it receives only a fixed local URL and range/cache conditions.
    outgoing = httpx.Request(
        request.method, VIDEO_ORIGIN + request.url.path, headers=headers
    )
    try:
        upstream = await client.send(
            outgoing, stream=True, auth=None, follow_redirects=False
        )
    except httpx.TimeoutException:
        raise HTTPException(
            504, "Video library timed out.", headers={"Retry-After": "5"}
        ) from None
    except httpx.RequestError:
        raise HTTPException(
            503, "Video library unavailable.", headers={"Retry-After": "5"}
        ) from None
    if 300 <= upstream.status_code < 400 and upstream.status_code != 304:
        await upstream.aclose()
        raise HTTPException(502, "Unexpected video library response.")
    response_headers = {
        name: upstream.headers[name]
        for name in RESPONSE_HEADERS
        if name in upstream.headers
    }
    if request.method == "HEAD" or upstream.status_code in {204, 304}:
        await upstream.aclose()
        return Response(status_code=upstream.status_code, headers=response_headers)
    return VideoStreamResponse(upstream, response_headers)


@learning_router.api_route("/learning-api/catalog", methods=READ_METHODS)
async def video_catalog(request: Request) -> Response:
    return await forward_video(request)


@learning_router.api_route("/learning-media/{asset}", methods=READ_METHODS)
async def video_media(asset: str, request: Request) -> Response:
    if not re.fullmatch(r"v-[0-9a-f]{20}[.]mp4", asset):
        raise HTTPException(404, "Video not found.")
    return await forward_video(request)


@learning_router.api_route("/learning-posters/{asset}", methods=READ_METHODS)
async def video_poster(asset: str, request: Request) -> Response:
    if not re.fullmatch(r"v-[0-9a-f]{20}[.]jpg", asset):
        raise HTTPException(404, "Poster not found.")
    return await forward_video(request)
