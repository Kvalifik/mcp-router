# Changelog

## 0.13.0-rc.1 — EU workspaces and more on Stable

Connect Webflow workspaces hosted in the EU, and use backups, site audits and more without switching to Beta.

### What’s new

- **EU-hosted workspaces.** Choose **EU (eu.webflow.com)** when adding a connection. US and EU connections work side by side. Webflow does not offer Analyze, Optimize or AEO for EU workspaces.
- **Backups and restore on Stable.** View and create backups or restore an entire site. The switches start off, and the desktop app asks before each restore. Projects where you already turned them on for Beta can now use them on Stable too.
- **Site audits on Stable.** Check accessibility, missing alt text, page settings, checkout fields and invalid styles.
- **More Stable tools.** Edit component slot defaults, import an image from a public URL, list page folders, list workspaces and create standalone Cloud apps, each with its existing permission.
- **Ready for Webflow’s tool changes.** Sites, pages, forms and publishing use Webflow’s replacement tools on Stable, with the same permissions as before.

If you go back to an earlier version, delete any EU connections first.

## 0.12.2 — More reliable startup and new Webflow controls

MCP Router can recover automatically when an old lock file would otherwise prevent it from opening.

### What’s new

- **More reliable startup.** After a crash or restart, you can reopen the app without renaming files. If startup still fails, the message explains what to check.
- **Webflow compatibility.** Site, branch and CMS publishing work with Webflow’s updated Beta tools. Both channels support localized images and library style ordering. Beta adds checks for accessibility, missing alt text, page settings, checkout fields and invalid styles.
- **Optional Beta permissions.** In Managed mode, enable backups, site restores and Release reviews per project. Review requests and reminders send email. Workspace permissions separately control moving prompts and archiving topics. All seven switches start off. The desktop app asks before replacing an entire site or archiving a topic and all its prompts.
- **Workspace membership.** Stable now supports removing multiple members and canceling invitations at once for workspaces where you already allow member removal.
- **Security updates.** This release includes two dependency fixes, including one for Windows.

## 0.12.1 — Restore Beta project access

MCP Router can verify your existing Webflow Beta connection again.

### What’s new

- **Beta access checks.** Projects affected by the site-list change can return to Ready with their existing authorization. Choose **Retry check** to refresh immediately.
- **Beta pages and sites.** Page reads and edits, site publishing, and Release task status checks use Webflow’s updated tools with your existing project permissions.
- **Stable performance diagnostics.** Projects with Analytics Read and Custom code Read can check hosted pages for script issues on either channel.

## 0.12.0 — Router Activity and Shared Libraries

See how your AI tools use Webflow and choose which projects can manage shared libraries.

### What’s new

- **Router Activity.** Open the activity graph in the toolbar to see recent calls, explore project traffic, and review weekly usage.
- **Shared Libraries.** Choose **Read Library data** or **Share, install and manage Libraries** per project. Management can remove or publish a library, push updates to other enabled sites with management access, and configure installation on future workspace sites. Existing projects and saved defaults start with both permissions off.
- **First-app setup.** When you enable your first project, choose an installed AI app or copy its setup instructions. The Apps menu shows how many detected apps are configured and how to finish setup.

## 0.11.3 — Recognize MCP Router in your AI tools

MCP Router is easier to spot in AI activity, adds one-click Antigravity setup, and supports more Webflow actions.

### What’s new

- **Recognize router calls.** Codex, T3 Code and compatible clients can show the router’s menu-bar icon on light or dark backgrounds, with room for rounded corners.
- **Connect Antigravity with one click.** Choose **Apps → Antigravity**, then refresh the MCP server list in Antigravity. Setup also works when an app has created an empty settings file.
- **Messages stay in view.** Save confirmations and other messages now appear beneath the header, or inside the open dialog, instead of floating over your work.
- **Publish campaigns when you allow it.** A new **Campaigns → Publish** permission lets agents publish or unpublish campaign landing pages and page variations. It starts off for your existing projects and saved defaults, and it also needs Pages Publish and Custom code Write.
- **robots.txt and redirect edits work again.** Agents use Webflow's updated robots.txt rules and can change one side of a 301 redirect at a time.
- **Beta Forms, AEO and Recommendations work again.** Webflow split these tools on Beta. Your existing permissions keep working without changes.
- **More on Beta.** Agents can import an image from a public URL into the asset library and delete a page from an open Release, each under your existing Assets and Pages permissions.
- **Reliability updates.** The app's build tools and configuration library are up to date.

