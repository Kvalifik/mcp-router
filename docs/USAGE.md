# Usage and architecture

MCP Router brings projects from multiple Webflow workspaces into one MCP
connection for your AI tools. Add the Webflow authorizations you need, then
enable the projects and permissions you want available at the same time.

T3 Code’s Codex activity rows and MCP clients that support server icons can
show the router’s menu-bar mark. The router provides a black mark for light
backgrounds and a white mark for dark backgrounds. Clients that display it
can fetch the artwork from the project’s public GitHub repository.

Select **Settings → About MCP Router → View on GitHub** to open the MCP Router repository in your
default browser, where you can find the source code, documentation, and issues.
**Report a bug or suggest a feature** is available in both Settings and About MCP
Router and opens the repository’s GitHub Issues page.

Save confirmations and other app messages appear beneath the toolbar. An open dialog fits into the space below them.

## Router activity

The lavender graph in the header shows how many calls finished in the last
minute, for example **12/min**. The menu bar panel shows bars and a chevron.
Each toolbar bar covers a fixed five-second interval, or ten seconds in a narrow window.
The newest interval is on the right. Calls drop out individually after 60 seconds.
The bars use a fixed scale that compresses larger bursts, so the same count keeps the same height as it moves left.
When traffic is idle, both graphs show a row of lavender dots.
While calls are in progress, the rightmost bar pulses. With reduced motion it has a steady outline.
Hover for the rate and the number of calls in progress. Click the graph to open **Activity** over your projects.
The dialog opens on **1 min**. Choose **5 min** or **15 min** for a longer view.
The breakdown shows all calls that finished in the selected period, grouped by
connection and project. Direct calls appear under their connection. Calls still
in progress appear separately.

Click a bar to hold the chart and inspect the calls in that interval. Click the
highlighted bar again to return to live totals, or choose another period to see
its totals. With a keyboard, use the arrow keys to move between bars and Enter
or Space to toggle the highlight. Close Activity to return to the same place in your project list.
The toolbar stays active while a dialog is open. You can follow the Kvalifik link, use Apps or Settings, inspect Activity, or open the main window from the menu bar panel. Closing a dialog opened from the toolbar brings you back to your previous dialog with its edits intact.

Scroll past the call breakdown to **Weekly rhythm**. It shows daily totals for
the current calendar week and the previous three, using the router computer’s
local dates and Monday as the start of the week.
Select a day for its connection totals. One successful routed call makes a week
active. A streak carries into the following week, giving you until Sunday to
extend it. A dash marks a date before tracking began. History starts when you
first run a version with activity tracking.

A call counts once when a routed request finishes, including failures after
dispatch. Project preparation, live guidance and Direct tool discovery each count
as one request, regardless of how many upstream steps they take. Code mode counts
each routed read. Local catalog lookups, automatic inventory syncs, and dashboard
actions are excluded. The short-term graphs reset when the router restarts.
Daily totals and the weekly streak are stored locally in the encrypted vault.

## Authorizing a connection

After a new connection successfully discovers its projects, MCP Router asks for a
local connection name. For a single-project connection, it suggests the project
name. Save a name or keep the current label. This prompt is shared by Stable and
Beta and does not repeat when adding the other server or reconnecting. Existing
connections are not prompted.

**Add connection** brings the new row into view. The row shows when to finish
authorization in the browser and when MCP Router is checking project access.
The connection dialog explains access before opening Webflow. Select the projects
you want to manage and allow the requested permissions for the full feature set,
then use router permissions to limit AI access. Narrower authorization is supported;
the router cannot grant access that Webflow did not authorize. New projects start
disabled, with default permissions selected. Review them before enabling projects.

### EU-hosted workspaces

