# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and releases use [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.6.2] - 2026-12-31

### SSH startup commands

- Open Hosts → Edit host → Startup. Choose Linux / macOS for `clear`, Windows for `cls`, or Custom for one or more shell commands. Existing commands are preserved. New hosts start with this feature off.
- Each new SSH terminal sends the commands once. Switching tabs, automatic reconnects, file and database connections, and Open terminal here skip them.
- Review new custom commands on production hosts before saving. Commands are stored as plain text. Keep passwords and tokens out of the editor.
- Pressing Enter on an unfinished snippet keeps it in the command bar without opening a production prompt.

### Upgrading from 1.6.0

- Includes the 1.6.1 workspace and session improvements, grouped host list, server notes, certificate reminders, file comparisons, unified transfers, database filters, multi-host monitoring, USB serial recovery and notification shortcuts.

## [1.6.1] - 2026-12-31

### Hosts and workspaces

- New workspaces start with a compact grouped list. Saved view preferences still apply. Machines brings SSH, SFTP, Remote Desktop and database profiles for the same address together. Add notes to a profile or jump back to a running session.
- Switch workspaces without closing the previous workspace's terminals, split panes, file editors or SQL drafts. Choose an accent and hide unused sidebar items in Settings → Appearance.
- Quick connect prioritizes exact names and addresses. When multiple hosts match, choose one before pressing Enter. The command palette favors an open session.
- Production profiles ask for confirmation before a multiline paste, a command from the command bar or a SQL query. Review the destination before approving.

### Files and tools

- Compare text files side by side before synchronizing folders. Filter out unchanged lines or check differences in line endings.
- Track FTP and FTPS alongside SFTP, SCP and host-to-host transfers. Bulk retries skip cancelled jobs. Restart FTP and FTPS jobs from the original connection.
- The database browser remembers filters, sort order and paging for each table during a session.
- Compare several SSH sessions in Monitoring. Add a certificate to the local watchlist to get expiry reminders at 30, 14 and 7 days and alerts when its fingerprint changes.
- Serial recognizes a returning USB adapter by its serial number and offers to reconnect even if its COM port changed. Open the affected tool or transfer from Notifications.

### Fixes

- Close tabs to the right follows the displayed order and leaves pinned and filtered tabs alone.
- Remote Desktop updates connection status in the background. After SSH reconnects, VNC checks the original tab, host and route before allowing a manual reconnect.
- Names stay readable in narrow windows. Machines includes group and tag matches in its result count.
- Changing a certificate target clears the old result. Switching pages keeps unsaved settings. Cancelling a backup clears its password field.

## [1.6.0] - 2026-12-31

### Hosts

- Compact cards give the address and username separate lines. Saved groups appear automatically, with numbered hosts sorted in natural order. Use Saved order to return to your original sequence.
- Collapse groups to keep busy workspaces readable. Search still finds hosts in collapsed groups. Clearing the search restores the groups you had open.
- Open favorite and recent SSH hosts from the shortcuts above the cards. Use View to choose Cards, List or Machines and decide which details and dashboard sections to show.
- Find Projects, Import SSH config and New group in the actions menu beside New host.

### Appearance and navigation

- Preview eight window control styles in Settings → Appearance. Windows remains the default. macOS moves the controls to the left.
- Try Harbor, Orchid, Linen and Glacier in the workspace or terminal. Choose Compact, Comfortable or Spacious spacing independently of the color theme.
- Pin sidebar items and collapse Workspace, Connections and Tools. VEXSSH remembers these choices per workspace.
- The expanded SSH terminal hides its toolbar while you type. Press Ctrl+Shift+K to reach the controls, or pin them to keep them visible.

## [1.5.1] - 2026-12-28

### Fixed

- Transfer history fills the workspace when session tabs are open, including at narrow window sizes. The page opens at the top when navigating back to Transfers.

## [1.5.0] - 2026-12-22

### Network and server tools

