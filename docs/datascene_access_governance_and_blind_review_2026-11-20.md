# Datascene access governance and blinded review

## Delivered contract

- A verified online provider bridge or explicitly configured standalone key establishes an analyst account.
- The signed session carries the stable `analyst_id` into later requests.
- Memberships, invitations, and roles are bound to both `project_id` and `workspace_id`.
- Invitations require verified matching email before acceptance; raw invitation tokens are returned only when created and are stored as hashes.
- Roles derive operational rights. Only a project administrator can grant the project-administrator role.
- Membership and invitation changes produce append-only access audit events.
- The admin panel lists only the selected project boundary and supports invitation and role administration.

Online sign-in is disabled until `DATASCENE_OIDC_BRIDGE_SECRET` and `DATASCENE_SESSION_SIGNING_SECRET` are configured. The bridge must validate the provider assertion before calling Datascene. Datascene does not accept an email or browser header as proof of sign-in.

Standalone sign-in is disabled until `DATASCENE_LOCAL_SIGNIN_KEY` is configured. Initial administration is explicit through `DATASCENE_BOOTSTRAP_ADMIN_SUBJECT`, `DATASCENE_BOOTSTRAP_PROJECT_ID`, and optionally `DATASCENE_BOOTSTRAP_WORKSPACE_ID`. There is no automatic first-user promotion.

## Blinded verification

A blinded review creates stable reviewer aliases scoped to one project and review. Review projections hide analyst attribution, while the authoritative evidence record retains it. This supports double-blind comparison without destroying provenance.

Unblinding requires `blind_review.manage`, a written reason, and an audit event. A future UI slice should add review creation, participant assignment, adjudication lock, and explicit unblinding confirmation to the access panel; the backend projection contract is already test-covered.

## Operational caveats

- Production deployments should terminate transport encryption at a trusted proxy and keep session tokens out of persistent browser storage. The current panel uses tab-scoped session storage.
- Provider callback, logout propagation, key rotation, recovery, email delivery, and rate limiting remain deployment integrations.
- Registry persistence is atomic on one process. Multi-node hosting requires a transactional shared database and unique constraints for invitations and memberships.
