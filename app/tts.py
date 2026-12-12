from __future__ import annotations

import edge_tts


class EdgeTtsService:
    @property
    def available(self) -> bool:
        return True

    async def synthesize(self, text: str, voice: str) -> bytes:
        communicate = edge_tts.Communicate(text=text, voice=voice, rate="+0%")
        audio = bytearray()
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio.extend(chunk["data"])
        if not audio:
            raise RuntimeError("Edge TTS no generó audio")
        return bytes(audio)
