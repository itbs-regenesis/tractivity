# ADR 0006: Sessions, API wrapper and authorization checks

Status: accepted (Phase 2)

## Context

Staff sign in on shared phones and personal ones. A stolen or guessed credential must be hard to
use, a revoked device must stop working at once, and every endpoint must be provably checked for
who may call it.

## Decision

- **Opaque session tokens**, random, stored only as SHA-256 in `sessions`, sent in an httpOnly
  SameSite=Lax cookie. Server side state makes revocation immediate; JWTs were rejected because
  they cannot be revoked without the same table. Limits in A40.
- **argon2id** through `@node-rs/argon2` (prebuilt binaries). Passwords need 10 characters and
  must not be on the common list. First sign in with a temporary password forces a change.
- **Throttle in the database** (A41) so restarts and crashes do not reset it; uniform error and a
  dummy hash keep unknown and wrong-password cases indistinguishable.
- **One wrapper, `route()`**, for all `/api/v1` handlers. Access is a required field of the spec
  (`public | authenticated | sales | supervisor`), so a route cannot be added without deciding it.
  The spec registry drives the authorization matrix test and the OpenAPI document, so neither can
  drift from the code.
- **CSRF** is Origin plus Host plus a required custom header on every write, in the wrapper.
- **Rate limiting** in memory (A42).
- **Ownership checks in services**: a BA only ever sees their own sessions, devices and outlet
  choice; supervisors cannot deactivate or demote themselves.
- **Audit log** entries for sign in changes, user, outlet, product and price edits and imports.

## Consequences

Single instance only for the rate limiter (documented). Every new endpoint in later phases is
covered by the matrix test automatically and fails it until its access rule is declared.
