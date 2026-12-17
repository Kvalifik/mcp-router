# Security policy

## Report privately

Email **contact@kvalifik.dk** with the subject **MCP Router security report**.
Please include the version, affected component, impact, and reproduction steps
using dummy data. Do not post exploitable details, tokens, vault files, or client
content in a public issue. We do not currently promise a response deadline or
operate a paid bug-bounty program.

## Supported versions

Security fixes target the latest release; older versions do not have a
guaranteed support period.

## Security model

- A local daemon holds OAuth credentials; stdio clients receive router tools.
- State is encrypted with a file-based key, not macOS Keychain.
- The management interface requires an owner session, binds to loopback, and
  checks Host/Origin and CSRF headers; the renderer uses Electron isolation and sandboxing.
- OAuth credential storage preserves the SDK's authorization-server issuer binding.
  All OAuth and MCP requests, including legacy credentials without an issuer,
  remain restricted to Webflow's MCP server for the connection's region and cannot
  follow redirects. US connections reach only `https://mcp.webflow.com`, and EU
  connections only `https://mcp.eu.webflow.com`. The region is fixed when the
  connection is created; credentials are never sent to the other region.
- OAuth uses PKCE and browser-bound, one-use state; Stable and Beta grants are
  separate. Owner-initiated authorization, its project inventory check, and manual
  inventory sync can run while a connection is off; AI calls and background sync remain blocked.
- AI project-name searches expose matching disabled project names by default,
  but no IDs, permissions, or content. The owner can disable this in Settings.
  Disabled connections and unavailable or deleted projects remain hidden.
  Discovery uses local inventory and does not grant execution access.
- In Managed mode, router permissions restrict calls independently of Webflow authorization. The
  router cannot inspect the full upstream permission grant; Webflow enforces it.
- In Managed mode, the pinned operation catalog and project ownership checks reject unknown or
  disallowed operations. These controls require ongoing review as Webflow evolves.
- Webflow server instructions and tool descriptions are fetched live for enabled
  projects with instruction-read access, using each project's selected grant.
  They are guidance, not permission grants: executable schemas and ownership
  checks remain pinned and reviewed. Project guidance resources use the same
  checks as preparation; arbitrary upstream resource URIs are not proxied.
- Preparation loads enabled rule bodies and a skill metadata index. Agents must
  fetch relevant skills through the existing permission-checked instruction read
  operation; the preparation ID does not attest that the agent read those skills.
  Unknown instruction kinds remain eagerly loaded. Rule references are not
  automatically expanded; agents must read references required by those rules.

This is a single-user convenience and policy tool, not a security boundary
against the OS account owner, privileged software, or an agent able to edit local
files. It is not a hosted multi-tenant authorization service. Connected AI clients
can receive sensitive project content and provider-supplied instructions.

## Before sharing diagnostics

Remove identifiers, URLs, customer names, credentials, and request/response
content. Never share `.local/`, `.private-release/`, `vault.key`, `vault.enc`,
client configuration backups, or Application Support data. If credentials may
have leaked, revoke the authorization at Webflow and reconnect.

### Windows builds

Windows state directories use a protected ACL granting the current user full access.
The local named pipe requires a random per-launch token stored inside that directory;
client configuration contains the directory path, not the token. POSIX file modes are
not relied upon for Windows access control. This does not protect against the same
OS user, administrators, or software running as that user.

The owner-authenticated dashboard can test saved Site → Read access for a disabled
project without enabling it. This diagnostic is not an MCP tool and retains the
saved channel, OAuth authorization, connection status, and project permission
checks. Disabled projects remain inaccessible through MCP.

Agent recovery exposes a short-lived, single-use OAuth launch link through the
private MCP IPC channel for an enabled project and connection. It never exposes
owner dashboard credentials or OAuth tokens. Opening the link rechecks project
policy and the selected Stable/Beta grant before starting the existing PKCE and
browser-bound OAuth flow; the user must complete consent. Pending authorization
on either grant is not displaced. Merely requesting a link leaves tokens intact.
Errors crossing MCP use safe router-authored codes and recovery guidance, never
raw provider errors or request payloads. Unknown failures do not imply that
reauthorization is necessary.

Operation diagnostics use router-defined stages and error codes, numeric HTTP
statuses and allowlisted failure categories, never provider messages or payloads.
Preparation/guidance reads may retry once on an explicit transient failure after
rechecking project policy, on the same grant. Authorization failures and project
operations are not retried; incomplete preparation cannot authorize a write.

### Release signing

Developer ID releases sign nested Mac code with Electron's per-binary entitlements
and hardened runtime, then require Apple notarization, a stapled ticket, and
Gatekeeper validation of the extracted ZIP. Signing does not alter the renderer's
sandbox or local authorization controls. Ad-hoc builds remain available for testing
and are identified in release notes. Signed builds fail instead of falling back
when credentials or notarization are unavailable.

