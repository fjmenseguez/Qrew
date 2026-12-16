# ADR-005: Provider-Agnostic AI Gateway

**Status:** Accepted

Business modules call stable AI capabilities through a shared gateway. Provider SDKs live only in adapters. Support OpenAI, Anthropic and Gemini. Store prompt versions and execution metadata. Prefer validated structured outputs for machine-consumed results.
