"""Provider registry. Each stage can have many interchangeable providers
(mock, a local model, a cloud API...). The config picks one by name."""

from __future__ import annotations

from typing import TYPE_CHECKING, Callable, TypeVar

if TYPE_CHECKING:
    from videogen.stages.base import Provider

P = TypeVar("P", bound="type[Provider]")

_REGISTRY: dict[str, dict[str, "type[Provider]"]] = {}


def register(stage: str, name: str) -> Callable[[P], P]:
    def decorator(cls: P) -> P:
        providers = _REGISTRY.setdefault(stage, {})
        if name in providers:
            raise ValueError(f"provider {stage}/{name} already registered")
        cls.stage, cls.name = stage, name
        providers[name] = cls
        return cls

    return decorator


def get_provider(stage: str, name: str) -> "type[Provider]":
    try:
        return _REGISTRY[stage][name]
    except KeyError:
        known = ", ".join(sorted(_REGISTRY.get(stage, {}))) or "none"
        raise KeyError(f"no provider {name!r} for stage {stage!r} (known: {known})") from None


def available() -> dict[str, list[str]]:
    return {stage: sorted(p) for stage, p in _REGISTRY.items()}
