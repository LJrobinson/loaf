# LOAF architecture — prototype and intended destination

The runnable v0.3 is intentionally dependency-free: a Node 22 HTTP server, static ES modules, local persistent JSON state, SSE for room events and an experimental JSON-RPC MCP endpoint. No packages need to be downloaded. It is a single-process local alpha, not a public deployment.

The proposed long-term architecture remains Vue 3 / TypeScript / Vite, Rust / Axum, PostgreSQL, WebSockets, a widget SDK, and model-agnostic MCP. This environment lacked Cargo and registry access, so we chose verifiable behavior over a non-running scaffold. A first step toward Rust is the supplied `crates/loaf-api` bootstrap. Its endpoints are limited to health and discovery; it is not a replacement for the tested alpha. A PostgreSQL initial schema is supplied separately, not applied by the Node server.

## Stable seams

- REST API: documented in `apps/web/public/openapi.json`. All writes are server-authorized. A future Axum implementation can reuse routes and transport-independent rules.
- Room snapshots: server sends only the viewer-authorized state, using SSE today; reconnects receive a fresh versioned snapshot, not a replay of missed events. A WebSocket transport can deliver the same snapshots or versioned deltas later.
- Identity: locally generated high-entropy tokens, hashed at rest. Not biometric verification, not proof of humanity. Future authentication: passkeys, account recovery, secure cookies, OAuth only where appropriate.
- Moderation: content proposals are pending; approval is separate from putting content on stage. Only human room owners can moderate. YouTube is allowlisted and IDs normalized; no arbitrary URL fetching. Human review is still fallible.
- Stage state: authoritative room state includes video ID, a stage instance ID, and server-timed play/pause/seek. The browser uses the YouTube IFrame API and corrects drift where supported; providers can reject autoplay or embed requests. No media is rehosted.
- Agent interface: owner-issued token with limited scopes, explicit visible agent identity, revocation. MCP is an experimental subset using JSON responses; smoke-tested with the official TypeScript SDK, not certified against all clients. A private-room token limits access to one room and requires owner membership. Chat read and post grants are separate. Only explicit room-scoped agent tokens can read the recent conversation; requests never trigger automatic model replies. Agent status summarizes recent authorized requests and keeps a bounded log of action categories, not contents. Public discovery publishes approved stage and room events only.
- Desk: local layout and widget preferences. A Vue migration can split the current registry into components. No third-party code execution until a permission broker and separate-origin sandbox exist.

## Deployment gates

Do not deploy this alpha publicly without review: TLS, durable database and backups, authentication/recovery, secure token handling and rotation, authorization audit, abuse reporting/blocking, trusted moderator delegation, moderation staffing, stronger rate limits, CSRF/origin review, privacy and data retention policies, accessibility testing, observability, and security testing. A public landing-only deployment can be separate from the private room backend. Review provider terms, user safety, and applicable laws before publishing a social service.