Signing keys and notarization credentials belong in macOS Keychain or the protected
GitHub `mac-signing` environment. Only manually requested signed Mac release jobs
receive them, in a temporary keychain removed after the job's packaging steps.
Developer ID Mac builds cache the architecture-specific ZIP from the configured
GitHub repository and check the size and SHA-256 against its release asset.
Only an explicit install action for the offered version gives the cached archive
to Squirrel, which verifies the running app’s signing requirement before
replacement. The renderer cannot supply update URLs or file paths. Stable
builds follow stable releases. Numbered RC builds can also receive published
release candidates. Ad-hoc and Windows builds use manual downloads.
A compromised signing key or
approved release workflow can still produce trusted malicious releases.

Beta Releases are channel-gated and use separate Pages read, write, publish and
delete grants. The router checks site-branch membership before dispatching an
operation targeting an existing Release, and checks origin-page ownership on
creation. Stable cannot accept the Beta-only branch target in page creation.

Site-scoped AEO and recommendation reads use Analytics read. The router injects
the selected site and rejects site overrides; page and collection filters require
project ownership. Recommendation settings writes require a separate Beta project grant. Optimize discovery is reconstructed
to include only unambiguous Webflow resources for the selected site. Upstream feature entitlements remain required.

GSAP interactions have explicit read/write/delete grants on both reviewed channels. Create/update also require Custom code write
because upstream IX3 extension bags are open-ended. Mutations require instruction
read and preparation. The router injects the site, checks the envelope page,
verifies existing interaction IDs through paginated site listings, and verifies
page scopes, visibility filters and component/instance targets. Library-owned
scopes and incomplete ownership listings fail closed. Saved grants are not expanded.

### Cloud, campaigns, Optimize and member permissions

New tool families are explicitly classified on both channels; existing saved grants
are retained. Cloud app creation is forced onto the selected site. App,
environment and deployment ownership is checked through site-filtered, fully
paginated resource chains. Deployments and routing-affecting changes require Cloud
Apps Publish; app/environment deletion requires Delete and Publish. Logs and
variable values require a separate Cloud logs & variables Read permission. No raw
response bodies are added to audit events.

Campaign IDs are checked against the selected site; variation/field/suggestion IDs
are verified under that campaign, and personalization is confined to its landing
page. Campaign creation/deletion also requires page and asset grants. Publishing or
unpublishing campaigns and page variations requires a separate, default-off
`campaigns:publish` grant plus Pages Publish and Custom code Write; custom domains
must belong to the selected site. Workspace
Campaign Hub discovery is verified against the selected site's live workspace and
reconstructed to include only the selected site. Optimize account discovery is
reconstructed similarly; external sites and ambiguous Optimize IDs fail closed.

Site Access grants operate on one approved site. Workspace Members grants are a
separate, owner-managed map on each connection, defaulting to off and excluded from
project grants and presets. They explicitly authorize workspace-wide member/role
operations, including effects on sibling sites, and are displayed as such in the
management UI. An enabled context project and connection, matching inventory
workspace, live workspace verification, and the selected channel's OAuth grant are
required. Member/invite IDs and explicitly named invite sites are checked against
that workspace. Workspace-grant or mapping changes invalidate preparation proofs
and prevent dispatch/release of in-flight data. A parent workspace ID identifies a target. Webflow still checks the authorization for that action, including for connections authorized for individual sites. These controls preserve project
isolation for all operations without explicit workspace scope.


Beta supports the reviewed GSAP, Cloud Apps, Campaigns, Members and Optimize
operations and Modal schemas. AEO recommendation settings have a separate project
write grant. Under **Connection permissions → Discovery and app creation**, two
default-off connection grants allow listing all accessible workspaces and creating standalone Cloud apps.
Standalone creation can deploy code to a new site and set its folder and access mode.
The request has no workspace selector. It requires Custom code write and Cloud Apps
publish on the context project as well as preparation. It does not enable the new project
in the router. Use `data_apps_tool.create_standalone_app` for this path; regular
`create_app` always attaches to the approved project. Existing saved project or
workspace-member permissions never grant these connection-wide capabilities.

### Optional Direct Webflow connections

Managed access remains the default for new and existing connections. Only the
owner-authenticated, CSRF-protected management API can select Direct mode.
Direct explicitly bypasses all Router project enable switches, project/workspace/
account permission settings, pinned schemas, ownership checks and preparation
proofs. It exposes live tool definitions and forwards tools under the explicitly
selected Stable or Beta OAuth grant; Webflow authorization is the scope boundary.
This can reach other projects and workspaces, including projects disabled locally.
There is no automatic fallback from Managed access and no grant fallback.

The existing local authentication, loopback/Host/Origin/CSRF controls, Electron
isolation, endpoint restrictions and credential handling remain in force. Direct
calls require an enabled, undeleted Direct connection and tokens for the selected
grant. Tool existence is checked against the live upstream list before dispatch;
Webflow validates its live input schema. Connection changes increment a revision,
preventing dispatch or result delivery across disable/enable and mode round-trips.
A write already sent cannot be recalled. Mode changes invalidate Managed preparation
proofs without changing saved permissions. Audit events contain no upstream tool
names, arguments or response bodies; errors use the existing sanitized categories.
Direct forwards successful MCP content and structured results, not arbitrary
upstream resource requests. Agent guidance still requires reading project rules
and relevant skills, but Direct does not enforce their preparation mechanically.


