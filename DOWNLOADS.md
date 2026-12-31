# VEXSSH downloads

[Open GitHub Releases](https://github.com/FishyBite/VEXSSH/releases#user-content-vexssh-versions) for Windows downloads and release notes.

Choose **Installer** to install or update VEXSSH on Windows x64. Choose **Portable** to run it directly with WebView2 already installed. Versions marked `rc` are release candidates.

## 1.6.2 · Latest download

31 December 2026

**SSH startup commands**

- Open Hosts → Edit host → Startup. Choose Linux / macOS for `clear`, Windows for `cls`, or Custom for one or more shell commands. Existing commands are preserved. New hosts start with this feature off.
- Each new SSH terminal sends the commands once. Switching tabs, automatic reconnects, file and database connections, and Open terminal here skip them.
- Review new custom commands on production hosts before saving. Commands are stored as plain text. Keep passwords and tokens out of the editor.
- Pressing Enter on an unfinished snippet keeps it in the command bar without opening a production prompt.

**Upgrading from 1.6.0**

- Includes the 1.6.1 workspace and session improvements, grouped host list, server notes, certificate reminders, file comparisons, unified transfers, database filters, multi-host monitoring, USB serial recovery and notification shortcuts.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.2/VEXSSH-1.6.2-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.2/VEXSSH-1.6.2-Windows-x64-Portable.exe) · [Signed update](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.2/VEXSSH-1.6.2-Windows-x64-Update.zip) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.2/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.6.2)

## 1.6.1

31 December 2026

**Hosts and workspaces**

- New workspaces start with a compact grouped list. Saved view preferences still apply. Machines brings SSH, SFTP, Remote Desktop and database profiles for the same address together. Add notes to a profile or jump back to a running session.
- Switch workspaces without closing the previous workspace's terminals, split panes, file editors or SQL drafts. Choose an accent and hide unused sidebar items in Settings → Appearance.
- Quick connect prioritizes exact names and addresses. When multiple hosts match, choose one before pressing Enter. The command palette favors an open session.
- Production profiles ask for confirmation before a multiline paste, a command from the command bar or a SQL query. Review the destination before approving.

**Files and tools**

- Compare text files side by side before synchronizing folders. Filter out unchanged lines or check differences in line endings.
- Track FTP and FTPS alongside SFTP, SCP and host-to-host transfers. Bulk retries skip cancelled jobs. Restart FTP and FTPS jobs from the original connection.
- The database browser remembers filters, sort order and paging for each table during a session.
- Compare several SSH sessions in Monitoring. Add a certificate to the local watchlist to get expiry reminders at 30, 14 and 7 days and alerts when its fingerprint changes.
- Serial recognizes a returning USB adapter by its serial number and offers to reconnect even if its COM port changed. Open the affected tool or transfer from Notifications.

**Fixes**

- Close tabs to the right follows the displayed order and leaves pinned and filtered tabs alone.
- Remote Desktop updates connection status in the background. After SSH reconnects, VNC checks the original tab, host and route before allowing a manual reconnect.
- Names stay readable in narrow windows. Machines includes group and tag matches in its result count.
- Changing a certificate target clears the old result. Switching pages keeps unsaved settings. Cancelling a backup clears its password field.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.1/VEXSSH-1.6.1-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.1/VEXSSH-1.6.1-Windows-x64-Portable.exe) · [Signed update](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.1/VEXSSH-1.6.1-Windows-x64-Update.zip) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.1/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.6.1)

## 1.6.0

31 December 2026

**Hosts**

- Compact cards give the address and username separate lines. Saved groups appear automatically, with numbered hosts sorted in natural order. Use Saved order to return to your original sequence.
- Collapse groups to keep busy workspaces readable. Search still finds hosts in collapsed groups. Clearing the search restores the groups you had open.
- Open favorite and recent SSH hosts from the shortcuts above the cards. Use View to choose Cards, List or Machines and decide which details and dashboard sections to show.
- Find Projects, Import SSH config and New group in the actions menu beside New host.

**Appearance and navigation**

- Preview eight window control styles in Settings → Appearance. Windows remains the default. macOS moves the controls to the left.
- Try Harbor, Orchid, Linen and Glacier in the workspace or terminal. Choose Compact, Comfortable or Spacious spacing independently of the color theme.
- Pin sidebar items and collapse Workspace, Connections and Tools. VEXSSH remembers these choices per workspace.
- The expanded SSH terminal hides its toolbar while you type. Press Ctrl+Shift+K to reach the controls, or pin them to keep them visible.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.0/VEXSSH-1.6.0-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.0/VEXSSH-1.6.0-Windows-x64-Portable.exe) · [Signed update](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.0/VEXSSH-1.6.0-Windows-x64-Update.zip) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.6.0/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.6.0)

