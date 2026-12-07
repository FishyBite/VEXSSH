<p align="center">
  <img src="public/vexssh.svg" alt="VEXSSH logo" width="96" height="96">
</p>

<h1 align="center">VEXSSH</h1>

<p align="center">SSH · SFTP/SCP · Remote Desktop · Serial · Databases</p>

<p align="center"><strong><a href="https://github.com/FishyBite/VEXSSH/releases">Download for Windows</a></strong> · <a href="#preview">Screenshots</a></p>

VEXSSH is a Windows app for working with servers and serial devices. Hosts brings your saved SSH, Remote Desktop, serial and database connections together. Click a card to open it. SSH sessions include an SFTP file browser next to the shell.

VEXSSH project code is available under the [MIT License](LICENSE). Third-party components retain their own licenses. See the [Code signing policy](CODE_SIGNING.md) for Windows releases.

## Preview

Screenshots from RC8 with sample connections.

### Saved hosts

![VEXSSH Hosts view in dark mode, showing five sample connections and the workspace sidebar](docs/vexssh-workspace.png)

*Hosts view with sample connections for Ubuntu Server, Debian Server, Raspberry Pi, Proxmox, and Home Assistant.*

### SSH terminal

![VEXSSH terminal connected to a sample Ubuntu server](docs/vexssh-terminal.png)

### SFTP file manager

![VEXSSH file manager with local files on the left and files on the Ubuntu server on the right](docs/vexssh-sftp.png)

### Databases

![VEXSSH Databases view showing a SQLite connection, three tables, a SQL query, and four result rows](docs/vexssh-databases.png)

*Database workspace with a sample SQLite inventory.*

### Serial console

![VEXSSH serial console displaying demo router output on COM7 at 115200 bps](docs/vexssh-serial.png)

## What it does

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

Open **Settings → Appearance**, select a theme, and choose **Save changes**. Midnight, Graphite, Forest, and Dusk have dark backgrounds. Paper and Mist have light backgrounds. The choice applies across the workspace, including the sidebar, SFTP file manager, database tools, and serial console. Choose **System** to follow Windows.

Use the full-screen button or **F11** in SSH, SFTP, Serial, and database sessions. Press **F11** again to return to your previous window size. The session stays open.

## Terminal appearance

Open **Settings → Terminal** to choose a palette and font for SSH and serial consoles. Midnight, Graphite, Forest, and Dusk have dark backgrounds. Paper has a warm light background. JetBrains Mono and IBM Plex Mono are included in the app and work offline.

Use the color picker or enter a hex value to change ordinary terminal text. Programs can still set their own ANSI colors. SSH terminal profiles can override the global text color. [JetBrains Mono license](public/licenses/JetBrains-Mono.txt) · [IBM Plex Mono license](public/licenses/IBM-Plex-Mono.txt)

## Download

Open **Download for Windows** to see the current release at the top of GitHub Releases. Each release includes its changes and links to **Installer** and **Portable**.

- **Online Setup** installs or upgrades VEXSSH, creates a desktop shortcut, and downloads WebView2 if needed.
- **Portable** runs directly on a computer that already has WebView2.
- **SHA256SUMS.txt** contains the checksums for that version.

The Windows 1.3.0 binaries are unsigned. Download from the release page and compare the file with its entry in **SHA256SUMS.txt** using PowerShell.

```powershell
Get-FileHash .\VEXSSH-1.3.0-Windows-x64-Online-Setup.exe -Algorithm SHA256
```

A matching hash confirms that the file matches the published build. Windows SmartScreen and Chrome may still display a reputation warning for an unfamiliar download.

## Application data

VEXSSH keeps saved terminal layouts, folder pairs, and database queries in SQLite and includes them in configuration backups. On startup it imports these items from earlier WebView storage. A failed migration keeps the original entries available for recovery.

On Windows, VEXSSH can open an existing NEXSSH profile under `%APPDATA%\com.nexssh.desktop` with its original credential vault. If both application profiles exist, each launcher uses its own profile.

## Run on Windows

VEXSSH uses Microsoft Edge WebView2. The Windows x64 installer can download the runtime when needed. The portable executable requires WebView2 to be installed already.

For a first SSH session, open **Hosts**, add your server, and verify its fingerprint when prompted. Use **Terminal** and **SFTP** in the session bar to switch between the shell and files.

For a Windows desktop, open **Remote Desktop → New connection**, enter the PC's hostname or IP address and its RDP port (usually 3389), then choose **Connect**. Windows handles sign-in and server identity checks. Use the full-screen button above the desktop or switch to another VEXSSH tool and return to the same tab.

## Build from source

Install Node.js, Rust with the MSVC toolchain, Microsoft C++ Build Tools with a Windows SDK, WebView2, Go 1.26 or later, and Strawberry Perl. Make sure Go and Perl are on your PATH.

```powershell
npm ci
npm run desktop
```

Run the frontend tests and build the Windows executable with:

```powershell
npm test
npm run tauri -- build --no-bundle
```

The executable is written to `src-tauri/target/release/vexssh.exe`. The frontend uses React and TypeScript. Tauri and Rust handle the desktop app, and a Go helper provides database drivers.

Maintainers can [build a signed Windows release](tools/windows/README.md) with their publisher certificate.

## Credits

Created by [FishyBite](https://github.com/FishyBite).