Slot operations verify the context page, component membership, slot prop
membership and (for removals) the exact default root. Instance slot mutations
verify an exact element ID pair in a tree rooted in an owned page/component.
Clear/removal require Component properties Delete; reset requires Write and
Delete. All slot mutations retain Custom code Write and instruction preparation.
New Release reads/writes verify site-branch membership. Stable rejects Beta-only
actions and branch-scoped page-list parameters. Incomplete ownership listings
fail closed; no new permission category or automatic grant is introduced.

### Experimental read-only code execution

`read_webflow_code` executes snippets in QuickJS/WASM in a dedicated Node worker,
not Node eval or node:vm. The guest receives only a JSON read bridge and JSON-line
output; it has no host filesystem, network, process, module loader or credentials.
The parent fixes the project, restricts operations to reviewed project-scoped
catalog reads, and dispatches each through the existing `read_webflow` path.
Permissions, channel restrictions, argument validation, resource ownership and
upstream response filtering remain authoritative. Unknown tools, writes and
workspace/account scopes are rejected. Direct connections are not supported.

The run checks policy before each bridge call and before releasing final output;
policy changes or failed reads discard accumulated output. Resource limits bound
source, output, reads, response bytes, guest memory and wall time. A timeout
terminates the worker, but an upstream read already dispatched may drain; its
result is discarded and the daemon rejects another code run until it settles.
No snippet source or result content is persisted in audit logs. Existing operation
audit events remain in place. The sandbox is an additional containment measure,
not protection against the OS owner or software able to edit router files.

The default-on read-code preference is owner-managed through the existing
authenticated, CSRF-protected settings route. Disabling it denies new runs.
Every setting change increments a revision, invalidating active-run output even
if the preference is disabled and re-enabled before a pending read completes.

### November 2026 capability boundaries

Live WAF operations have separate `firewall:read`, `firewall:write` and
`firewall:delete` project grants. Existing Enterprise grants do not enable them.
Targets are site-pinned; explicit current and previous domain lists are checked
against that site's WAF inventory. Previews do not mutate traffic; apply actions
retain upstream state hashes, preview tokens and high-risk confirmation contracts.

Beta AEO brand operations require separate `workspace_aeo:read`, `workspace_aeo:write`,
`workspace_aeo:move` and `workspace_aeo:archive` grants for the respective actions.
All start disabled. The router verifies the site's workspace and the brand's
workspace, then uses brand-scoped topic and prompt lookups. A move requires each
prompt and destination topic in that brand's active inventories.
Bulk member removal uses the existing workspace Delete grant and validates every
member and invitation. Both workspace families can affect disabled sibling sites.

Beta Release ownership uses the new read tool, including CMS branch IDs. Merged
history authorizes only history/detail reads. Conflict resolutions must appear in
the owned Release's preview. New component page/asset links and CMS selections are
checked against project resources. Channel-specific schemas stay separate.

Deleting a Beta Release page requires Pages Delete; the page must be a working page
of one of the selected site's open Releases, not a main-site page.

Webflow may rename a tool on one channel (Beta split Forms, AEO and Recommendations
into read and write tools). The catalog records the reviewed rename per channel, so
operation IDs, grants and ownership checks are unchanged.

Merging a Release additionally requires default-off `release_merge:publish` plus
Pages Publish because it promotes all resource types into main. Performance
diagnostics require Custom code Read as well as Analytics Read for source details.

Shared Libraries use two explicit Managed project grants. Read includes the workspace’s available library catalog and installation metadata. Management includes publication, removal and workspace auto-install on future sites. Multi-site pushes require named destination projects with management granted on the same connection and channel in the live source workspace. Webflow enforces its OAuth scopes, roles and plan restrictions independently.

Managed library settings and pushes exclude `profile_id` because it overrides
the selected site. Tag style changes require both library and style read/write
permissions and a complete, unique list of the site's relevant installations.
Locale-specific writes verify the secondary locale on the selected site.

### Managed backups, Release reviews and confirmation

Site backups and Release reviews use project-specific Beta grants. Defaults
and presets leave them off. Viewing backups includes site-scoped task status.
Creation and full-site restore each require a distinct grant and backup read
access. Backup IDs must occur in that site's paginated inventory. Reviewer
email and history access requires Pages Read and a separate review grant.
Requesting, resending and canceling reviews also require review write access.
The router checks Release membership, the latest review ID and any reminder
address. Webflow determines who can receive a new review request.

For each Managed site restore and topic archive, the desktop process asks
for confirmation after checking the target. Cancel is the default. No approval
is stored or accepted from an agent. The router checks preparation and policy
again before dispatch. Without desktop confirmation these operations fail closed.
Direct Webflow mode bypasses Managed controls, including these confirmations.