- Network Toolkit includes DNS lookup, ping, traceroute and bounded TCP port checks.
- Certificate Manager displays the TLS certificate chain, expiry dates, fingerprints, subject names and verification result.
- API Client sends HTTP requests with custom headers and body, and displays the status, timing, response headers and formatted response.
- Operations lists Docker containers and Kubernetes pods, services and deployments through a connected SSH session. Read logs, describe resources and review supported restart, start or stop actions before running them.
- Run a command on selected connected SSH sessions and inspect each result. Schedule a command or remote archive while VEXSSH and its original SSH session remain open.
- Review SSH jump routes and edit the underlying host profile.
- Browse FTP and FTPS directories, and upload or download individual files using Windows curl. FTPS checks server identity; plain FTP requires explicit acknowledgement.

### Workspace

- Hover over a session tab to preview its connection details. Search a session tree and filter by status.
- Drag saved SSH hosts between groups. Capture current SSH hosts as workspace templates or duplicate saved projects.
- Remap split, command bar and broadcast shortcuts. Insert suggestions from command history.
- View live CPU, memory, disk and connection details for a connected server on Hosts.
- Review connection, transfer and operation notifications during the current app session.
- Compact sidebar uses a two-column icon rail on suitable displays.

## [1.4.2] - 2026-12-22

### Changed

- VEXSSH opens on Hosts after a restart. Saved SSH tabs and their layout are available when you open Terminal, and each tab waits for you to reconnect.
- SSH, local shell, Serial, Remote Desktop, VNC, and database sessions share one tab bar. Drag a tab past a neighboring tab's midpoint to reorder it.

### Fixed

- Duplicate host groups within a workspace are merged without losing their hosts. Creating or renaming a group checks for existing names regardless of case or surrounding spaces.
- Rename or delete a group directly from its heading on Hosts. Deleting a group moves its hosts to Ungrouped.

## [1.4.0] - 2026-12-09

### Connections and workspaces

- Hosts can group saved connections by machine. Projects keep a named launch set in each workspace and open its saved connections through the usual authentication screens.
- Open a local PowerShell, Command Prompt or WSL terminal. The X11 option uses WSL OpenSSH and requires a working X display and an SSH server with X11 forwarding enabled.
- Open a VNC desktop through an active SSH connection. Check DNS resolution and TCP reachability from a saved SSH or RDP profile.
- RDP profiles can share one explicitly selected Windows drive. Redirection is off by default. Windows exposes the entire selected drive to the remote session.

### Terminal and files

- Organize tabs into colored groups, remember host-specific terminal layouts and search output across open SSH terminals.
- In shells that report OSC 133 command boundaries, review commands, exit codes and output, bookmark a command and jump back to it. Reconnected sessions mark the break in scrollback.
- Preview folder synchronization before queueing copies. Set transfer priorities, watch a local file for saves and resume eligible interrupted SFTP transfers when the verified session returns.

### Settings and databases

- Choose Nord, Tokyo Night Storm, Catppuccin Mocha, Catppuccin Latte, Solarized Light or High Contrast. Preview a workspace and set terminal text, cursor and selection colors independently.
- Remap the command palette, quick connect, close and terminal search shortcuts. Choose reduced motion and remember focus mode separately for each tool.
- Share selected profiles in an encrypted pack or a synced folder. Review what to import and choose how to handle conflicting profiles. Each device keeps its own credentials.
- Mark favorite saved database queries. Settings displays formatted release notes and download progress for subsequent updates.

## [1.3.3] - 2026-12-09

### Added

- Check for updates now downloads a newer stable Windows update from GitHub, verifies its signature and schedules it for the next time you close VEXSSH. You can restart to install immediately after saving your work, or cancel a scheduled update.
- Stable releases include a signed Windows update ZIP for offline installation. Installed copies of 1.3.1 and 1.3.2 can use **Choose update package** to upgrade.

## [1.3.2] - 2026-12-09

### Fixed

- When GitHub limits update checks, VEXSSH reads the project's public stable release index and waits before querying the API again. Settings also provides a direct link to GitHub Releases.
- Stable and release-candidate publication can resume a partially uploaded draft and verify each Windows download before publishing.

### Security

- Update the Rust libraries used to read and generate OpenSSH keys and verify update signatures. This resolves the RSA, curve25519-dalek and crypto-bigint advisories reported for the 1.3.1 lockfile.

## [1.3.1] - 2026-12-09

### Added

