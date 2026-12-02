"""Process-local service discovery primitives inspired by ANP."""

from __future__ import annotations

import json
import re
from copy import deepcopy
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

IDENTIFIER_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$")


def _validate_identifier(value: str, field_name: str) -> str:
    if not isinstance(value, str) or not IDENTIFIER_PATTERN.fullmatch(value):
        raise ValueError(
            f"{field_name} must be a 1-64 character identifier containing only "
            "letters, numbers, '_', '-', or '.'."
        )
    return value


def _validate_endpoint(endpoint: str) -> str:
    if not isinstance(endpoint, str):
        raise TypeError("endpoint must be a string.")
    parsed = urlparse(endpoint)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("endpoint must be an absolute HTTP(S) URL.")
    if parsed.username or parsed.password:
        raise ValueError("endpoint must not contain credentials.")
    return endpoint


def _normalize_metadata(metadata: dict[str, Any] | None) -> dict[str, Any]:
    value = {} if metadata is None else metadata
    if not isinstance(value, dict) or any(not isinstance(key, str) for key in value):
        raise TypeError("metadata must be a dictionary with string keys.")
    try:
        return json.loads(json.dumps(value, allow_nan=False))
    except (TypeError, ValueError) as error:
        raise ValueError("metadata must contain only JSON-compatible values.") from error


@dataclass(slots=True)
class ANPServiceInfo:
    """One process-local service description used for discovery."""

    service_id: str
    service_name: str
    service_type: str
    capabilities: list[str]
    endpoint: str
    metadata: dict[str, Any]

    def to_dict(self) -> dict[str, Any]:
        return {
            "service_id": self.service_id,
            "service_name": self.service_name,
            "service_type": self.service_type,
            "capabilities": list(self.capabilities),
            "endpoint": self.endpoint,
            "metadata": deepcopy(self.metadata),
        }


class ANPDiscovery:
    """Store and filter service descriptions inside one Python process."""

    def __init__(self) -> None:
        self._services: dict[str, ANPServiceInfo] = {}

    def register_service(
        self,
        *,
        service_id: str,
        service_name: str,
        service_type: str,
        capabilities: list[str],
        endpoint: str,
        metadata: dict[str, Any] | None = None,
    ) -> ANPServiceInfo:
        normalized_id = _validate_identifier(service_id, "service_id")
        if normalized_id in self._services:
            raise ValueError(f"service '{normalized_id}' is already registered.")
        if not isinstance(service_name, str) or not service_name.strip():
            raise ValueError("service_name must not be empty.")
        if len(service_name.strip()) > 128:
            raise ValueError("service_name must not exceed 128 characters.")
        normalized_type = _validate_identifier(service_type, "service_type")
        if not isinstance(capabilities, list) or not capabilities:
            raise ValueError("capabilities must be a non-empty list.")
        normalized_capabilities = [
            _validate_identifier(capability, "capability")
            for capability in capabilities
        ]
        if len(set(normalized_capabilities)) != len(normalized_capabilities):
            raise ValueError("capabilities must not contain duplicates.")

        service = ANPServiceInfo(
            service_id=normalized_id,
            service_name=service_name.strip(),
            service_type=normalized_type,
            capabilities=normalized_capabilities,
            endpoint=_validate_endpoint(endpoint),
            metadata=_normalize_metadata(metadata),
        )
        self._services[normalized_id] = service
        return service

    def discover_services(
        self,
        *,
        service_type: str | None = None,
        capability: str | None = None,
    ) -> list[ANPServiceInfo]:
        if service_type is not None:
            _validate_identifier(service_type, "service_type")
        if capability is not None:
            _validate_identifier(capability, "capability")
        return [
            service
            for service in self._services.values()
            if (service_type is None or service.service_type == service_type)
            and (capability is None or capability in service.capabilities)
        ]

    def get_service(self, service_id: str) -> ANPServiceInfo | None:
        return self._services.get(_validate_identifier(service_id, "service_id"))

    def list_all_services(self) -> list[ANPServiceInfo]:
        return list(self._services.values())


def register_service(
    *,
    discovery: ANPDiscovery,
    service_id: str,
    service_name: str,
    service_type: str,
    capabilities: list[str],
    endpoint: str,
    metadata: dict[str, Any] | None = None,
) -> ANPServiceInfo:
    """Register one description through the textbook-style helper API."""
    if not isinstance(discovery, ANPDiscovery):
        raise TypeError("discovery must be an ANPDiscovery instance.")
    return discovery.register_service(
        service_id=service_id,
        service_name=service_name,
        service_type=service_type,
        capabilities=capabilities,
        endpoint=endpoint,
        metadata=metadata,
    )


def discover_service(
    discovery: ANPDiscovery,
    *,
    service_type: str | None = None,
    capability: str | None = None,
) -> list[ANPServiceInfo]:
    """Discover descriptions through the textbook-style helper API."""
    if not isinstance(discovery, ANPDiscovery):
        raise TypeError("discovery must be an ANPDiscovery instance.")
    return discovery.discover_services(
        service_type=service_type,
        capability=capability,
    )


class ANPNetwork:
    """Represent a logical process-local graph; no network connection is opened."""

    def __init__(self, network_id: str) -> None:
        self.network_id = _validate_identifier(network_id, "network_id")
        self._nodes: dict[str, str] = {}
        self._connections: set[frozenset[str]] = set()

    def add_node(self, service_id: str, endpoint: str) -> None:
        normalized_id = _validate_identifier(service_id, "service_id")
        if normalized_id in self._nodes:
            raise ValueError(f"node '{normalized_id}' already exists.")
        self._nodes[normalized_id] = _validate_endpoint(endpoint)

    def connect_nodes(self, first_id: str, second_id: str) -> None:
        first = _validate_identifier(first_id, "first_id")
        second = _validate_identifier(second_id, "second_id")
        if first == second:
            raise ValueError("a node cannot connect to itself.")
        missing = [node_id for node_id in (first, second) if node_id not in self._nodes]
        if missing:
            raise KeyError("unknown node: " + ", ".join(missing))
        self._connections.add(frozenset((first, second)))

    def get_network_stats(self) -> dict[str, Any]:
        return {
            "network_id": self.network_id,
            "total_nodes": len(self._nodes),
            "total_connections": len(self._connections),
        }


__all__ = [
    "ANPDiscovery",
    "ANPNetwork",
    "ANPServiceInfo",
    "discover_service",
    "register_service",
]
