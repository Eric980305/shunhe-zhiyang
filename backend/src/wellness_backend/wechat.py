"""Server-only Mini Program identity exchange; profile data is never identity proof."""

from __future__ import annotations

import json
import re
import time
from http.client import HTTPException, HTTPSConnection
from threading import Lock
from urllib.parse import urlencode

from .config import Settings


class WeChatLoginError(RuntimeError):
    """Safe public failure, excluding upstream URLs, messages and credentials."""

    def __init__(self, message: str, status_code: int = 503) -> None:
        super().__init__(message)
        self.status_code = status_code


class WeChatMiniLogin:
    def __init__(self, settings: Settings) -> None:
        self.app_id = settings.wechat_mini_app_id
        self._secret = settings.wechat_mini_app_secret
        self._access_token = ""
        self._token_expiry = 0.0
        self._token_lock = Lock()

    def _post(self, path: str, payload: dict[str, str | bool]) -> dict:
        """Keep provider credentials and response details out of public failures."""
        connection = HTTPSConnection("api.weixin.qq.com", timeout=8)
        try:
            connection.request(
                "POST",
                path,
                body=json.dumps(payload).encode(),
                headers={"Content-Type": "application/json"},
            )
            response = connection.getresponse()
            body = response.read(16385)
            if response.status != 200 or len(body) > 16384:
                raise ValueError("Invalid phone response.")
            result = json.loads(body)
            if (
                not isinstance(result, dict)
                or type(result.get("errcode", 0)) is not int
            ):
                raise ValueError("Invalid phone response.")
        except (OSError, HTTPException, ValueError):
            raise WeChatLoginError(
                "Phone authorization is temporarily unavailable."
            ) from None
        finally:
            connection.close()
        error_code = result.get("errcode", 0)
        if error_code:
            if error_code in {40001, 42001}:
                self._access_token = ""
                self._token_expiry = 0.0
            if error_code == 48001:
                raise WeChatLoginError(
                    "Phone authorization is not enabled for this Mini Program.", 403
                )
            if error_code in {40029, 40163}:
                raise WeChatLoginError(
                    "Phone authorization expired; please try again.", 400
                )
            if error_code == 45011:
                raise WeChatLoginError("Too many phone authorization attempts.", 429)
            raise WeChatLoginError("Phone authorization is temporarily unavailable.")
        return result

    def phone(self, code: str) -> str:
        """Exchange a native getPhoneNumber code once; never retry a paid request."""
        if not re.fullmatch(r"wx[0-9a-f]{16}", self.app_id) or not self._secret:
            raise WeChatLoginError("Phone authorization is not configured yet.")
        with self._token_lock:
            if not self._access_token or time.monotonic() >= self._token_expiry:
                result = self._post(
                    "/cgi-bin/stable_token",
                    {
                        "grant_type": "client_credential",
                        "appid": self.app_id,
                        "secret": self._secret,
                        "force_refresh": False,
                    },
                )
                token, lifetime = result.get("access_token"), result.get("expires_in")
                if (
                    not isinstance(token, str)
                    or not re.fullmatch(r"[A-Za-z0-9_.-]{1,2048}", token)
                    or type(lifetime) is not int
                    or not 1 <= lifetime <= 86400
                ):
                    raise WeChatLoginError(
                        "Phone authorization is temporarily unavailable."
                    )
                self._access_token = token
                self._token_expiry = time.monotonic() + max(1, lifetime - 60)
            token = self._access_token
        result = self._post(
            "/wxa/business/getuserphonenumber?" + urlencode({"access_token": token}),
            {"code": code},
        )
        info = result.get("phone_info")
        if not isinstance(info, dict):
            raise WeChatLoginError("Phone authorization is temporarily unavailable.")
        watermark = info.get("watermark")
        number, country = info.get("purePhoneNumber"), info.get("countryCode")
        if type(country) is int:
            country = str(country)
        if (
            not isinstance(watermark, dict)
            or watermark.get("appid") != self.app_id
            or type(watermark.get("timestamp")) is not int
            or watermark["timestamp"] <= 0
            or not isinstance(number, str)
            or not re.fullmatch(r"[0-9]+", number)
            or not isinstance(country, str)
            or not re.fullmatch(r"[1-9][0-9]{0,2}", country)
            or not re.fullmatch(r"\+[1-9][0-9]{5,14}", f"+{country}{number}")
        ):
            raise WeChatLoginError("Phone authorization is temporarily unavailable.")
        return f"+{country}{number}"

    def exchange(self, code: str) -> str:
        """Return a verified OpenID only; discard session_key and raw code."""
        if not re.fullmatch(r"wx[0-9a-f]{16}", self.app_id) or not self._secret:
            raise WeChatLoginError("WeChat sign-in is not configured yet.")
        query = urlencode(
            {
                "appid": self.app_id,
                "secret": self._secret,
                "js_code": code,
                "grant_type": "authorization_code",
            }
        )
        # http.client avoids HTTP-client INFO logs containing credential query strings.
        # Fixed TLS host, bounded response, no proxies, redirects or automatic retries.
        connection = HTTPSConnection("api.weixin.qq.com", timeout=8)
        try:
            connection.request("GET", f"/sns/jscode2session?{query}")
            response = connection.getresponse()
            body = response.read(16385)
            if response.status != 200 or len(body) > 16384:
                raise ValueError("Invalid exchange response.")
            result = json.loads(body)
        except (OSError, HTTPException, ValueError):
            raise WeChatLoginError(
                "WeChat sign-in is temporarily unavailable."
            ) from None
        finally:
            connection.close()
        if not isinstance(result, dict):
            raise WeChatLoginError("WeChat sign-in is temporarily unavailable.")
        error_code = result.get("errcode", 0)
        if type(error_code) is not int:
            raise WeChatLoginError("WeChat sign-in is temporarily unavailable.")
        if error_code in {40029, 40163}:
            raise WeChatLoginError("WeChat login code expired; please try again.", 400)
        open_id = result.get("openid")
        if (
            error_code != 0
            or not isinstance(open_id, str)
            or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", open_id)
            or not isinstance(result.get("session_key"), str)
            or not result["session_key"]
        ):
            raise WeChatLoginError("WeChat sign-in is temporarily unavailable.")
        return open_id
