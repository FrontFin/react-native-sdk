# Security Policy

## Reporting a vulnerability

Please report security vulnerabilities to **security@meshpay.com**. Do not open a
public GitHub issue for a security report.

We will acknowledge your report, keep you updated on our progress, and credit you
once a fix ships (unless you prefer to remain anonymous).

## Scope and handling in this SDK

- The SDK never logs the Link URL, the session token, bridge payloads, or caught
  error details.
- The session token and bridge payloads are never persisted.
- Bridge messages are accepted only from the session's Link origin; injected
  scripts are always JSON-encoded.
- The SDK adds no native code or permissions and ships no analytics, crash
  reporting or telemetry.