## 0.11.3-rc.3 — Icon spacing in AI tools

### What’s new

- The router icon has a transparent margin so its corners stay visible in rounded activity rows.

## 0.11.3-rc.2 — Bolder router icon

### What’s new

- AI tools now show the heavier menu-bar mark so the router is easier to recognize at small sizes in both light and dark themes.

## 0.11.3-rc.1 — Router icons in AI tools

### What’s new

- T3 Code and compatible MCP clients can show the MCP Router mark in light and dark themes.

## 0.11.2 — Connect Antigravity and publish campaigns

MCP Router now connects to Antigravity and keeps up with Webflow's latest MCP changes.

### What’s new

- **Connect Antigravity with one click.** Choose **Apps → Antigravity**, then refresh the MCP server list in Antigravity. Setup also works when an app has created an empty settings file.
- **Messages stay in view.** Save confirmations and other messages now appear beneath the header, or inside the open dialog, instead of floating over your work.
- **Publish campaigns when you allow it.** A new **Campaigns → Publish** permission lets agents publish or unpublish campaign landing pages and page variations. It starts off for your existing projects and saved defaults, and it also needs Pages Publish and Custom code Write.
- **robots.txt and redirect edits work again.** Agents use Webflow's updated robots.txt rules and can change one side of a 301 redirect at a time.
- **Beta Forms, AEO and Recommendations work again.** Webflow split these tools on Beta. Your existing permissions keep working without changes.
- **More on Beta.** Agents can import an image from a public URL into the asset library and delete a page from an open Release, each under your existing Assets and Pages permissions.
- **Reliability updates.** The app's build tools and configuration library are up to date.

## 0.11.1 — Choose when to update

MCP Router keeps your connection switches within reach and lets you choose when to restart for an update.

### What’s new

- **See what changed.** A compact banner slides in below the app title. Select the version number to read its release notes. The banner respects Reduce Motion.
- **Update on your schedule.** Signed Mac builds download updates in the background. Choose **Update** to restart and install, or **Skip Version** to silence that release. A manual check offers it again, and newer releases still appear automatically.
- **Find your new connection.** The router brings its row into view and shows authorization progress there, so you can reach its switch as soon as setup finishes.
- **Move from a candidate to stable.** Release candidates can discover the final stable version through **Settings → Check for updates**.

## 0.11.1-rc.2 — Choose when to install updates

This prerelease lets you test the new Mac update flow before the next stable release.

### What’s new

- **Install when ready.** Signed Mac builds download the next update in the background. Choose **Restart to update** to install it. Quitting normally keeps your current version.
- **Skip a release.** Choose **Skip this version** to dismiss that update across restarts. **Settings → Check for updates** can offer it again. Later versions still appear automatically.
- **Test release candidates.** Candidate installations can find later candidates and the final stable release. Stable installations continue to receive stable releases.

## 0.11.0 — Reliable connections and expanded Webflow tools

Keep connections ready for longer and use more Webflow capabilities with explicit access controls.

### What’s new

- **More reliable connections:** refresh tokens ahead of expiry and recover from temporary refresh failures without unnecessary reauthorization prompts.
- **Live firewall controls:** inspect, preview and manage Webflow firewall rules with separate permissions. Changes can affect live visitors immediately.
- **More Webflow Beta tools:** manage workspace AEO topics and tracked prompts, inspect script performance risks, and remove workspace members or invitations in bulk. Workspace permissions apply across all its sites.
- **Updated Beta Releases:** work with Release history, staging, merging and branch CMS content through the current Webflow tools.
- **Better Mac installation:** version-aware app replacement helps keep the intended version in Applications.
- **Security and compatibility updates:** refreshed Webflow schemas and reviewed runtime and packaging dependencies.

New firewall, Release merging and workspace AEO permissions start off. Enable only the access you intend to grant; existing project settings are preserved.

## 0.10.0 — Read-only code mode