Webflow’s [EU hosting](https://developers.webflow.com/data/docs/working-with-eu-hosting)
has its own accounts, sites and authorization. When adding a connection, choose
**Webflow hosting → EU (eu.webflow.com)** if you sign in at eu.webflow.com.
Connections created earlier use US hosting.

- Each connection keeps its region. To use both, add one connection for each.
  To change region, delete the connection and add a new one.
- EU connections contact only Webflow’s EU server, and US connections only the
  US server. Neither falls back to the other.
- The connection summary shows **EU**. Site and Designer links open the EU addresses.
- Webflow does not offer Analyze, Optimize or AEO for EU workspaces. Managed
  projects hide and reject those reports, so an empty result is not mistaken for
  real data. Site audits and performance diagnostics still use Analytics Read.
- Webflow documents the Stable EU server. Its EU Beta server responds but is not
  documented, so treat EU Beta as experimental.
- For Designer tools in EU workspaces, open the **Webflow MCP** app in the Designer.

Versions before 0.13 do not support EU hosting. Delete EU connections before
installing an older version.

Open a connection’s **More options → Reconnect Webflow** to review Stable and Beta
authorization separately and compare their authorized project inventories.
You can authorize or reconnect while the connection is off. Authorization refreshes
its project inventory without enabling the connection or granting AI access.
When reconnecting, include all projects that should retain access. The router cannot
inspect the full Webflow permission grant. Its restrictions apply only to calls
passing through MCP Router; Webflow still enforces its own access restrictions.

## Connection access modes

Connections default to **Managed access**, including existing connections. Open a
connection’s **More options → Access mode** to choose **Direct Webflow** and select
**Enable Direct Webflow** after reviewing the scope explanation.

In Direct mode, **project permissions do not apply**. Project enable switches and
project and connection permission settings are inactive. Webflow’s selected
OAuth authorization determines access, potentially including other projects and
workspaces, even projects disabled in the router. A connection is not necessarily
limited to one workspace. Stable and Beta grants remain separate; Direct does not
add Webflow authorization or switch grants on failure. Turning the connection off
blocks new calls and delivery of in-flight results; it cannot undo a write already
sent to Webflow.

Saved Managed settings remain unchanged and resume when switching back. Access mode
is owner-managed in the app, never enabled by an AI call or automatic fallback.

For agents, `list_projects` identifies known Direct projects with `connectionId`
and `siteId`. `list_direct_connections` also discovers Direct connections without
any project inventory. Call `get_direct_tools` with the connection ID and explicit
`stable` or `beta` channel to retrieve live tool names, descriptions and Webflow guidance. Supply `toolName`
to fetch one complete live schema without loading every schema into AI context. Read
enabled project rules and relevant skills using the upstream instruction tools,
then use `call_direct_tool` with the upstream tool name and full arguments. The
router supplies Webflow session identity. Direct calls do not use Managed operation
IDs, project ownership checks or preparation proofs. Successful MCP content blocks
and structured results are preserved; errors remain sanitized and writes are not
automatically retried. Reauthorize the selected channel through **Reconnect Webflow**
when explicitly required.

Live discovery and forwarding allow new tool names and input schemas without a
catalog release. This is a tool bridge, not a general proxy for arbitrary upstream
resources, prompts, server-to-client requests or future MCP protocol features.
Changes to Webflow session initialization or MCP transport may still need app updates.
The menu-bar project count describes ready Managed projects; Direct connections are
included in the connection count without implying a verified project scope.

## Automatic project resync

While the router is running, it checks once a minute for project inventories whose
last successful sync is at least an hour old, including at startup. Enabled,
authorized Stable and Beta grants sync independently. Manual resync is available from
the connection’s **More options → Re-sync projects** menu. The action stays visible
and works while the connection is off, provided the selected MCP channel is authorized.
Manual resync does not enable the connection or grant AI access.
Busy connections and pending browser authorizations are skipped until a later check.
Pending and failed access checks bypass the hourly freshness rule. Routine token
refreshes preserve an already verified connection's ready state. Failures retry
after 1, 2, 4, 8 minutes, then every 15 minutes. Retry delays reset on restart or
a successful sync.

The shipping Electron/JavaScript router also checks token expiry on this minute
timer (and at startup). Enabled grants with refresh tokens are refreshed within
five minutes of access-token expiry, or on the next tick after the computer wakes.
When the inventory is still fresh, this only refreshes the token; it does not
read projects. Disabled connections and pending browser authorizations are skipped.
Stable and Beta remain separate, and refresh shares the connection lock with
Managed and Direct requests to prevent concurrent token rotation.

Temporary refresh failures retain saved credentials and report an upstream failure,
not a confirmed need to reconnect. Background failures use the retry delays above.
Explicit grant/client rejection requires authorization again. Activity records
include channel, timestamp and fixed outcome categories without tokens or provider
error text. Unknown expiry still uses request-driven refresh. This does not promise
to extend Webflow's refresh-token lifetime while Router is closed or disabled.

Resync reads project summaries, not pages, CMS content, or assets. New projects
remain disabled; existing permissions and local names are preserved. Projects
absent from the combined successful Stable/Beta inventory become unavailable and
disabled. Failed requests retain the previous inventory.

## Project order

Pinned projects appear first within each connection, in alphabetical order. Turning
a pinned project on or off does not change its position. Unpinned projects appear
below them, with enabled projects first, then alphabetically within each group.
Projects slide into their new positions when this order changes, making toggles
and pinning easier to follow. The animation respects reduced-motion preferences.

## Project permissions

These settings apply in Managed mode.

Permission toggles and presets remain editable even when Webflow authorization
is missing. They define the user's Router policy; the table does not display
OAuth warnings or lock saved choices off.

Agent tool failures report safe error codes and next steps. Missing Router
permissions identify the settings to enable. Confirmed missing authorization
returns `reauthorization_required`; other access denials and unknown failures
are kept distinct. Provider messages, tokens and request payloads are not echoed.

The agent can call `request_reauthorization` with an enabled project's ID to
obtain a single-use link valid for 60 seconds. Open it on the computer running
MCP Router to start Webflow authorization for that project's selected Stable or
Beta grant. Include this project and other projects that should retain access.
The link does not sign in or approve access for you, and requesting it does not
change the grant. Existing authorization flows are not replaced. Disabled
projects and connections must be enabled in the dashboard first. Enabled
projects that have become unavailable remain discoverable for recovery; their
operations stay blocked. Reauthorization cannot restore a deleted Webflow site.

Router permissions only limit access already granted by Webflow. Editable toggles
do not confirm upstream permission; Webflow may still reject restricted actions.

**Test connection** uses saved settings and requires an enabled connection and Site → Read.
Disabled projects can be tested without enabling them for AI clients. If testing is unavailable, the reason is available in
the button’s tooltip. It tests a read, not write, delete, or publish access. Enabling a project
exposes its allowed actions to connected AI clients; review permissions first.

Use the sliders button next to a project to edit its permissions. The searchable matrix covers 39 project permission areas. The catalog includes 394 operations across both channels, including 18 separately controlled workspace actions and two account-wide operations.

Project overview badges show icons for Beta and permission access. Hover or keyboard-focus
an icon to see its label; click it to open project settings. Icons stay beside the
row controls in the compact window.

The **Presets** menu includes icons for All standard permissions, No publishing, Read & write,
Read only, and No permissions. **Read & write** enables reading and editing while
turning off Delete and Publish permissions. Presets take effect when you save.
Every preset turns off **Site backups** and **Release reviews**. Enable these
individually after choosing a preset. They are unavailable in **Defaults**.

- **Read:** inspect data.
- **Write:** create/edit or change the Designer session.
- **Delete:** explicit removal operations.
- **Publish:** explicit publish/unpublish actions, including branches and CMS items.
- A dash means Webflow currently exposes no action in that category.
- Existing projects retain their previous permissions and enabled state. Newly discovered projects appear disabled with your default permissions. A fresh installation selects all standard permissions.
- **Defaults** sets the initial permissions. Changes apply to newly discovered projects and disabled projects still using defaults. Once enabled or explicitly customized, a project keeps its own permissions.
- Connections expand to show their projects; global search opens matching groups. Enabled projects are listed first. **More options → Sync projects** refreshes project availability for enabled, connected connections; projects cannot be deleted locally. Previously trashed projects return disabled when available.
- Projects follow their Webflow names until locally renamed. **Use default name** removes an override. Connections use a provider workspace name when available; otherwise their local label is retained and no Webflow default is claimed. Labels can always be overwritten.
- All changes also require **Instructions → Read** so the agent can load project rules before writing.
- **Cloud Apps** separates Read, Write, Delete, and Publish. App creation attaches to the selected site and can deploy immediately, so it requires Write, Publish, and Custom code Write. Creating/changing environments can change live routing and also requires Publish. Deploy/redeploy use Publish; app/environment removal also requires Delete. App, environment, and deployment IDs are verified in sequence. Existing standalone apps can be managed only through their approved backing site; standalone creation uses a separate connection permission described below.
- **Cloud logs & variables → Read** is separate from ordinary Cloud Apps Read. It exposes raw logs and non-secret environment-variable values, which may contain sensitive content. Secret variables remain subject to Webflow’s masking. The router does not save these response bodies to its audit log.
- **Campaigns** has separate Read, Write, Delete, and Publish. Writes require Custom code Write; campaign creation also requires Pages Write and Assets Write, and campaign deletion requires Pages Delete and Assets Delete. **Publish** launches or removes campaign landing pages and page variations on the live site, so it also requires Pages Publish and Custom code Write. It starts off for existing projects and saved defaults. Campaign, variation, suggestion, landing-page and custom-domain targets stay within the selected site. Campaign Hub discovery returns only the selected site. Creation and campaign publishing are asynchronous: inspect task status before considering them complete or retrying.
- **Site Access** controls reading site members, granting/changing roles, and revoking access to that site. Revoke uses Delete. Workspace-wide membership is controlled separately below.
- **Optimize → Read** exposes resources and reports for the selected Webflow site only. Account-wide discovery is filtered before returning data; ambiguous resource mappings and external Optimize sites are rejected.
- **Interactions (GSAP)** exposes guide, list, get, create, update, and delete on Stable and Beta. Read, Write, and Delete are separate grants; saved grants do not automatically gain these permissions. Supply an owned `pageId` even for the guide. Creation and updates also require **Custom code → Write** because IX3 extension payloads contain open property bags; all mutations require preparation and **Instructions → Read**. The router verifies interaction IDs, page scopes and filters, and instance/component targets against the selected project. Library-owned scopes are unsupported. Both Stable and Beta are supported.
- Canvas editing/building also requires **Custom code → Write**, since element content and settings can contain executable code. The operation catalog reports these extra permission requirements.
- These categories govern MCP actions. Editing operations can replace values or affect live settings without a separate publish call. Delete does not mean every edit is reversible, and disabling Publish does not make all writes draft-only.
- Webflow OAuth grants, account roles, paid-plan restrictions, and active Designer/MCP Bridge requirements still apply. The router cannot provide functionality absent from Webflow's MCP server.

### Connection permissions

Open a connection’s menu → **Connection permissions**. Webflow lets you authorize
individual sites or a workspace. The router discovers the sites returned by each
Stable or Beta authorization and applies your local permissions within that access.
A site can report its parent workspace even when you selected only that site.
Seeing workspace controls tells you which workspace an action would affect.
Webflow still checks what the signed-in user authorized.

A **β** badge beside a switch, such as the Workspace AEO switches, means the action requires Beta. Hover over the badge for the tooltip. Screen readers announce the requirement with the switch.

**Discovery and app creation** controls two actions for the connection.
**Workspace actions** controls membership and Workspace AEO for each identified
workspace. When Webflow supplies no workspace ID, you can still use the site’s
project settings. Saving changes updates only the switches you edited.

Under **Workspace actions**, grant **Workspace Members**
Read, Write, or Delete for a specific workspace. All start disabled, even when a
project has Full access. Read includes members, invitations and assignable site
roles; Write includes invitations and workspace-role changes; Delete removes
members from the entire workspace. These grants can affect sites that are disabled
or not individually enabled in the router. Invitations and role changes may consume
Webflow seats. Use Site Access when the change should affect only one site.

When a connection includes multiple workspaces, each workspace has its own
controls, identified by its name or a site it includes.

The workspace must appear in the connection’s verified project inventory. Agents
use an enabled project in that workspace as context for operation discovery and
preparation, and pass its workspace ID. The router checks the live site-to-workspace
mapping on the same OAuth grant before execution. Disabling the connection or
context project blocks these calls. Changing workspace permissions invalidates
outstanding preparation proofs; grants never transfer to another connection.
Workspace member operations require an authorized context project. Account-wide discovery can also list workspaces without sites.

Cloud Apps, Campaigns, Site Access, Workspace Members, Optimize, and the refreshed
Modal element/link schemas are enabled on both Stable and Beta. Webflow’s
OAuth permissions, plan requirements and member-management admin role still apply;
router toggles do not grant access at Webflow.

Project search covers both local and original site names. Rename changes local labels. Project settings contain rename, permissions and a test of saved read access. Deleting a connection permanently removes its local credentials and project settings; it does not delete Webflow sites. Existing trashed connections are purged on upgrade.

## Codex tools

The MCP connection advertises its tools immediately, without waiting for the
router daemon or Webflow metadata during initialization or tool listing. This
keeps slow or unavailable upstream connections from blocking tool discovery.
Webflow's current server instructions and original tool descriptions are fetched
on demand for the selected project through the guidance/preparation calls below.
Metadata requires **Instructions → Read** and uses that project's selected Stable
or Beta grant. Only tools with permitted, reviewed operations are described;
upstream descriptions do not grant access to additional actions.

`get_project_guidance` fetches the current server instructions, guide and tool
descriptions. `prepare_project` also returns this metadata along with enabled site
rules and a skill index (names, descriptions and paths). Agents fetch relevant skill
bodies using `read_webflow` with `data_agent_instructions_tool.read_instruction`,
after discovering its schema with `get_project_operations`. References required by
rules must also be read; preparation does not expand references automatically.
Instructions with an unknown or missing kind are loaded conservatively as rules.
Clients supporting MCP resources can discover and read
`webflow-router://projects/{projectId}/guidance` to load the same preparation.
The router does not expose arbitrary upstream resources: project rules are read
through the existing site-scoped instruction checks. Guidance is not persisted or
reused from a failed grant, and metadata failures never switch Stable/Beta grants.

Preparation and guidance reads retry once after an explicit temporary HTTP or
transport failure. Authorization failures, unknown errors and invalid instruction
responses fail immediately. Project operations (including writes) are never
automatically retried. A failed preparation never issues a preparation ID.
Failures report the stage (connection, tool discovery, instruction search/read,
project authorization, resource ownership or operation call). The local audit
records the stage, safe error code and, when available, numeric HTTP status or
an allowlisted timeout/transport category. Provider messages, instruction paths,
request/response content and credentials are excluded from these diagnostics.

Webflow guidance updates take effect on the next preparation or guidance request;
router workflow instructions refresh on reconnect. An AI app may cache tool lists and may
need a reconnect to display changed descriptions. Content already loaded into a
conversation cannot be withdrawn by revoking access, but subsequent requests are
checked again. Actual tool selection still depends on the AI app and model.
Agents are instructed to load project rules before reads as well as writes; only
writes enforce a preparation ID.
For clients with standing agent instructions, add: “For Webflow tasks, discover
MCP Router for Webflow before declaring tools unavailable. Use `list_projects`,
then `prepare_project` to load project rules. Missing direct Webflow tools is not
evidence that reconnection is needed. Recommend reauthorization only when a tool
reports `reauthorization_required`.” If router tools are genuinely absent from the
client, check its MCP registration and reload the connection; changing Webflow
OAuth grants does not make missing client tools appear.

- `list_projects`: enabled projects and their effective permission keys. Supply `query` to search names (case-insensitive substring, 1–80 characters). Searches also return up to 20 matching disabled project names with a disabled status and instructions to enable them; narrow the query if the limit is reached. Disabled matches include no IDs, permissions, or project content. The default list remains enabled-only.
- `read_project_site`: compatible site-metadata read.
- `get_project_operations`: permitted action IDs; pass `operationId` to retrieve its exact JSON parameter schema.
- `get_project_guidance`: live Webflow server instructions, guide and original descriptions of tools with permitted operations.
- `prepare_project`: Webflow guide, enabled project rule bodies, a skill index and a ten-minute preparation ID. Agents must read the rules and fetch relevant skills before acting. The ID does not prove the agent has read skill bodies.
- `read_webflow`: execute one permitted read operation.
- `write_webflow`: execute one permitted write/delete/publish operation with its preparation ID.

**Settings → Let AI discover disabled project names** is on by default, including for existing installations. Turn it off to hide disabled projects from AI name searches. Projects under disabled connections, deleted projects, and projects marked unavailable are always hidden. Discovery uses the saved inventory, grants no access, and does not enable projects.

Both execution tools accept `projectId`, `operationId`, `params`, and (where required) `pageId`. The router injects the selected site's ID. Collection/page/asset/folder/form/webhook IDs are checked against site-scoped discovery before dispatch. Unknown actions and malformed payloads fail closed. Calls serialize per OAuth connection. Policies are checked before dispatch and before releasing responses. A write already sent to Webflow cannot be rolled back by revoking a permission; do not automatically retry ambiguous write failures.

When a requested action lacks router permissions, the error names the missing settings (for example, **Custom code → Write**) and tells the agent to ask you to enable them using the project's sliders button and save. Preparation and guidance similarly identify missing **Instructions → Read** access. Action listings still show only permitted operations. Calling an action through the wrong execution tool identifies the correct tool. Upstream failures remain sanitized because provider errors may contain sensitive content; they do not reliably identify missing Webflow access.

The execution catalog remains a pinned snapshot of Webflow's `tools/list` schema;
live guidance does not replace its reviewed parameter schemas, ownership checks or
permission classifications. Future provider actions and schema changes are not
automatically granted. Utility tools that ask Webflow AI or submit capability
requests are not proxied; site discovery remains local-owner-only. Optional skills
installed in an AI app are separate from MCP and are not installed by the router.
Asset/font uploads return Webflow's presigned upload details; transferring file
bytes is a separate operation. Enterprise actions and Designer-only operations
cannot be live-tested on sites without the corresponding plan/session.

## Local trust boundary

OAuth registrations and tokens remain in the daemon under `~/Library/Application Support/MCPRouter/router/`. AES-256-GCM encrypted state uses a local `0600` key and a `0700` directory. This is not an OS-keychain-backed production vault: the same OS user can decrypt or change it. On Mac the Unix socket is restricted to the local OS user. On Windows, state is stored in `%APPDATA%\MCPRouter\router\` under a protected current-user ACL, and the named pipe requires a random token read from that private directory. Codex receives no OAuth tokens.

The management UI binds to `127.0.0.1`, requires an owner-only session, validates Host/Origin, and requires CSRF headers for changes. The Electron renderer is sandboxed with context isolation. OAuth uses PKCE, independently registered clients, and browser-bound one-use state. Tokens are only sent to Webflow's MCP host.

Permissions apply only to this router. Other Webflow connections and an agent able to alter local source/state are outside this boundary. This is a local tool, not a shared multi-user authorization service.

## Development notes

```sh
npm ci
npm run build:ui
npm run desktop
npm test
npm run build:mac
```

Source mode uses `.local/`; never run it alongside the installed app on the same port. Bundles exclude private state and tests. `scripts/build-catalog.py` generates the pinned action catalog from an explicitly reviewed tools/list snapshot; classification and ownership checks must be reviewed when refreshing it.


## Stable and Beta

Settings → Default MCP version sets the global default. A connection's Reconnect Webflow
menu shows Stable and Beta authorization separately, with explicit actions to
authorize or reconnect each version. In project settings, **MCP version**
offers **Default (Currently Stable)** or **Default (Currently Beta)** to follow
the default, or **Stable** and **Beta** to explicitly override it. Beta grants must include the selected
project; grant mismatches are reported. Beta use remains subject to provider
terms.

## Organization

Pins mark frequently used projects without enabling them. Use the Pinned filter
next to search. Reorder connections from Settings using drag handles or arrows.

### Set up your AI app

The header counts Webflow connections and projects. **Apps (1/3)** means one
of the three supported apps detected on this computer is set up. Once you enable a project,
the desktop window offers to set up your AI app if none is configured. Choose
**Set up Claude Desktop** if it’s the only detected app, or **Choose an AI app**
to pick from several. Setup changes the configuration of the app you select.
If no supported app is detected, **Copy setup instructions** gives you a snippet
for another MCP client. You can dismiss the prompt and use **Apps** later.

After setup, follow the instruction for that app. For Claude Desktop, quit and
reopen Claude. The same instruction stays in **Apps → Claude Desktop**.

### Set up another AI app with an agent

Choose **Apps → Copy configuration → Agent setup snippet** and paste it into
your chosen agent. The snippet includes this installation’s local stdio connection
details and asks the agent to adapt them to its app while preserving existing
settings and restrictions. Keep MCP Router running, then follow any reload or trust
steps the agent provides. Copying the snippet does not connect the app by itself.

On Windows, the app header includes the native minimize, maximize, and close controls. Drag the header to move the window; press Alt to reveal the application menu when needed.

On macOS, ChatGPT/Codex detection supports both current and legacy bundled CLI locations, with a standalone `codex` executable as a fallback.

Microsoft Store installations of ChatGPT/Codex are detected for the current Windows user. Connecting updates the shared Codex `config.toml` (`CODEX_HOME` when set, otherwise `~/.codex`) without launching protected Store executables. Existing comments, other servers, and tool restrictions are preserved; an existing configuration is backed up before changes.

### Checking for updates

On macOS, launching a packaged app outside Applications offers **Move to
Applications** before setup starts. Accepting moves and restarts the app;
**Not Now** continues and asks again next launch. Check **Don’t ask again** to
save your preference and suppress future installation prompts, even after an
app update. You can still move the app manually using Finder. Development runs and apps
already in Applications do not prompt. If another copy is installed, the prompt shows the installed and downloaded
versions and offers **Replace and Relaunch**. Replacement requires explicit
confirmation, including when reinstalling the same version or an older one;
connections and settings are retained. Quit a running installed copy first using
**MCP Router → Quit**. Closing its window keeps the router running. If you open
the download while the installed copy is running, the download explains how to
quit and reopen it to reach **Replace and Relaunch**.
If moving fails or authorization is cancelled, you can continue using the current copy.

Use **Settings → Check for updates** to check the latest public GitHub release.
The desktop app also checks on startup and every six hours while it is open.

Signed Mac builds download the update ZIP in the background and check its size and
SHA-256. Select the version number in the banner to read that release’s notes on GitHub.
Choose **Update** in the notification when you are ready. Notifications extend beneath the toolbar. An open dialog uses the space below them, and its notification actions remain available. Electron verifies the
app signature and restarts, briefly disconnecting active AI clients. Quitting
normally keeps the current version. Your connections and settings stay saved.

Choose **Skip Version** to silence that release across restarts. Newer
versions still appear. **Settings → Check for updates** offers the skipped
version again if it is still current.

Stable installations follow stable releases. Manually installing a numbered
release candidate (for example, `0.12.0-rc.1`) also opts that installation into
published candidates. It can update to `0.12.0-rc.2` or the final `0.12.0`.
Once you install a stable version, checks follow stable releases again.

Windows, development builds, and releases without a compatible update feed use
**Download**, which opens GitHub Releases for manual installation. Existing
versions without updater support need one manual install of a signed version
that includes it. Install the Mac app in Applications before using auto-updates.

If checking or downloading fails, the app shows a safe error message and does not
install an unverified update. Check again to retry, or use GitHub Releases.

### If MCP Router cannot start

After an interrupted shutdown, reopen the app. It checks the local connection
and recovers abandoned startup locks automatically. You can leave `daemon.lock`
and `router.sock` in place.

- If another copy is still starting, wait 30 seconds and try again. If it is
  already running, open that copy or quit it completely. On macOS, choose
  **MCP Router → Quit**. Closing the window keeps the router running.
- If the dashboard port is busy, quit the app using the port shown in the
  message. The desktop app uses port `43127`.
- If the app cannot access the [data folder](#local-trust-boundary), check
  that your account can read and write it and that the disk has free space.
- If the encryption key is missing or saved connections cannot be opened,
  leave the folder intact. Contact support with the message and app version.
  Keep the folder, keys, and login files private.

### Launch at startup

In the installed macOS or Windows app, enable **Settings → Launch at startup**
to open MCP Router automatically when you sign in. Turn it off in the same menu
to remove the login item. The checkbox reads the operating system setting and
refreshes when the app regains focus. If macOS requests approval, allow MCP Router
in **System Settings → General → Login Items**.
This option is unavailable in the browser dashboard and development builds.
On Windows, keep the app in a permanent location before enabling it; after moving
the app, disable and re-enable the option from its new location.

### macOS menu bar

Choose **Settings → Menu bar → Icon only**, **Connections**, **Projects**, or **Connections and
projects** to choose the menu bar display. By default, the app icon and project
count are shown. Your choice, including **Off**, is saved across restarts; existing
preferences are preserved. Icon only shows no count. A single count shows
the selected total; both shows connections/projects (for example, `2/7`).
Connections counts enabled connections with at least one ready authorization;
Projects counts enabled, available projects with permissions and
a ready authorization for their selected Stable or Beta version. These are
configured access counts, not live AI sessions. Purple switches show which
connections and projects you have enabled, even when access is not ready.
Healthy views show ordinary counts with no readiness banner or extra status text.
Disabled connections do not create warnings.
Counts update when router state is saved, without a polling timer.

When access needs attention, the menu bar icon gains a warning triangle (including
in Icon only mode). Its tooltip then shows how many enabled projects are ready,
names the affected projects or connections, and explains the next action. The
normal tooltip uses plain connection and project counts. Pending checks are
informational, with no warning triangle or “X of X” count.

When a downloaded update is verified and ready to install, the menu bar icon
shows a circled upward arrow. Access warnings take priority over this badge.
If both apply, the tooltip reports both; once access recovers, the update badge
appears. Checking or downloading an update does not show the update badge.

A small circular warning badge appears on the affected connection, including when
collapsed. In its project row, the warning replaces the normal access badge; row
height stays the same and the Beta badge continues to identify the selected version.
Hover or focus the warning to read the reason, then click or press Enter to review
and fix it. Connection details include affected projects hidden by search or pin
filters. **Settings → Review access issues** lists every current issue.

Details offer authorization for the selected Stable or Beta version, a retry for
failed checks, or permission settings. These actions never switch versions
automatically. After recovery the badges disappear. Pending checks use a neutral
spinner badge with details available in the same way.

Click the item to open the same interface in a compact, responsive window,
including while another app is fullscreen. Search,
pinning, access switches, and settings use the same controls as the main window.
The compact header also shows the Apps count. The expand icon opens the full window.
Desktop dropdowns use native menus with icons throughout the app: Settings,
Apps, connection actions, project MCP version, and permission presets. Submenus
can extend outside the window. Browser dashboards use the same options in web
dropdowns. Native selections still use the existing authorization, permission,
and deletion-confirmation flows. Clicking outside or pressing Escape dismisses
the popover. Right-click the menu bar item to open the app or quit. Closing the
main window keeps the router running; quitting stops it.

Settings groups default AI access first, app preferences and connection ordering next, and diagnostics, updates and help last.

In the Apps menu, a checkmark identifies an app that is already set up. Each
installed app opens a submenu with a setup status and a separate **Set up** or
**Reconnect** action. Configured apps also show their restart, reload, or trust
instructions there. A warning icon indicates a configuration that needs
reconnecting or could not be read. Other detected apps show a chat, editor, or
terminal icon. The **Not installed** submenu lists supported apps absent from
this computer. The router verifies the saved configuration. The AI app may
still need a restart to load it.

Reviewed Beta-only operations are hidden and rejected on Stable projects. On both
Stable and Beta, the five additional Analyze reports (goals, goal performance, scroll depth, browser window
height and page flow) use the existing **Analytics → Read** permission. Page-flow
page and collection targets are checked against the selected project.

AEO reports and prompt history on Stable and Beta, plus recommendation reads on
Beta, also use **Analytics → Read**. The router fixes the site to the selected
project and checks page/collection references. Webflow entitlement and AI-feature
gates still apply; availability in the router does not grant an upstream plan
feature. Recommendation settings writes require a separate Beta project grant.
Optimize reports on Stable and Beta use **Optimize → Read**. Resource discovery
returns only verified mappings to the selected Webflow site; external sites and
ambiguous mappings are rejected. Reports for an individual optimization also
verify that it belongs to the selected resource, including archived experiments.
Existing saved project permissions do not automatically gain Optimize access.

CMS creation preserves custom collection fields inside `fieldData` for both the
legacy array and per-item locale format. A targeted correction removes an
upstream schema-export restriction on those maps only; required name/slug fields,
outer request validation, permissions and collection ownership remain enforced.

### Beta site branches (Releases)

Experimental: these operations require Webflow Releases beta access in addition
to selecting the Beta MCP channel. They have automated synthetic coverage, but
live lifecycle validation is still pending access to an eligible project.
Selecting Beta in MCP Router does not enable Webflow's feature entitlement.

On Beta, `list_site_branches` uses Pages → Read, `create_site_branch` and
`create_page` with `site_branch_id` use Pages → Write, `stage_site_branch` uses
Pages → Publish, and `discard_site_branch` uses Pages → Delete. Staging targets
only the Release preview; it does not merge or publish the production site.
Discard hard-deletes a Release and requires explicit user intent. All writes
require project preparation. The router verifies branch membership in the
selected site's in-progress Releases and verifies an optional origin page.
`list_site_branch_changes` also verifies merged Releases through paginated
site-scoped history. Merged Releases remain unavailable to lifecycle mutations.
These actions and the `create_page.site_branch_id` parameter are unavailable on
Stable. Page branches remain separate operations.

Stable and Beta support the reviewed GSAP, Cloud Apps, Campaigns, Members and Optimize
operations and Modal schemas. AEO recommendation settings require Beta and a separate
project write grant. Under **Connection permissions → Discovery and app creation**, two
default-off connection grants allow listing all accessible workspaces and creating standalone Cloud apps.
Standalone creation can deploy code to a new site and set its folder and access mode.
The request has no workspace selector. It requires Custom code write and Cloud Apps
publish on the context project as well as preparation. It does not enable the new project
in the router. Use `data_apps_tool.create_standalone_app` for this path; regular
`create_app` always attaches to the approved project. Existing saved project or
workspace-member permissions never grant these connection-wide capabilities.

### Slot defaults and Release details

Beta adds `get_site_branch_freshness` and `list_site_branch_changes` under Pages Read and
`update_site_branch_details` under Pages Write, with Release ownership checks.
Beta `list_pages` accepts `site_branch_id` after verifying that Release belongs
to the project. `list_site_branches` supports `statusGroup: "merged"` with
`limit` and `cursor` for merged history. Change listings return names, IDs,
resource types, locales and contributors for resources touched by a Release;
they are not a diff against main. Follow `pagination.nextCursor` while
`pagination.hasMore` is true, even for short pages. These capabilities remain
unavailable on Stable.

On Stable and Beta, component-slot actions require a verified site page and site-owned
components. `get_slot_default` uses Component properties Read;
`add_to_slot_default` uses Write; `remove_from_slot_default` and `clear_slot`
use Delete. `reset_slot_to_default` requires both Write and Delete because it
replaces overridden content. All mutations also require Instructions Read and
Custom code Write. Slot props, default roots and target element pairs are checked
against the selected component or page. Unknown or incomplete ownership responses
fail closed. Library components absent from the site's component inventory cannot
be verified. Slot-default feature availability is enforced upstream.

## Experimental read-only code mode

`read_webflow_code({projectId, code})` runs a short JavaScript snippet for one
Managed project. Follow the normal `list_projects` → `prepare_project` workflow,
read relevant skills, and discover exact schemas with `get_project_operations`
first. This prototype adds no permissions and cannot use Direct connections.

The sandbox exposes synchronous `read(operationId, params, pageId?)`, which
returns the same response envelope as `read_webflow`, and `print(value)`, which
appends one JSON line to the result's `output` string. Use ordinary loops, not
async/await. There are no imports, timers, network, filesystem or Node globals.
For example, after discovering the collection-list operation:

```js
const response = read('data_cms_tool.get_collection_list', {});
const result = JSON.parse(response.content[0].text).result;
print(result.collections.map(collection => ({id: collection.id, name: collection.name})));
```

Each read uses the existing schema, grant, project and resource ownership checks.
Only catalog-classified reads with project scope are accepted; workspace/account
operations and all writes are excluded. The project cannot be changed by the
snippet. Output is withheld until completion and discarded on failure or a
policy change. Read failures stop the run, even if the snippet tries to catch them.
Normal instruction preparation remains an agent workflow requirement, as with
`read_webflow`; a read-code call is not proof that instructions were read.

Limits: one run per daemon, 30 seconds, 100 reads, 32 KiB source, 20,000 output
bytes, 4 MiB per response and 32 MiB total response bytes. QuickJS has a 32 MiB
heap and 256 KiB stack limit inside a resource-limited worker. Already-dispatched
reads may finish after timeout; no further reads are dispatched, results are
ignored, and the run slot remains occupied until the read drains. No automatic
retries, file exports, persistent scripts or session pooling are implemented.
The response includes call, response-byte, output-byte and elapsed-time statistics.

Use this for pagination and local filtering of large responses. Ordinary
`read_webflow` remains simpler for a single item. Run the synthetic comparison
with `node scripts/benchmark-read-code.mjs`; methodology and measured results are
in [CODE_MODE_BENCHMARK.md](CODE_MODE_BENCHMARK.md).

Code mode is enabled by default. Turn off **Read-only code mode** in Settings to
block new runs and withhold active-run output. Ordinary reads remain available.
Only the owner-authenticated settings interface can change this preference.

Prefer ordinary reads unless code mode is likely to substantially reduce intermediate data returned to the conversation or simplify a known, repetitive workflow. Multiple calls alone are not a reason to use code mode. Consider response size, how much data the answer actually needs, and whether the relevant schemas and fields are already understood. Use upstream filtering where possible. When uncertain, start with a small ordinary read and reassess.

### Live firewall, workspace AEO and Beta Releases

**Live firewall** has separate Read, Write and Delete project permissions. Existing
Enterprise settings grants do not enable it. Read includes suggestions, validation
and previews; Write and Delete affect live traffic immediately. Start with the
current rules, validate and preview the exact change, then use its preview token.
A rule update replaces that whole rule type. Follow Webflow's explicit confirmation
flow for high-risk changes and inspect per-host results after partial failures.

Under **Connection permissions → Workspace actions**, **Workspace AEO** has four
independent Beta switches. All start off and cover the verified workspace,
including disabled sites. Read covers brands, topics and prompts. Write creates
topics and prompts. **Move tracked prompts between topics** moves up to 100 at
once within one brand. **Archive a topic and all its prompts** stops all of those
prompts. Move any you want to keep first. The desktop app asks for confirmation
each time. Webflow cannot reverse archival through MCP.

Workspace Members Delete allows bulk member removal and invitation cancellation
on Stable and Beta. Check each outcome before retrying a partial batch.

Beta Release operations now use `data_releases_read_tool` and
`data_releases_write_tool`. Discover their current operation IDs instead of reusing
old Pages operation IDs. Pages Read/Write/Publish/Delete grants still apply. Merging
into main additionally requires the new, default-off **Release merging → Publish**
grant because a merge can promote CMS, styles and custom code as well as pages. Release CMS reads, creates and updates accept the
Release's `cmsBranchId` as `cms_branch_id`, verified against the project's current
Releases. CMS delete/publish/unpublish still target main and cannot be used for
Release items. Merged history is readable but never authorizes working mutations.

Performance diagnostics on Stable and Beta use Analytics Read and Custom code Read. They report saved script risks,
not measured load times, Lighthouse scores or Core Web Vitals. The optional page
filter is checked against the selected project.

Site audits on Stable and Beta require Analytics Read plus the relevant project access.
Page settings require Pages Read. Accessibility and checkout checks also require
Elements Read. Invalid style checks additionally require Styles Read. Missing
alt text checks require Assets Read. Checks of secondary locales also require
Localization Read. On either channel, changing a localized image requires
Localization Write alongside Elements Write and Custom code Write.

## Backups and Release reviews

In Managed project permissions, search for **backups** or **reviews**. These
switches start off. Backups work on Stable and Beta. Release reviews require Beta.
The switches belong to the project, so they apply to whichever version it uses.

- **View backups and task status** shows the site's backups and tracks backup
  and restore jobs. Creating backups and restoring the site each require this
  permission and a separate switch. Check task status before taking the next step.
- **Restore the entire site** replaces the site and locks it while Webflow
  works. Check the site and backup in the desktop confirmation. Webflow takes a
  backup first. To undo, find `preRestoreBackupId` in the finished task and
  confirm a new restore of that backup.
- **Read reviewer emails and history** also requires Pages Read. It exposes the
  latest review, including reviewer addresses, messages and events. **Request,
  resend or cancel reviews** requires both read permissions. Requests and
  reminders email reviewers. Approval takes place in Webflow.

All changes require Instructions Read and a current project preparation.
Managed restores and topic archival each need a fresh confirmation in the
desktop app. Canceling, waiting a minute or running only the standalone server
leaves the target unchanged. Direct Webflow connections bypass these controls.

## Shared Libraries

In project settings, search for **Libraries** to see Webflow’s two permission labels. **Read Library data** allows workspace catalog, installation and job-status reads. **Share, install and manage Libraries** enables changelog jobs, installation, import, updates, removal, sharing, multi-site pushes and automatic installation on future workspace sites. The selected Webflow authorization, role and plan must also allow the operation.

Both controls start off for existing projects and saved defaults. Only the All standard permissions preset selects library management. For a push, review the installation list and name each destination explicitly. Each destination must be enabled on the same connection, workspace and channel with library management granted. Follow the live Libraries guide to preview changes, confirm with the user, then poll the matching status operation.

Library settings and pushes always use the selected site in Managed mode.
Reading tag style priority requires both Library and Styles read access.
Changing it requires both management and Styles write access too. Supply all
the site's libraries with tag styles exactly once, highest priority first.
