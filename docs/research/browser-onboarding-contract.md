# Browser onboarding contract evidence

Research date: 2026-09-22. Planning evidence for [Define browser onboarding and unattended connection provisioning](https://github.com/dearlordylord/huly-mcp/issues/290). No tenant was provisioned and no live interoperability or security validation was performed.

## Existing decisions

The accepted [provider contract](https://github.com/dearlordylord/huly-mcp/issues/287#issuecomment-5780578666) selects Logto Cloud, a Native public client for Claude Code, JWT resource tokens, and a separate M2M application. The accepted [ownership contract](https://github.com/dearlordylord/huly-mcp/issues/288#issuecomment-5780886655) selects one connection per verified issuer/subject, human self-management, operator machine provisioning, atomic replacement, and generation-aware disconnect. The accepted [permission contract](https://github.com/dearlordylord/huly-mcp/issues/289#issuecomment-5781007576) requires the single `huly:access` admission scope, preserves Huly authority, and does not create remote administrative scopes.

## Browser identity and provider setup

OIDC defines public subjects shared across clients and pairwise subjects that vary by sector. Matching issuer alone, email, or a shared browser login is therefore insufficient to establish the existing MCP principal. Validate the browser ID token for its own registered client and issuer; validate API access tokens for the MCP resource separately. A generic deployment must explicitly support a stable common subject across these clients; do not infer cross-client equivalence for arbitrary providers. [OIDC Core, subject identifiers and ID token validation](https://openid.net/specs/openid-connect-core-1_0.html).

Logto's server-rendered web reference requires a Traditional Web application, application ID/secret, endpoint, application base URL, registered callback, and session middleware. Its browser identity claims describe `sub` as the user ID. It can request a JWT access token for a configured API resource and scopes. Thus the proposed separate onboarding web application adds operator configuration beyond the already accepted Native and M2M registrations. [Logto Express guide](https://docs.logto.io/quick-starts/express).

Logto's API reference distinguishes API audience/scopes and verified `sub` from `client_id`; its M2M documentation explains that machine subjects are application IDs rather than human users. [Logto API validation](https://docs.logto.io/api-protection/nodejs/express), [Logto Supabase identity discussion](https://docs.logto.io/quick-starts/supabase).

Implementation check: verify actual equality of issuer and subject between a representative Native MCP resource token, the same user's browser ID token, and the web app's resource token carrying `huly:access`. Test a different account mismatch. This equality is an explicit reference-provider acceptance criterion, not a completed check. The web app must establish admission as well as login; an ID token alone does not prove the API scope. Do not add email linking to compensate for incompatible subject configuration.

## Protocol behavior

For **2026-07-28**, URL mode requires `elicitation.url` in each request's client capabilities; `elicitation: {}` means form-only. The request is embedded in `InputRequiredResult`. URL acceptance indicates consent, not completed onboarding. On retry the server checks stored state and either completes or requests further input. URL mode concerns downstream sensitive interactions, not initial MCP authorization. The server must associate stored state with the authenticated user. [MCP 2026 elicitation](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation).

The TypeScript SDK explicitly says modern out-of-band completion is learned by retry, without a server-initiated completion signal. Its legacy bridge targets 2025-era URL support and must not be mistaken for support in every older revision. Client-echoed request state is untrusted and needs integrity/expiry/principal binding if used. [SDK migration guide](https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28).

For **2025-06-18**, elicitation has a requested schema and prohibits sensitive information; URL mode was introduced later, in 2025-11-25. Do not request a Huly token through legacy form elicitation or assume the 2025 URL completion notification is available. [MCP 2025-06-18 elicitation](https://modelcontextprotocol.io/specification/2025-06-18/client/elicitation), [URL mode introduction](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#url-mode-elicitation-requests).

## Planning implications, not yet user decisions

A safe common fallback is an actionable setup/reconnect-required result with a trusted HTTPS management-page URL and an instruction to retry after saving. The browser independently logs in; the MCP request does not hand its bearer token to the browser. A copied URL may identify a short-lived setup transaction but cannot authorize a different identity. A static independent management URL avoids requiring a live MCP session or transaction for normal self-service.

Transaction expiry, single-use completion, CSRF protection, restricted cookies, generation checks, and confirmation of a verified durable credential save are application responsibilities. Opening a URL, returning from OIDC, or accepting elicitation is not sufficient completion evidence. Exact lifetimes and cancellation behavior remain user-facing contract choices.

Automation keeps the accepted client-credentials reference and operator-provisioned downstream credentials. Cross-device browser onboarding is not inherently OAuth device authorization. Although Logto documents a device flow, that does not establish its support in the selected MCP host or make it an accepted deliverable. [Logto device flow](https://docs.logto.io/quick-starts/device-flow).
