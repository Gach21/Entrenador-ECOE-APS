from __future__ import annotations

import os
from dataclasses import dataclass


def clean_base_url(value: str) -> str:
    """Deja la URL raíz del proveedor; la app agrega /chat/completions."""
    cleaned = value.strip().rstrip("/")
    suffix = "/chat/completions"
    if cleaned.endswith(suffix):
        cleaned = cleaned[: -len(suffix)].rstrip("/")
    return cleaned


@dataclass
class RuntimeConfig:
    api_key: str
    base_url: str
    model: str
    daily_shared_limit: int = 5

    @classmethod
    def from_env(cls) -> "RuntimeConfig":
        raw_limit = os.getenv("ECOE_DAILY_SHARED_LIMIT", "5").strip()
        try:
            limit = max(1, int(raw_limit))
        except ValueError:
            limit = 5
        return cls(
            api_key=os.getenv("OPENAI_API_KEY", "").strip(),
            base_url=clean_base_url(
                os.getenv("OPENAI_BASE_URL", "https://integrate.api.nvidia.com/v1")
            ),
            model=os.getenv("OPENAI_MODEL", "mistralai/mistral-large-4-1t-a52b").strip(),
            daily_shared_limit=limit,
        )

    @property
    def api_configured(self) -> bool:
        return bool(self.api_key and self.base_url and self.model)

    def update(self, api_key: str, base_url: str, model: str) -> None:
        self.api_key = api_key.strip()
        self.base_url = clean_base_url(base_url)
        self.model = model.strip()

    def public(self) -> dict[str, str | bool | int]:
        return {
            "api_configured": self.api_configured,
            "shared_api_configured": self.api_configured,
            "base_url": self.base_url,
            "model": self.model,
            "daily_shared_limit": self.daily_shared_limit,
        }
