# MCP Router

**Connect multiple Webflow workspaces to your AI tools.**

A local desktop app for macOS and Windows by [Kvalifik](https://kvalifik.dk).
Give your AI tools access to projects across multiple Webflow workspaces at the
same time through one MCP connection, with access controls for each project.

## What it makes easier

- **Connect multiple workspaces at once.** Use projects across your Webflow workspaces through one MCP connection.
- **Set permissions per project.** Give projects different access levels, even within the same workspace.
- **Change permissions in seconds.** Adjust access without reauthorizing, within your existing Webflow grant.
- **See what the router is doing.** Click the header graph in either window to open Activity. See totals by connection and project over the last 1, 5, or 15 minutes, select a bar to inspect a burst, or scroll down for your weekly rhythm.
- **Open the site or Designer directly.** Jump from a project in the app to its website or Webflow Designer.
- **Switch between Stable and Beta quickly.** Choose which MCP version a project uses once you’ve authorized both.
- **Connect US and EU workspaces.** Add a connection for each Webflow hosting region and use both side by side.
- **Connect your AI apps with one click.** Set up the connection for Codex, Claude Desktop, Claude Code, Cursor, VS Code, Gemini CLI, or Antigravity, then follow the app’s restart or reload instructions.
- **Run it locally, for free.** No Kvalifik account, subscription, paid tiers, or feature limits.

MCP Router is independent software. It is not affiliated with, endorsed by,
sponsored by, or approved by Webflow, OpenAI, Anthropic, or the other services
it connects to. Product names identify compatible services only.

<img src="docs/images/project-overview.png" width="720" alt="MCP Router showing live activity, fictional connections, pinned projects, Beta labels, and per-project access presets">

*Manage connections and project access in one place. All project and connection
names in these screenshots are fictional demo data.*

## Install on macOS

Choose **mac-arm64** for Apple Silicon (M1 or later), or **mac-x64** for Intel Mac.

1. Open the [GitHub Releases page](https://github.com/Kvalifik/mcp-router/releases) and download the latest
   `MCP-Router-…-mac-arm64.zip` or `MCP-Router-…-mac-x64.zip`. Choose the app ZIP, not GitHub’s “Source code” ZIP.
2. Extract the ZIP and open **MCP Router.app**. Choose **Move to Applications**
   when prompted; the app moves and restarts before setup. You can also drag it
   into **Applications** yourself. **Not Now** continues from its current location
   and asks again on the next launch, unless you check **Don’t ask again**.
   If MCP Router is already running, choose **MCP Router → Quit** in that copy,
   reopen the download, then choose **Replace and Relaunch**. This keeps your connections and settings.
3. Open MCP Router. Check the release notes for signing status. Developer ID releases are signed and notarized.
   For older or ad-hoc builds, if macOS blocks it, first attempt to open it, then go to
   **System Settings → Privacy & Security → Open Anyway** and confirm opening
   the app. Only do this for a download you trust; don’t disable Gatekeeper.
   Managed company Macs may require IT approval. If macOS says the app is damaged,
   download a fresh copy and report the release version if it persists.
4. Choose **Add connection**, authorize Webflow, then enable the projects and
   permissions you want to use. New projects start disabled.
5. Use the setup prompt to choose the AI app that will use your projects.
   For Claude Desktop, choose **Set up Claude Desktop**, then quit and reopen Claude.
   You can find setup and restart instructions again under **Apps**.

Signed Mac builds with updater support download new signed releases in the background.
In the header banner, choose **Update** to restart and install, or **Skip Version** to wait. Older versions need one
manual installation of an updater-enabled build. See [update behavior](docs/USAGE.md#checking-for-updates).

## Install on Windows

1. Download `MCP-Router-…-windows-x64.zip` from the GitHub Releases page when available.
2. Extract the entire ZIP into a permanent folder, such as `%LOCALAPPDATA%\Programs\MCP Router`.
3. Run **MCP Router.exe**. Keep its supporting files and `resources` folder together.
   This build is unsigned; Windows may display an unknown-publisher warning.
4. Add a connection, authorize Webflow, enable your projects, then connect your AI apps.

Windows support is new and should be smoke-tested before broad distribution. App discovery
covers common per-user and system installations; ChatGPT/Codex detection includes Microsoft Store installations with a bundled
CLI, standalone native CLI installations, and npm CLI installations. For custom installation locations, use the copied MCP configuration.
Quit through the MCP Router menu before replacing the app folder during updates.

### Updating

Signed Mac builds notify you when a download is ready and install it when you
choose **Update**. Windows and ad-hoc Mac builds offer **Download** for manual installation. **Skip Version** hides that release;
**Settings → Check for updates** lets you reconsider it. Later releases still appear.

Update checks use public releases from `Kvalifik/mcp-router`.

## Status

Build targets are macOS on Apple Silicon and Intel, and Windows x64. Windows builds are unsigned;
Mac builds support Developer ID signing and notarization; credential-free builds remain ad-hoc signed. Release notes identify which mode was used. See [SECURITY.md](SECURITY.md) for the security model and
known limitations.

## Build and run

Requires Node.js 22 or later and npm. Build Mac releases on macOS and Windows releases on Windows.

```sh
npm ci
npm run build:ui
npm run desktop
```

Run `npm test` for the automated suite and `npm run build:mac` to create
`dist/MCP Router-darwin-arm64/MCP Router.app`.

For Intel Mac, run `BUILD_ARCH=x64 npm run build:desktop`.
For Windows, use PowerShell:

```powershell
$env:BUILD_PLATFORM = "win32"
$env:BUILD_ARCH = "x64"
npm run build:desktop
python scripts/package-release.py
```

On Mac, run `BUILD_ARCH=arm64 python3 scripts/package-release.py` (or `x64`) after building
to validate and create the release ZIP. The release workflow builds all three targets,
runs tests on each host, and combines their checksums before creating an optional draft.

The app stores desktop state in
`~/Library/Application Support/MCPRouter/router/` on Mac and
`%APPDATA%\MCPRouter\router\` on Windows. Existing desktop state is moved automatically from the former directory on
first launch. The bundle identifier is `dk.kvalifik.mcp-router`; AI clients
use `mcp_router_for_webflow`. Legacy client entries are migrated with settings preserved. Running `npm start` directly uses `.local/`
unless `ROUTER_DATA_DIR` is set. Do not run two instances on port 43127.

The desktop app signs into its local dashboard automatically. For `npm start`
browser access, open the single-use URL in `dashboard-login.txt` inside the
state directory. It expires after ten minutes; restart to generate a new link.
Treat that file as private. Direct unauthenticated dashboard requests are denied.

## Set up

1. Open the app and choose **Add connection**.
   Review how authorization and router permissions work, then choose **Continue to Webflow**.
2. Authorize the intended sites/workspaces with your own Webflow account.
3. Review permissions and enable the projects you want your AI client to access.
4. Use the setup prompt or choose your client under **Apps**, then follow that app’s instructions.

A checkmark in **Apps** means the router verified the app’s saved configuration.
Open its submenu to see its restart, reload, or trust instructions and the
**Reconnect** action. The **ChatGPT/Codex** entry configures a detected local
Codex MCP client; it does not add a connector to the ChatGPT website.

You can authorize fewer projects or permissions. Router permissions only limit
access already granted by Webflow; the router cannot inspect the full Webflow
permission grant. Permission toggles stay editable; agents receive specific access
feedback and can request a browser link for reauthorization when needed.
Review authorized projects under **More options → MCP version**.

Moving the installed app changes the executable path. Reconnect each client
after moving or renaming its bundle. Other registrations, project overrides,
and client-specific restrictions remain relevant.

## Permissions and limitations

<img src="docs/images/project-permissions.png" width="720" alt="Project settings showing separate read, write, delete, and publish permissions for a fictional project">

*Choose a permission preset or control individual actions for each project.*

In the default **Managed** mode, router permissions apply only to calls passing
through MCP Router. They do not
reduce permissions in Webflow itself or in separate integrations. The app
cannot prevent the same OS user or an agent with local filesystem access from
changing its code or stored settings.

New projects are disabled but initially have all known permissions selected;
review the defaults before enabling them. AI name searches can discover disabled
project names by default, without accessing their content. Turn this off in
**Settings → Let AI discover disabled project names**. Disabled connections
remain hidden. **No publishing** blocks explicit
publish/unpublish operations. Some writes can affect live settings without a
publish call. A sent write cannot be rolled back by disabling the project.

For an optional compatibility fallback, choose a connection’s **More options →
Access mode → Direct Webflow**. Direct uses live upstream tools and Webflow’s
authorization scope; **project permissions and switches do not apply**, and neither
do the settings under **Connection permissions**. It may reach other projects
or workspaces. Saved settings return when switching back to Managed. Turning off
the connection blocks access. See [connection access modes](docs/USAGE.md#connection-access-modes).

Each user needs their own provider authorization. OAuth scopes, account roles,
plan limits, and Designer session requirements still apply. Stable and Beta
have separate grants; missing Beta access does not fall back to Stable.

Read the [usage guide](docs/USAGE.md), [privacy notice](PRIVACY.md),
[security policy](SECURITY.md), and [usage terms](TERMS.md).

## Warranty and liability

MCP Router is provided “as is,” without warranties. Kvalifik is not liable for
losses arising from its use, including lost revenue, business interruption, or
lost data. Review permissions carefully and keep backups before using it on
live projects. See the [usage terms](TERMS.md) and [license](LICENSE).

## License

Source-available under the [MCP Router Source-Available License 1.1](LICENSE).
Business use and paid client work are allowed. You may modify the app and
redistribute meaningfully changed versions for free (see LICENSE section 4a for exceptions). Selling the router, charging for access, and offering
its core functionality as a paid service require separate permission.

This is a custom source-available license, not an OSI-approved open-source
license. The full license controls; see [licensing notes](docs/LICENSING.md).
Third-party components retain their own licenses.

## Contributing and support

See [CONTRIBUTING.md](CONTRIBUTING.md). Contact [Kvalifik ApS](https://kvalifik.dk) at
[contact@kvalifik.dk](mailto:contact@kvalifik.dk). Please report security issues
privately rather than attaching credentials or client data to GitHub issues.

[Third-party notices](THIRD_PARTY_NOTICES.md) · [Branding](BRANDING.md)
