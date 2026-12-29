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

class BudgetExceeded(RuntimeError): pass

def _prices():
    """USD per million tokens, supplied by the user (AI_PRICE_IN_PER_M / AI_PRICE_OUT_PER_M). Unset = cost unknown, never guessed. Local models are free."""
    try: return float(os.environ["AI_PRICE_IN_PER_M"]), float(os.environ["AI_PRICE_OUT_PER_M"])
    except (KeyError, ValueError): return None

def spent_today(s, now=None) -> tuple[int, float]:
    import datetime as dt
    from sqlalchemy import select, func
    from . import models as M
    start = (now or M.now()).replace(hour=0, minute=0, second=0, microsecond=0)
    toks = s.scalar(select(func.coalesce(func.sum(M.AiUsage.tokens_in + M.AiUsage.tokens_out), 0)).where(M.AiUsage.at >= start))
    usd = s.scalar(select(func.coalesce(func.sum(M.AiUsage.cost_usd), 0.0)).where(M.AiUsage.at >= start))
    return int(toks), float(usd)

class Metered(Provider):
    """Wraps any provider: records usage, enforces daily USD / token budgets BEFORE calling out."""
    def __init__(self, inner: Provider, purpose=""): self.inner, self.purpose, self.name = inner, purpose, inner.name
    def complete(self, system, user, max_tokens=600):
        from .db import session
        from . import models as M
        with session() as s:
            toks, usd = spent_today(s)
            lim_usd = os.environ.get("AI_DAILY_BUDGET_USD"); lim_tok = os.environ.get("AI_DAILY_TOKEN_LIMIT")
            local = self.inner.name == "ollama"
            if lim_usd and not local and usd >= float(lim_usd): raise BudgetExceeded(f"daily AI budget ${lim_usd} reached (${usd:.4f} spent)")
            if lim_usd and not local and _prices() is None: raise BudgetExceeded("a daily USD budget is set but AI_PRICE_IN_PER_M/AI_PRICE_OUT_PER_M are not; refusing paid calls with unknown cost")
            if lim_tok and toks >= int(lim_tok): raise BudgetExceeded(f"daily token limit {lim_tok} reached")
        out = self.inner.complete(system, user, max_tokens)
        ti, to = max(1, len(system + user) // 4), max(1, len(out) // 4); pr = _prices()
        cost = 0.0 if local else ((ti * pr[0] + to * pr[1]) / 1e6 if pr else None)
        with session() as s: s.add(M.AiUsage(provider=self.inner.name, purpose=self.purpose, tokens_in=ti, tokens_out=to, estimated=True, cost_usd=cost)); s.commit()
        return out

def get_provider() -> Provider | None:
    n = os.environ.get("AI_PROVIDER", "none").lower(); p = None
    if n == "anthropic" and os.environ.get("ANTHROPIC_API_KEY"): p = AnthropicProvider(os.environ["ANTHROPIC_API_KEY"])
    if n == "openai" and os.environ.get("OPENAI_API_KEY"): p = OpenAIProvider(os.environ["OPENAI_API_KEY"])
    if n == "ollama": p = OllamaProvider()
    return Metered(p) if p else None