## 1.5.1

28 December 2026

**Fixed**

- Transfer history fills the workspace when session tabs are open, including at narrow window sizes. The page opens at the top when navigating back to Transfers.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.5.1/VEXSSH-1.5.1-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.5.1/VEXSSH-1.5.1-Windows-x64-Portable.exe) · [Signed update](https://github.com/FishyBite/VEXSSH/releases/download/v1.5.1/VEXSSH-1.5.1-Windows-x64-Update.zip) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.5.1/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.5.1)

## 1.5.0

22 December 2026

**Network and server tools**

- Network Toolkit includes DNS lookup, ping, traceroute and bounded TCP port checks.
- Certificate Manager displays the TLS certificate chain, expiry dates, fingerprints, subject names and verification result.
- API Client sends HTTP requests with custom headers and body, and displays the status, timing, response headers and formatted response.
- Operations lists Docker containers and Kubernetes pods, services and deployments through a connected SSH session. Read logs, describe resources and review supported restart, start or stop actions before running them.
- Run a command on selected connected SSH sessions and inspect each result. Schedule a command or remote archive while VEXSSH and its original SSH session remain open.
- Review SSH jump routes and edit the underlying host profile.
- Browse FTP and FTPS directories, and upload or download individual files using Windows curl. FTPS checks server identity; plain FTP requires explicit acknowledgement.

**Workspace**

- Hover over a session tab to preview its connection details. Search a session tree and filter by status.
- Drag saved SSH hosts between groups. Capture current SSH hosts as workspace templates or duplicate saved projects.
- Remap split, command bar and broadcast shortcuts. Insert suggestions from command history.
- View live CPU, memory, disk and connection details for a connected server on Hosts.
- Review connection, transfer and operation notifications during the current app session.
- Compact sidebar uses a two-column icon rail on suitable displays.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.5.0/VEXSSH-1.5.0-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.5.0/VEXSSH-1.5.0-Windows-x64-Portable.exe) · [Signed update](https://github.com/FishyBite/VEXSSH/releases/download/v1.5.0/VEXSSH-1.5.0-Windows-x64-Update.zip) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.5.0/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.5.0)

## 1.4.2

22 December 2026

**Changed**

- VEXSSH opens on Hosts after a restart. Saved SSH tabs and their layout are available when you open Terminal, and each tab waits for you to reconnect.
- SSH, local shell, Serial, Remote Desktop, VNC, and database sessions share one tab bar. Drag a tab past a neighboring tab's midpoint to reorder it.

**Fixed**

- Duplicate host groups within a workspace are merged without losing their hosts. Creating or renaming a group checks for existing names regardless of case or surrounding spaces.
- Rename or delete a group directly from its heading on Hosts. Deleting a group moves its hosts to Ungrouped.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.4.2/VEXSSH-1.4.2-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.4.2/VEXSSH-1.4.2-Windows-x64-Portable.exe) · [Signed update](https://github.com/FishyBite/VEXSSH/releases/download/v1.4.2/VEXSSH-1.4.2-Windows-x64-Update.zip) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.4.2/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.4.2)

## 1.4.0

09 December 2026

**Connections and workspaces**

- Hosts can group saved connections by machine. Projects keep a named launch set in each workspace and open its saved connections through the usual authentication screens.
- Open a local PowerShell, Command Prompt or WSL terminal. The X11 option uses WSL OpenSSH and requires a working X display and an SSH server with X11 forwarding enabled.
- Open a VNC desktop through an active SSH connection. Check DNS resolution and TCP reachability from a saved SSH or RDP profile.
- RDP profiles can share one explicitly selected Windows drive. Redirection is off by default. Windows exposes the entire selected drive to the remote session.

**Terminal and files**

- Organize tabs into colored groups, remember host-specific terminal layouts and search output across open SSH terminals.
- In shells that report OSC 133 command boundaries, review commands, exit codes and output, bookmark a command and jump back to it. Reconnected sessions mark the break in scrollback.
- Preview folder synchronization before queueing copies. Set transfer priorities, watch a local file for saves and resume eligible interrupted SFTP transfers when the verified session returns.

**Settings and databases**

- Choose Nord, Tokyo Night Storm, Catppuccin Mocha, Catppuccin Latte, Solarized Light or High Contrast. Preview a workspace and set terminal text, cursor and selection colors independently.
- Remap the command palette, quick connect, close and terminal search shortcuts. Choose reduced motion and remember focus mode separately for each tool.
- Share selected profiles in an encrypted pack or a synced folder. Review what to import and choose how to handle conflicting profiles. Each device keeps its own credentials.
- Mark favorite saved database queries. Settings displays formatted release notes and download progress for subsequent updates.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.4.0/VEXSSH-1.4.0-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.4.0/VEXSSH-1.4.0-Windows-x64-Portable.exe) · [Signed update](https://github.com/FishyBite/VEXSSH/releases/download/v1.4.0/VEXSSH-1.4.0-Windows-x64-Update.zip) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.4.0/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.4.0)

## 1.3.3

09 December 2026

**Added**

- Check for updates now downloads a newer stable Windows update from GitHub, verifies its signature and schedules it for the next time you close VEXSSH. You can restart to install immediately after saving your work, or cancel a scheduled update.
- Stable releases include a signed Windows update ZIP for offline installation. Installed copies of 1.3.1 and 1.3.2 can use **Choose update package** to upgrade.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.3/VEXSSH-1.3.3-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.3/VEXSSH-1.3.3-Windows-x64-Portable.exe) · [Signed update](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.3/VEXSSH-1.3.3-Windows-x64-Update.zip) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.3/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.3.3)

