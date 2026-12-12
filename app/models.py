from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, HttpUrl


class ApiConfigRequest(BaseModel):
    api_key: str = Field(default="", max_length=500)
    base_url: HttpUrl
    model: str = Field(min_length=1, max_length=200)


class ApiModelsRequest(BaseModel):
    api_key: str = Field(default="", max_length=500)
    base_url: HttpUrl
    model: str = Field(default="", max_length=200)


class StartSessionRequest(BaseModel):
    case_id: str = Field(min_length=1, max_length=100)
    variant_id: str | None = Field(default=None, max_length=100)
    mode: Literal["practice", "exam"] = "practice"


class MessageRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


class FinishSessionRequest(BaseModel):
    diagnosis: str = Field(default="", max_length=8000)
    management: str = Field(default="", max_length=12000)


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    voice: Literal["es-CL-CatalinaNeural", "es-CL-LorenzoNeural"] = "es-CL-CatalinaNeural"