- Add sandboxed read-only JavaScript for filtering and summarizing Webflow data, while preserving project permissions and resource ownership checks.
- Enable code mode by default with an owner-controlled **Read-only code mode** switch in Settings. Disabling it blocks new runs and invalidates active results.
- Guide agents to prefer ordinary reads unless code mode offers a meaningful benefit; repeated calls alone are not a reason to use it.
- Add packaged code-mode smoke checks on both Mac architectures and Windows.

## 0.9.1 — Refreshed app branding

MCP Router has a refreshed look with a new purple app icon and clearer menu-bar symbols.

### What’s new

- **New app icon:** updated purple artwork across macOS and Windows.
- **Clearer menu-bar icons:** stronger outlines and spacing make the normal, warning and update indicators easier to read.
- **Updated Kvalifik wordmark:** simplified branding in the app header and About panel.
- **Webflow Beta Release history:** inspect changes in active or merged Releases, with project ownership checks.

## 0.9.0 — Startup preferences and explicit Direct Webflow access

MCP Router can now launch when you sign in, and you can choose how each connection works with Webflow.

### What’s new

- **Launch at startup:** enable it in Settings on macOS or Windows.
- **Direct Webflow mode:** use Webflow’s tools directly with a connection’s selected Stable or Beta authorization. Managed remains the default. Direct mode bypasses MCP Router’s project and permission restrictions; your saved Managed settings are retained when you switch back.
- **Resync disabled connections:** refresh a connection’s project list without enabling AI access.
- **More Webflow Beta support:** work with component slot defaults, reset or clear slots, check Release freshness, and update Release details.
- **Quick feedback:** open the repository or report an issue from Settings and About.
- **Security updates:** updated Electron and dependencies with security and reliability fixes.

## 0.8.12 — Reliable reconnects, Optimize guidance and release cleanup

- Preserve verified readiness during OAuth token refresh, retry pending or failed access checks despite recent inventory, and shorten failed-sync retry delays to one minute initially and 15 minutes maximum.
- Refresh five Optimize action descriptions on Stable and Beta to explain current versus historical goals.
- Correct the usage guide: all eight Optimize read actions are available under the separate Optimize Read permission, with site and experiment ownership checks.
- Add regression coverage for paginated experiment ownership, filtering of final discovery responses, separate read grants and permission revocation.
- Add safe distribution cleanup after successful packaging and a `npm run clean:dist` command; preserve current/newer builds, backups and unknown files, and keep checksums readable across platforms.

Compatibility: fresh complete captures of 37 Stable and 39 Beta tools show no
missing or unclassified actions. The only accepted schema difference remains the
reviewed CMS fieldData correction. Utility tools and owner-only site inventory
remain excluded by design. No permissions, grants or request constraints change.

## 0.8.11 — Complete reviewed Webflow capabilities

- Add GSAP interactions, Cloud Apps, Campaigns, Optimize and site/member access tools on Stable and Beta.
- Add separate default-off workspace-member and account-wide Beta grants for workspace discovery and standalone app creation, including access/folder controls. Preserve all existing saved grants.
- Add Beta AEO recommendation settings writes and refresh five Modal element/link schemas on both channels.
- Verify site, app, campaign, interaction, member and Optimize ownership before dispatch; filter broader discovery responses to approved scope unless account-wide access is explicitly granted.
- Close screenshot capture sessions gracefully and document the required desktop launch environment.
- Require recommendations and an explicit coverage report during release review; reject stale or source-mismatched reports in release builds.

Compatibility: 37 Stable and 39 Beta tools reviewed from complete authorized captures.
No missing classified actions or unexpected schema differences; the existing CMS
fieldData export correction remains intentional. Utility tools and owner-only site
inventory remain excluded from agent execution. New writes have synthetic permission
and ownership coverage; no customer resources were mutated for release testing.


## 0.8.10 — Reliable preparation and clearer Mac setup

- Load enabled project rules and a skill index during preparation; fetch relevant skill bodies on demand instead of downloading every skill.
- Retry explicitly transient preparation reads once and report safe failure stages without exposing provider payloads. Writes remain non-retrying.
- Offer to move downloaded Mac apps into Applications before setup, with an option to remember the user's preference.
- Show a menu-bar indicator when a signed update is ready to install, while preserving access-warning priority.
- Require a documented Stable/Beta Webflow MCP compatibility review before releases and provide a read-only catalog comparison command.
- Update Lucide and Vite and refresh third-party notices.
- Update the pinned GitHub checkout action to 7.0.1.
- Migrate to Zod 4 with explicit string keys for Webflow operation parameters.
- Update Electron, the MCP SDK, AJV, TOML parsing and the Mac signing helper with security hardening and compatibility fixes.