## 1.3.2

09 December 2026

**Fixed**

- When GitHub limits update checks, VEXSSH reads the project's public stable release index and waits before querying the API again. Settings also provides a direct link to GitHub Releases.
- Stable and release-candidate publication can resume a partially uploaded draft and verify each Windows download before publishing.

**Security**

- Update the Rust libraries used to read and generate OpenSSH keys and verify update signatures. This resolves the RSA, curve25519-dalek and crypto-bigint advisories reported for the 1.3.1 lockfile.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.2/VEXSSH-1.3.2-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.2/VEXSSH-1.3.2-Windows-x64-Portable.exe) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.2/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.3.2)

## 1.3.1

09 December 2026

**Added**

- Close either side of a terminal split with the × in its header. The other pane expands, both sessions stay open, and a remaining terminal is ready to type in.
- Switch Hosts between cards and a list. Favorite or edit an SSH host directly, or select several hosts to move them to a group, add a tag, or set their environment.
- Rename workspaces, delete a secondary workspace with confirmation, and see the current workspace name in the status bar.
- Jump to a parent folder from the local or remote path bar and preview supported images up to 4 MiB. Retry failed or cancelled transfers together and clear completed items in the current filter.
- Resize the database editor and object browser, inspect and copy individual cells, and search or clear query history for one database profile.
- Search open terminal tabs and keyboard shortcuts. Choose whether right-click pastes or opens a menu in Terminal and Serial. Monitoring now lists mounted filesystems and shows minimum, average and latest samples for its charts.

**Changed**

- Large local and SFTP folders render rows as you scroll, including in the terminal's file drawer. Keyboard navigation, selection and drag-and-drop work across the full directory.
- Transfer history shows 24 items per page. Search and filters cover the full history. In narrow windows, direction filters and bulk actions share a menu so more transfers fit on screen.
- Host addresses and environment labels are larger. Menus, dialogs and notifications use consistent spacing and motion across themes and respect reduced-motion preferences.

**Security**

- Restrict SSH transport algorithms and match fingerprint approvals to the profile and endpoint.
- Narrow desktop IPC permissions and limit navigation to the local workspace.
- Minimize sensitive content in automatic database history.
- Preserve encrypted credentials when the Windows vault key is missing and validate the backup envelope version before restoring.

**Fixed**

- Stop accidental text highlighting in the terminal's Remote files list.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.1/VEXSSH-1.3.1-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.1/VEXSSH-1.3.1-Windows-x64-Portable.exe) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.1/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.3.1)

## 1.3.0

07 December 2026

