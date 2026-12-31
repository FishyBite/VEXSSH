<p align="center">
  <img src="public/vexssh.svg" alt="VEXSSH logo" width="96" height="96">
</p>

<h1 align="center">VEXSSH</h1>

<p align="center">SSH · SFTP/SCP · FTP/FTPS · RDP · VNC · Serial · Databases · Network tools</p>

<p align="center"><strong><a href="https://github.com/FishyBite/VEXSSH/releases">Download for Windows</a></strong> · <a href="#preview">Screenshots</a></p>

[![Windows CI](https://github.com/FishyBite/VEXSSH/actions/workflows/ci.yml/badge.svg)](https://github.com/FishyBite/VEXSSH/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/FishyBite/VEXSSH)](https://github.com/FishyBite/VEXSSH/releases/latest)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

VEXSSH is a Windows app for working with servers and serial devices. Hosts brings your saved SSH, Remote Desktop, serial and database connections together. Click a card to open it. SSH sessions include an SFTP file browser next to the shell.

VEXSSH project code is available under the [MIT License](LICENSE). Third-party components retain their own licenses. See the [Code signing policy](CODE_SIGNING.md) for Windows releases.

## What's new in 1.6.2

Open **Hosts → … → Edit host → Startup** to choose what runs after you log in. Choose **Linux / macOS** for `clear`, **Windows** for `cls`, or **Custom** to enter commands for the remote shell. For example, enter `clear`, `cd /var/log` and `pwd` on separate lines. Choose **Off** to keep the normal prompt.

VEXSSH sends the lines together once per new SSH terminal. It skips background reconnects, connections started for files or databases, and **Open terminal here**. Keep secrets out of this field. Commands are saved as plain text in the host profile.

### Also in 1.6.1

Switch workspaces and return to your open terminals, files and query drafts while the app is running. Use **Ctrl+Shift+P** to find an open session or **Ctrl+Shift+T** to start a new one. To search across workspaces, turn on **Include sessions from other workspaces** in the command palette. In **Settings → Appearance**, set a workspace accent and choose which sidebar items appear on this device.

Use **View → Machines** to find different connections to the same server. A grouped list is the default if you haven't chosen a view. Mark a profile as **Production** to review multiline terminal pastes, command bar submissions and SQL queries before sending them. Normal terminal typing still goes straight to the shell.

Compare text files in a folder sync preview, follow FTP and FTPS jobs in Transfers, and check several SSH hosts at once in Monitoring. In **Certificates**, add a checked endpoint to the watchlist for expiry and fingerprint alerts. VEXSSH rechecks watched endpoints every six hours while their workspace is open.

See the [changelog](CHANGELOG.md) for all fixes and earlier releases.

## Finding your way around

**Hosts** shows saved groups automatically. Collapse the groups you rarely use, then search by name or address to find a host even if its group is closed. Choose **Saved order** to keep your original sequence. Use **View** to switch between Cards, List and Machines, show authentication details or hide the shortcuts for favorite and recent hosts.

Hover over a sidebar item to pin it to the top of that workspace. Expand **Tools** to reach monitoring, tunnels and network utilities. In an expanded SSH session, press **Ctrl+Shift+K** to focus the toolbar. Pin it to leave it open or press **Esc** to return to the shell.

**Settings → Appearance** lets you preview eight window control styles, change spacing and choose a workspace theme. The new Harbor, Orchid, Linen and Glacier palettes are also available in **Settings → Terminal**.

## Server and network tools

| Tool | What you can do |
| --- | --- |
| Network Toolkit | Resolve DNS, ping, trace a route, and check TCP ports on a selected endpoint. |
| Certificates | Inspect the presented certificate chain, expiry, names, fingerprint and trust result. |
| API Client | Send HTTP or HTTPS requests and inspect response headers and body. |
| Operations | List Docker and Kubernetes resources, read logs, run reviewed operations on selected SSH sessions, schedule commands and create remote archive backups. |
| FTP / FTPS | Browse and transfer files using Windows curl, with explicit or implicit TLS or plain FTP. |
| Hosts and sessions | View live server metrics, drag hosts between groups, capture workspace templates, preview tabs and filter the session tree. |

Operations uses the connected host's Docker or kubectl CLI and the permissions of the SSH user. Remote jobs require a Linux-compatible shell and coreutils; archive jobs also require tar and realpath. Scheduled tasks run while the application and the original SSH connection remain open. FTP and FTPS transfer individual files and keep credentials in memory for the current app session.

## Other workspace features

| From | What you can do |
| --- | --- |
| Hosts | Choose View → Machines to see connections for the same address. Open the actions menu beside New host for Projects, New group and Import SSH config. |
| Terminal | Group SSH tabs, search open terminal buffers, or revisit command output in shells that emit OSC 133 markers. |
| Local shell | Start PowerShell, Command Prompt or WSL. SSH with X11 uses OpenSSH in WSL and its own known hosts and credentials. |
| VNC | Connect SSH to the machine running the VNC service, then choose that session and the VNC server's port. |
| Remote Desktop | Choose a specific drive in the RDP profile if the remote desktop needs access to local files. This grants access to the entire drive. |
| Files | Preview a folder sync, review individual changes, then queue the selected files. Use the transfer queue to prioritize waiting jobs. |
| Settings → General | Export selected profiles to an encrypted pack or publish a snapshot to a synced folder. Review the import on the receiving computer. |
| Settings → Appearance | Preview workspace colors and adjust the interface density or motion. The Terminal category controls fonts, palettes, selection and cursor colors. |

The palette choices include adaptations of [Nord](https://www.nordtheme.com/), [Tokyo Night](https://github.com/folke/tokyonight.nvim), [Catppuccin](https://catppuccin.com/) and [Solarized](https://ethanschoonover.com/solarized/).

## Preview

Hosts and Appearance show VEXSSH 1.6.0. The other screenshots show earlier versions. All use demo data.

### Saved hosts

![VEXSSH Hosts with favorite and recent shortcuts, grouped SSH cards and a Remote Desktop profile](docs/vexssh-workspace.png)

<details>
<summary>More screenshots of Terminal, SFTP, Databases, Serial, Transfers and Appearance</summary>

### SSH terminal

![VEXSSH SSH terminal with the Remote files panel open alongside a sample shell](docs/vexssh-terminal.png)

### SFTP file manager

![VEXSSH file manager showing local and remote directories side by side](docs/vexssh-sftp.png)

### Databases

![VEXSSH Database editor with a SQLite inventory, schema browser, SQL query, and five results](docs/vexssh-databases.png)

### Serial console

![VEXSSH serial console displaying demo router output on COM7 at 115200 bps](docs/vexssh-serial.png)

### Transfers

![VEXSSH transfer queue with an active download, completed transfers, and host-to-host history](docs/vexssh-transfers.png)

### Appearance

![VEXSSH Appearance with workspace themes and previews of the window controls](docs/vexssh-appearance.png)

</details>

## What it does

| Tool | Verified functionality |
| --- | --- |
| SSH | Password, Ed25519 and RSA keys, and SSH agent authentication. SHA-256 host fingerprints are checked before sign-in. |
| SFTP and SCP | Local and remote transfers, resumable eligible SFTP transfers, and host-to-host SFTP. |
| Database | SQLite and tested connections to MariaDB, PostgreSQL, MongoDB and a Redis-compatible server. Network profiles can use TLS and a verified SSH tunnel. |
| Serial | Windows COM-port selection, console settings, and timestamped local recordings. |
| Remote Desktop | Windows RDP tabs with fullscreen and scaling controls. |

The driver bridge also includes Oracle and SQL Server profiles. End-to-end logins for these two engines are unverified in this review.

- **SSH** with saved hosts, pinned tabs, split panes, and server fingerprint verification. Import an OpenSSH config from **Hosts**, then review the addresses, usernames, and jump hosts before saving. Each host can have its own startup command, forwarded agent, and port forwards.
- **Terminal tools** can record timestamped output, export scrollback, or broadcast keyboard input to selected SSH sessions. Broadcasting to a production host requires confirmation.
- **Remote files in the terminal** show the connected SSH host's directory alongside the shell. Browse folders, download a file, or collapse the panel for more typing space.
- **Remote Desktop** opens Windows RDP connections in VEXSSH tabs. The session toolbar lets you switch between fit and native resolution, manage clipboard redirection, or send Ctrl+Alt+Del.
- **SFTP and SCP** for transfers between your computer and a remote host. Drop files or folders from Explorer onto the remote path field to upload to the open directory. Check transfer progress and resume eligible interrupted SFTP transfers.
- **Host-to-host SFTP** for copying files or folders between two connected SSH sessions. Open **SFTP**, select a server from the left pane's **This computer** menu and choose the other server on the right. Drag in either direction or use the pane's copy button. VEXSSH streams the data through your computer, so keep the app and both connections open until the copy finishes.
- **Serial** for Windows COM ports. The port list updates when a USB adapter is plugged in or removed. The selector shows device information reported by Windows. Save the baud rate, parity, stop bits, and flow control for each device.
- **Databases** with a query editor and object browser. Connect directly or through an existing SSH session. SQLite opens a local file.

## Serial logs and SFTP speed limits

In a connected **Serial** console, select **Record log** and choose a new log file. Each line of received text has a UTC timestamp with milliseconds. Select **Stop recording** to finish the file. A device can echo what you type into its output, so review a log before sharing it.

Open **Settings → File transfer** to set independent SFTP upload and download limits in KiB/s. Use **Save changes** to apply them to running and future transfers. Each direction shares its limit across active SFTP transfers, including transfers of folders. For example, 512 sets a shared limit of 512 KiB/s. Set either limit to 0 for unlimited speed in that direction.

## Application appearance

Open **Settings → Appearance**, select a theme, and choose **Save changes**. Choose **System** to follow Windows. The workspace theme covers the sidebar, SFTP file manager, database tools and serial console. The window buttons have a separate setting. Windows, GNOME, KDE Plasma, Minimal, Capsule, Outline and Classic keep them on the right. The macOS style moves them to the left.

Use the full-screen button or **F11** in SSH, SFTP, Serial, and database sessions. Press **F11** again to return to your previous window size. The session stays open.

## Terminal appearance

Open **Settings → Terminal** to choose a palette and font for SSH and serial consoles. Midnight, Graphite, Forest, and Dusk have dark backgrounds. Paper has a warm light background. JetBrains Mono and IBM Plex Mono are included in the app and work offline.

Use the color picker or enter a hex value to change ordinary terminal text. Programs can still set their own ANSI colors. SSH terminal profiles can override the global text color. [JetBrains Mono license](public/licenses/JetBrains-Mono.txt) · [IBM Plex Mono license](public/licenses/IBM-Plex-Mono.txt)

## Download

Use Windows 10 or 11 x64 with the Microsoft Edge WebView2 Evergreen Runtime. Windows is the supported desktop platform. macOS and Linux builds are unavailable.

Open **Download for Windows** to see the current release at the top of GitHub Releases. Each release includes its changes and links to **Installer** and **Portable**.

- **Online Setup** installs or upgrades VEXSSH, creates a desktop shortcut, and downloads WebView2 if needed.
- **Portable** runs directly on a computer that already has WebView2.
- **Update.zip** contains a signed update for an existing installation. Keep the ZIP intact.
- **SHA256SUMS.txt** contains the checksums for that version.

In the installed app, open **Settings → Updates → Check for updates**. Starting with 1.3.3, a check downloads any newer stable version and verifies its signature. Choose **Restart and install** when you're ready, or close VEXSSH normally to apply it later. A portable copy can open the release page for a new portable executable.

To upgrade from 1.3.1 or 1.3.2, download the signed Windows x64 **Update.zip** from the new release, click **Choose update package**, then **Install when VEXSSH closes**. The online installer also upgrades an existing installation.

The Windows 1.3.0 binaries are unsigned. Download the executable and `SHA256SUMS.txt` from the same release. Compute the digest and match it to the line for the same filename.

```powershell
Get-FileHash .\VEXSSH-1.3.0-Windows-x64-Online-Setup.exe -Algorithm SHA256
```

A matching hash confirms that the file matches the published build. Windows SmartScreen and Chrome may still display a reputation warning for an unfamiliar download.

## Data and privacy

VEXSSH keeps saved terminal layouts, folder pairs, and database queries in SQLite and includes them in configuration backups. On startup it imports these items from earlier WebView storage. A failed migration keeps the original entries available for recovery.

An existing Windows installation can retain its profile under `%APPDATA%\com.nexssh.desktop`. The app also recognizes existing profiles under `%APPDATA%\com.vexssh.desktop`. Matching WebView data is kept under `%LOCALAPPDATA%`.

Remembered SSH and database credentials and imported private keys are encrypted with AES-256-GCM. Windows Credential Manager holds the key for that profile. Host details, fingerprints, layouts, file paths and explicitly saved queries are ordinary workstation data. Avoid putting passwords in host notes, startup commands, saved SQL or snippets. Opt-in terminal recordings are plain-text files at the destination you choose.

Configuration exports can be encrypted with a separate password. They include configuration, layouts, saved queries and existing query history, which in earlier builds could contain SQL literals and database errors. Save access to original private keys and credentials separately. The VEXSSH update check runs when you click it.

Uninstall with **Settings → Apps → Installed apps → VEXSSH**. Back up any data you need before removing a leftover profile folder or Windows Credential Manager entry.

## Run on Windows

VEXSSH uses Microsoft Edge WebView2. The Windows x64 installer can download the runtime when needed. The portable executable requires WebView2 to be installed already.

For a first SSH session, open **Hosts**, add your server, and verify its fingerprint when prompted. Use **Terminal** and **SFTP** in the session bar to switch between the shell and files.

For a Windows desktop, open **Remote Desktop → New connection**, enter the PC's hostname or IP address and its RDP port (usually 3389), then choose **Connect**. Windows handles sign-in and server identity checks. Use the full-screen button above the desktop or switch to another VEXSSH tool and return to the same tab.

## Build from source

Install Git, Node.js 24 with npm, Rust stable for `x86_64-pc-windows-msvc` with `rustfmt` and `clippy`, and the Visual Studio **Desktop development with C++** workload with an x64 Windows SDK. Install WebView2, Go 1.26 or later, and Strawberry Perl. Open an x64 Developer PowerShell and ensure Node.js, Cargo, Go and Perl are on PATH.

```powershell
npm ci
npm run desktop
```

Run the frontend tests and build the Windows executable with:

```powershell
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --locked
cargo build --manifest-path src-tauri/Cargo.toml --locked --release --features tauri/custom-protocol
```

The executable is written to `src-tauri/target/release/vexssh.exe`. The frontend uses React and TypeScript. Tauri and Rust handle the desktop app, and a Go helper provides database drivers.

Maintainers can build the installer with Inno Setup. [Windows packaging](tools/windows/README.md) · [Third-party licenses](THIRD_PARTY_LICENSES.md) · [Changelog](CHANGELOG.md)

## FAQ

**Why does Windows show a SmartScreen warning?** Unsigned or unfamiliar downloads can trigger SmartScreen. Verify the executable against the release checksum before running it.

**What should I back up before moving computers?** Export the configuration with a password and secure the original keys and credentials separately. A copy of the SQLite file needs its matching Windows vault key to decrypt saved credentials. A restore on another Windows account can require entering credentials again.

**Why did a host-to-host transfer stop after I disconnected?** VEXSSH streams the bytes through the local workstation. Keep both SSH sessions and the app open while the copy runs.

## Credits

Created by [FishyBite](https://github.com/FishyBite).