Compatibility review: refresh shared CMS, component, popover and element schemas;
add five Analyze reports on Stable and Beta under Analytics → Read, with channel and
project ownership checks. Correct the CMS creation schema export so custom fields
remain accepted inside fieldData. Live Stable verification confirmed custom-field
roundtrip and cleanup using the legacy creation format; the new format has
synthetic coverage. Include experimental Beta Releases support for accounts with
Webflow beta access, using separate Pages read/write/publish/delete permissions
and project ownership checks. Releases have synthetic coverage only; live
validation remains pending access to an eligible project.

Add site-scoped AEO reports and prompt history on Stable and Beta, and read-only
AEO recommendations on Beta, under Analytics → Read. Upstream entitlement gates
still apply. Optimize, Cloud Apps, Campaigns, Interactions, Members, workspace
operations and recommendation settings writes remain outside this release.

## 0.8.9 — OAuth security and dependency maintenance

- Update the MCP SDK to bind saved OAuth credentials to their authorization server, while preserving Webflow-only requests and separate Stable/Beta grants.
- Update UI dependencies with fixes for focus and interaction in nested dialogs and popovers.
- Refresh build dependencies and third-party license notices.
- Validate packaged app startup and bundle integrity across Apple Silicon, Intel Mac, and Windows before merging dependency updates.

## 0.8.8 — Signed Mac releases and automatic updates

- Sign and notarize Mac releases with Developer ID and verify the delivered ZIP.
- Download signed Mac updates in the background and install on quit or with Restart to update.
- Publish update feeds for Apple Silicon and Intel Macs; retain manual downloads on Windows.
- Existing installations need one manual installation of this signed version to enable future automatic updates.

## 0.8.7 — Faster discovery and clearer access recovery

- Advertise MCP tools immediately and fetch Webflow guidance on demand for the selected project.
- Give agents specific Router permission errors and safe recovery guidance without exposing provider payloads.
- Provide short-lived, single-use reauthorization links while keeping Stable and Beta grants separate.
- Keep permission toggles and presets editable when upstream authorization is missing.
- Support current macOS ChatGPT/Codex CLI locations and open the releases page from update notifications.
- Align connection and project status badges, refresh screenshots, and expand recovery checks and documentation.

## 0.8.6 — Menu bar access in fullscreen

- Allow the macOS menu bar window to open while another app is fullscreen.

## 0.8.5 — Clearer access warnings

- Keep healthy views quiet and show compact warning badges on affected connections and projects.
- Explain access issues on hover or keyboard focus, with scoped recovery actions when opened.
- Show ready-versus-enabled counts in the menu bar tooltip only when access needs attention, and add a warning variant of the menu bar icon.
- Use shared readiness checks across the dashboard and menu bar while preserving separate Stable and Beta grants.
- Add interaction checks for keyboard navigation, filtered projects, pending checks, and recovery; refresh screenshots and documentation.

## 0.8.4 — Smoother interface and connection testing

- Animate changing text, icons, project filtering and ordering, expanding sections, scrollbars, and popups while respecting reduced-motion preferences.
- Keep long project names within their rows and refine compact-window dialogs and controls.
- Allow owner connection tests for disabled projects without enabling AI access, with clearer test feedback.
- Let AI name searches discover disabled project names, with a setting to disable discovery; project content remains inaccessible until enabled.
- Refresh demo coverage, documentation, screenshots, and third-party notices.

## 0.8.3 — Clearer permissions and compact controls

- Add icons to permission presets and a Read & write preset that excludes Delete and Publish.
- Show compact permission and Beta indicators with tooltips and shortcuts to project settings.
- Align compact controls, retain publisher branding, and share button feedback with the connection chevron.
- Move Sync projects into the connection menu and rename Connection access to Reconnect Webflow.
- Improve singular project and connection labels and remove redundant disabled-project helper text.
- Add an interactive, isolated demo with native menus and in-memory changes that reset on exit.

