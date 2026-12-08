"""AI provider abstraction. Default `none` = deterministic rules only (no LLM call, no cost).
Anthropic/OpenAI/Ollama clients are implemented over plain HTTP but UNTESTED against live services (no keys in the build environment).
Candidate data is only sent to a provider the user has set explicitly via AI_PROVIDER."""
from __future__ import annotations
import os, httpx

class Provider:
    name = "none"
    def complete(self, system: str, user: str, max_tokens: int = 600) -> str: raise NotImplementedError

class AnthropicProvider(Provider):
    name = "anthropic"
    def __init__(self, key, model=None): self.key, self.model = key, model or os.environ.get("ANTHROPIC_MODEL", "claude-haiku-5-5")
    def complete(self, system, user, max_tokens=600):
        r = httpx.post("https://api.anthropic.com/v1/messages", timeout=60, headers={"x-api-key": self.key, "anthropic-version": "2023-06-01"},
                       json={"model": self.model, "max_tokens": max_tokens, "system": system, "messages": [{"role": "user", "content": user}]})
        r.raise_for_status(); return r.json()["content"][0]["text"]

class OpenAIProvider(Provider):
    name = "openai"
    def __init__(self, key, model=None): self.key, self.model = key, model or os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
    def complete(self, system, user, max_tokens=600):
        r = httpx.post("https://api.openai.com/v1/chat/completions", timeout=60, headers={"Authorization": f"Bearer {self.key}"},
                       json={"model": self.model, "max_tokens": max_tokens, "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]})
        r.raise_for_status(); return r.json()["choices"][0]["message"]["content"]

class OllamaProvider(Provider):
    name = "ollama"
    def __init__(self, url=None, model=None): self.url, self.model = url or os.environ.get("OLLAMA_URL", "http://localhost:11434"), model or os.environ.get("OLLAMA_MODEL", "llama3.1")
    def complete(self, system, user, max_tokens=600):
        r = httpx.post(f"{self.url}/api/chat", timeout=120, json={"model": self.model, "stream": False, "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]})
        r.raise_for_status(); return r.json()["message"]["content"]

def get_provider() -> Provider | None:
    n = os.environ.get("AI_PROVIDER", "none").lower()
    if n == "anthropic" and os.environ.get("ANTHROPIC_API_KEY"): return AnthropicProvider(os.environ["ANTHROPIC_API_KEY"])
    if n == "openai" and os.environ.get("OPENAI_API_KEY"): return OpenAIProvider(os.environ["OPENAI_API_KEY"])
    if n == "ollama": return OllamaProvider()
    return None
