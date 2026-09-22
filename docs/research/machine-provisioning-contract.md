# Minimal hosted machine connection provisioning

Research date: 2026-09-22. Planning evidence for [Define browser onboarding and unattended connection provisioning](https://github.com/dearlordylord/huly-mcp/issues/290), not implemented behavior or a live security/interoperability result.

## Recommendation

Use a local operator command while the single hosted service is stopped. Require exclusive ownership of the connection store, enforced equally by service startup and the command. Reuse the application's connection validation, encryption, and lifecycle operations. This is the smallest design under the stated tolerance for a brief service interruption during occasional machine setup, replacement, or disconnection. It does not require a remote administration endpoint, administrative OAuth grant, or provider-management integration.

The recommendation is an engineering inference from the accepted [single-process storage and lifecycle decision](https://github.com/dearlordylord/huly-mcp/issues/288#issuecomment-5780886655) and [service-access permission decision](https://github.com/dearlordylord/huly-mcp/issues/289#issuecomment-5781007576). Those decisions already trust an operator holding the database and separate encryption key, and do not promise uninterrupted administrative changes.

## Alternatives and cost

| Interface | Advantage | Cost and decision |
| --- | --- | --- |
| Offline operator command | No new server-side administration protocol; exclusive ownership removes cross-process admission races | Brief outage for all hosted users. Recommended for initial scope. |
| Local Unix-domain socket | Calls the running service's lifecycle operations; no outage | Requires an IPC listener, filesystem authorization, bounded request framing, error handling, socket cleanup, and container access instructions. Defer until live administration is required. |
| HTTP administration endpoint | Remote operational convenience | Requires an additional remotely reachable administrative authorization surface and its deployment policy. No present need. |

Node supports Unix sockets and Windows named pipes; socket pathname limits and crash cleanup differ by platform. A socket is implementable, but the additional lifecycle is real. [Node IPC documentation](https://nodejs.org/api/net.html#ipc-support)

## Exact proposed behavior

Command names below are proposed interface semantics, not existing commands:

```text
huly-mcp connections machine set --subject <logto-m2m-app-id> --input-file <protected-json-file>
huly-mcp connections machine set --subject <logto-m2m-app-id> --input-file -
huly-mcp connections machine disconnect --subject <logto-m2m-app-id>
```

1. The operator stops the service using its ordinary supervisor and prevents automatic restart during maintenance. The command loads the same trusted deployment configuration, canonical store path, and encryption-key file. It does not discover the issuer from untrusted input.
2. The command must acquire exclusive store ownership before accessing connection state or validating new downstream credentials. It fails promptly with a useful service-stop instruction if another service/command owns the store. Service startup likewise acquires ownership before listening and refuses to serve if the command owns it. Checking a PID, testing a port, or temporarily obtaining a SQLite write transaction is insufficient.
3. Parse a schema-owned payload containing the Huly URL, workspace, and managed token. Supply the token through a protected file or standard input, never as an argument. Wrap the secret at parsing; omit it from logs, parse errors, output, and tracing. Configuration continues to supply the separate encryption key through its protected file.
4. `set` creates or atomically replaces the one connection for the configured issuer plus explicit machine subject. Validate the supplied Huly credentials against the intended instance/workspace before committing; failure preserves the current connection. Use the same generation and authenticated-encryption behavior as browser-managed connections. No handcrafted SQL update path.
5. `disconnect` durably removes the connection's availability and is idempotent for an absent machine connection. It neither revokes the Huly token nor alters provider credentials. Both commands reject a collision with an existing human-owned connection instead of reclassifying it.
6. Output only nonsecret identity, instance/workspace, operation result, and generation/status information useful for confirming the target. Exit nonzero on validation, ownership, configuration, or persistence failure. Release store ownership on exit; the operator restarts the service normally. A command failure must not be disguised by an automatic successful restart.
7. Unattended clients continue obtaining their own resource-bound provider access tokens and calling MCP. Missing/rejected Huly connections fail promptly with instructions for the operator. They never wait for browser setup.

File/stdin handling above is a proposed product contract. Docker documents per-service file-mounted secrets under `/run/secrets` and explains the accidental disclosure risk of environment-injected secrets. Ordinary mounted files still need appropriate filesystem access control. [Docker Compose secret handling](https://docs.docker.com/compose/how-tos/use-secrets/)

## Exclusive ownership without an additional lock service

SQLite's `locking_mode=EXCLUSIVE` retains acquired locks across transactions until connection close; merely setting the pragma does not itself acquire the exclusive lock. A read initially acquires only a shared lock; a write acquires the exclusive lock. Its documented use includes preventing other processes from accessing a database. [SQLite locking-mode semantics](https://www.sqlite.org/pragma.html#pragma_locking_mode)

Inference: a single connection retained for the full server/command lifetime, with exclusive mode and an initial write transaction completed before readiness, is a promising minimal implementation. The same connection then owns later transactions. Keep that connection open through shutdown until admissions are stopped and in-flight work is completed or canceled. A selected driver/journal-mode integration test must establish that a second service or command cannot acquire ownership, including after idle periods and commits. Normal transaction locks alone protect database writes, not in-memory admitted operations. Avoid inventing a distributed lease, polling lockfile, or PID-based authority scheme.

This source-supported option does not fix the SQLite driver or journal mode. Those are implementation details requiring exact installed driver behavior and crash/restart tests. If exclusive SQLite ownership cannot be implemented cleanly, use a proven OS-backed lifetime lock rather than weakening the exclusion requirement.

## Machine identity without collecting its provider secret

For the accepted Logto profile, an M2M access token's `sub` is the application's App ID. The operator obtains that nonsecret ID from the intended tenant's M2M application details. M2M tokens are issued using client credentials and API-resource permissions; the operator command does not need to request such a token or possess the application's client secret. [Logto M2M guide](https://docs.logto.io/quick-starts/m2m)

The identifier supplied during provisioning is a trusted operator assignment, not proof of the machine's current possession. At runtime, verify signature, configured issuer, intended audience, expiry and `huly:access` before looking up the issuer/subject connection. These checks establish the caller's authority; knowledge of the App ID alone grants none. Do not accept a runtime subject override or substitute an email, display name, MCP session ID, or browser identity. [Logto access-token validation](https://docs.logto.io/authorization/validate-access-tokens)

No general OAuth rule guarantees that every provider maps `sub` to `client_id`. This mapping is explicitly tied to the selected Logto profile. For another configured provider, the operator must obtain and supply its documented machine subject under the configured issuer; the command must not automatically equate a client ID with that subject. No provider-management API integration or generic provider matrix is required. Confirm the actual fixture's human/M2M subject behavior and collision handling during the already-planned provider interoperability check. If the deployed provider cannot assure disjoint human and machine subjects, the verifier needs an authoritative principal-kind discriminator before offering human connection management; operator assertions cannot fix ambiguous runtime identity.

## Repository evidence and remaining verification

At base commit `e8b06f4d`, `src` and `package.json` contain no hosted SQLite/store-lock implementation; the existing CLI package is `packages/huly-cli`, and the MCP executable is built from `src/launcher.ts`. This research therefore chooses semantics, not a pre-existing admin mechanism. The provider evidence is in [Hosted authorization reference setup](hosted-auth-reference-setup.md).

Implementation must test competing service/command startup, lock retention and crash release, bounded Huly validation, rejected replacement preserving the old connection, atomic generation changes, disconnect behavior, and secret redaction. Follow the project's full quality gate and live Huly/provider integration requirements when implementing. No dependency installation, service deployment, provider registration, token minting, or feature implementation was performed for this note.