- Open Windows Remote Desktop sessions in a VEXSSH tab. Use the session toolbar for fullscreen, display scaling, clipboard redirection and Ctrl+Alt+Del.
- Save SSH, RDP, serial and database connections in Hosts. Import OpenSSH profiles with jump hosts, filter by environment or tag, collapse groups and pin terminal tabs.
- Broadcast keyboard input to selected SSH sessions with an extra confirmation for production hosts. Record timestamped terminal logs, export scrollback, forward an SSH agent, and start saved port forwards with a host.
- Create or extract ZIP and tar.gz archives on a remote server from Files. Monitoring now shows network throughput and a sortable process list.
- Use schema autocomplete, formatting, query history and EXPLAIN in the database editor. Sort, copy and export query results as CSV or JSON.
- Saved terminal layouts, folder pairs and queries are included in encrypted configuration backups. Older workspace data is migrated at startup. Settings includes interface density, accent color and an optional GitHub update check.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.0/VEXSSH-1.3.0-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.0/VEXSSH-1.3.0-Windows-x64-Portable.exe) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.3.0/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.3.0)

## 1.1.0

26 November 2026

- Copy files and folders between two connected SSH hosts in the SFTP file manager. Choose a host in each pane and drag the selection in either direction or use the copy button.
- The transfer queue identifies both endpoints. Data streams through the computer running VEXSSH. Keep the application and both SSH connections open until the transfer completes.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.1.0/VEXSSH-1.1.0-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.1.0/VEXSSH-1.1.0-Windows-x64-Portable.exe) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.1.0/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.1.0)

## 1.0.0-rc.12

26 November 2026

- The host cards, search filters, and recent transfers now line up with the page actions across the window. The card grid adjusts as you resize the window, and the sidebar uses less vertical space on shorter screens.
- The workspace header and footer now show the SSH host and latency only for a live connection. Reopening a disconnected tab no longer makes the Hosts page show an old session as the current host.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.12/VEXSSH-1.0.0-rc.12-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.12/VEXSSH-1.0.0-rc.12-Windows-x64-Portable.exe) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.12/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.12)

## 1.0.0-rc.11

26 November 2026

- Save received Serial output to a local log with a UTC timestamp on each line. Use **Record log** to start and **Stop recording** to finish.
- Set separate upload and download limits in **Settings → File transfer**. Active SFTP transfers share the limit for their direction. Save a new value to apply it immediately, or use `0` for unlimited speed.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.11/VEXSSH-1.0.0-rc.11-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.11/VEXSSH-1.0.0-rc.11-Windows-x64-Portable.exe) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.11/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.11)

## 1.0.0-rc.10

26 November 2026

- Apply one of six themes to the whole workspace in **Settings → Appearance**: Midnight, Graphite, Forest, Dusk, Paper, or Mist.
- Use **F11** or the full-screen button in SSH, SFTP, Serial, and database sessions.
- See newly connected COM ports in the Serial console automatically, with adapter details when Windows provides them.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.10/VEXSSH-1.0.0-rc.10-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.10/VEXSSH-1.0.0-rc.10-Windows-x64-Portable.exe) · [SHA-256](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.10/SHA256SUMS.txt) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.10)

## 1.0.0-rc.9

26 November 2026

- Choose from five new terminal palettes: Midnight, Graphite, Paper, Forest, and Dusk. JetBrains Mono and IBM Plex Mono are bundled for offline use.
- Set the font and default text color for SSH and Serial in **Settings → Terminal**. SSH profiles can override the default color, and programs keep their ANSI colors.
- Drop folders onto the remote SFTP path field. Terminal, Files, and Serial are now grouped together in the sidebar.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.9/VEXSSH-1.0.0-rc.9-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.9/VEXSSH-1.0.0-rc.9-Windows-x64-Portable.exe) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.9)

## 1.0.0-rc.8

25 November 2026

- NEXSSH is now VEXSSH. Upgrading from RC7 under the same Windows account keeps access to your saved profiles and credentials.
- The main window opens once the workspace is ready, fixing the blank flash at startup.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.8/VEXSSH-1.0.0-rc.8-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.8/VEXSSH-1.0.0-rc.8-Windows-x64-Portable.exe) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.8)

## 1.0.0-rc.7

25 November 2026

- Restored terminal colors and monospace text alignment in NEXSSH.
- Fixed the display of full-screen programs running inside the terminal.

[Installer](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.7/NEXSSH-1.0.0-rc.7-Windows-x64-Online-Setup.exe) · [Portable](https://github.com/FishyBite/VEXSSH/releases/download/v1.0.0-rc.7/NEXSSH-1.0.0-rc.7-Windows-x64-Portable.exe) · [Full release notes](https://github.com/FishyBite/VEXSSH/releases/tag/v1.0.0-rc.7)