- Close either side of a terminal split with the × in its header. The other pane expands, both sessions stay open, and a remaining terminal is ready to type in.
- Switch Hosts between cards and a list. Favorite or edit an SSH host directly, or select several hosts to move them to a group, add a tag, or set their environment.
- Rename workspaces, delete a secondary workspace with confirmation, and see the current workspace name in the status bar.
- Jump to a parent folder from the local or remote path bar and preview supported images up to 4 MiB. Retry failed or cancelled transfers together and clear completed items in the current filter.
- Resize the database editor and object browser, inspect and copy individual cells, and search or clear query history for one database profile.
- Search open terminal tabs and keyboard shortcuts. Choose whether right-click pastes or opens a menu in Terminal and Serial. Monitoring now lists mounted filesystems and shows minimum, average and latest samples for its charts.

### Changed

- Large local and SFTP folders render rows as you scroll, including in the terminal's file drawer. Keyboard navigation, selection and drag-and-drop work across the full directory.
- Transfer history shows 24 items per page. Search and filters cover the full history. In narrow windows, direction filters and bulk actions share a menu so more transfers fit on screen.
- Host addresses and environment labels are larger. Menus, dialogs and notifications use consistent spacing and motion across themes and respect reduced-motion preferences.

### Security

- Restrict SSH transport algorithms and match fingerprint approvals to the profile and endpoint.
- Narrow desktop IPC permissions and limit navigation to the local workspace.
- Minimize sensitive content in automatic database history.
- Preserve encrypted credentials when the Windows vault key is missing and validate the backup envelope version before restoring.

### Fixed

- Stop accidental text highlighting in the terminal's Remote files list.

## [1.3.0] - 2026-12-07

### Added

- Remote Desktop tabs with fullscreen, display scaling, clipboard redirection and Ctrl+Alt+Del.
- Unified Hosts, OpenSSH import, terminal tab pinning, and environment and tag filters.
- SSH broadcast, timestamped logs, scrollback export, agent forwarding, and saved port forwards.
- Remote ZIP and TAR.GZ operations, network throughput, and a sortable process list.
- Database autocomplete, formatting, query history, EXPLAIN, and CSV/JSON results export.

### Changed

- Include saved layouts, folder pairs and queries in configuration backups. Added interface density, accent colors and an on-demand update check.

## [1.1.0] - 2026-11-26

### Added

- Copy files and folders between two connected SSH hosts. The queue shows both endpoints and the app streams the data locally.

## [1.0.0-rc.12] - 2026-11-26

### Fixed

- Aligned host cards, search and recent transfers across window sizes.
- Show SSH host and latency only for an active connection.

## [1.0.0-rc.11] - 2026-11-26

### Added

- Record serial output with UTC timestamps and set separate upload and download limits for SFTP.

## [1.0.0-rc.10] - 2026-11-26

### Added

- Six workspace themes and fullscreen for SSH, SFTP, Serial and databases.
- Show newly connected COM ports and adapter details from Windows.

## [1.0.0-rc.9] - 2026-11-26

### Added

- Five terminal palettes, offline fonts and configurable terminal text color.
- Drop files or folders onto the remote SFTP path field.

## [1.0.0-rc.8] - 2026-11-25

### Changed

- Renamed the app to VEXSSH and preserved profiles and credentials across Windows upgrades from RC7.

### Fixed

- Reveal the window after the workspace is ready to eliminate the startup flash.

## [1.0.0-rc.7] - 2026-11-25

### Fixed

- Restored terminal colors, monospace alignment and fullscreen terminal rendering.

[Unreleased]: https://github.com/FishyBite/VEXSSH/compare/v1.6.2...HEAD
[1.6.2]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.6.2
[1.6.1]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.6.1
[1.6.0]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.6.0
[1.5.1]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.5.1
[1.5.0]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.5.0
[1.4.2]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.4.2
[1.4.0]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.4.0
[1.3.3]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.3.3
[1.3.2]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.3.2
[1.3.1]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.3.1
[1.3.0]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.3.0
[1.1.0]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.1.0
[1.0.0-rc.12]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.12
[1.0.0-rc.11]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.11
[1.0.0-rc.10]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.10
[1.0.0-rc.9]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.9
[1.0.0-rc.8]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.8
[1.0.0-rc.7]: https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.7