## 0.8.2 — Animated project ordering

- Animate projects sliding into place when enabling, disabling, pinning, or renaming changes their order.
- Respect reduced-motion preferences and preserve the existing project sorting rules.

## 0.8.1 — Reconnect disabled connections

- Allow Stable and Beta authorization and reconnection while a connection is turned off.
- Refresh the authorized project inventory without enabling AI access or background sync.
- Keep owner authorization active when a connection is switched off during the browser flow.

## 0.8.0 — Menu bar access and clearer controls

- Add a macOS menu bar panel with optional project and connection counts, updated when saved state changes. The default shows the app icon and project count.
- Use native desktop menus with icons and submenus that can extend beyond the window.
- Add a compact project layout and full-space permission editing in the menu bar panel.
- Clarify Stable and Beta connection access, with explicit authorization and reconnect actions.
- Show AI-app setup status with checkmarks and warnings, plus separate setup and reconnect actions.
- Refine project links, toolbar controls, Beta labels, and connection-test loading feedback.
- Keep available-update notifications visible until dismissed.

## 0.7.8 — Stable pinned project order

- Keep pinned projects in alphabetical order when turned on or off.

## 0.7.7 — Live Webflow guidance and connection improvements

- Forward Webflow's live server instructions and tool descriptions to AI clients, scoped to enabled projects and their selected Stable or Beta grants.
- Expose current Webflow guidance, project rules and skills through MCP tools and project resources while retaining reviewed operation schemas and permission checks.
- Prompt for a connection name after its first successful project discovery.
- Clarify MCP version selection and show the current default in project settings.
- Keep successful AI-app connection feedback visible until the next hover or keyboard focus.
- Explain update-check failures with safe connection, timeout and rate-limit messages.
- Refresh the project overview and permissions screenshots.

## 0.7.6 — Mac installation fix

- Ad-hoc sign completed Apple Silicon and Intel Mac bundles to fix invalid signatures that could produce the macOS “app is damaged” warning.
- Verify Mac signatures during builds and again after extracting release ZIPs.
- Clarify installation approval for Mac builds without an Apple Developer ID or notarization.

## 0.7.5 — Windows and Intel Mac support

- Prevent blank Windows startup windows by keeping permission checks asynchronous.
- Improve project access management, permission availability, and Stable/Beta grant handling.
- Detect Microsoft Store ChatGPT/Codex and preserve existing TOML settings when connecting.

- Add Intel Mac and Windows x64 release targets alongside Apple Silicon.
- Integrate native Windows window controls into a single app header.
- Use authenticated named pipes and protected state-directory permissions on Windows.
- Detect common Windows AI client installations and safely launch npm-installed Codex.
- Test all supported hosts in CI and smoke-test packaged runtimes before releasing.

Changes are listed newest first.

## 0.7.4 — Update notifications

- Check public GitHub releases on startup, every six hours and on demand.
- Offer a release-page download button for newer stable versions.
- Add macOS installation and manual-update instructions to the README.

## 0.7.3 — Consistent naming

- Move desktop data to `MCPRouter` with automatic migration.
- Rename the macOS bundle and icon assets to MCP Router identifiers.
- Rename AI-client registration to `mcp_router_for_webflow`, preserving settings.

## 0.7.2 — Security hardening

- Require an owner session for local dashboard access.
- Add private, expiring one-use developer browser login.
- Restore private vault/key permissions and safely reject malformed URLs.
- Restrict packaged contents to runtime assets and required notices.

## 0.7.1 — [Kvalifik](https://kvalifik.dk) branding and license viewer

- Add the [Kvalifik](https://kvalifik.dk) wordmark and website link to the header and About panel.
- Add About to Settings and the native app menu.
- Add a local, read-only third-party license viewer covering app dependencies, Electron, and Chromium.
- Support local SVG assets with the correct content type.

## 0.7.0 — GitHub release preparation

- Rename the app to MCP Router, with [Kvalifik ApS](https://kvalifik.dk) as publisher.
- Add licensing, privacy, usage, security, contribution, and branding documents.
- Replace unverified third-party integration logos with neutral icons.
- Retain legacy state paths and registration keys for compatibility.
- Exclude private development material and credentials from source/release artifacts.
- Include third-party and runtime license notices in packaged apps.
