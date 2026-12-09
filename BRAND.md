# VEXSSH branding

The logo combines a white V and a terminal cursor on a blue tile. The sidebar and favicon use [the source SVG](public/vexssh.svg). Windows and the installer use the ICO in [src-tauri/icons](src-tauri/icons).

To regenerate the icons, run this from the project root:

```powershell
npm run tauri -- icon public/vexssh.svg -o ./generated-icons
```

Copy `icon.ico` and `icon.png` from `generated-icons` into `src-tauri/icons`.

## Windows upgrade compatibility

Use VEXSSH for the product name, UI, project, and new download names. The Windows installer keeps the existing AppID, pinned shortcut identity, and installed executable path. The vault keeps its existing Windows Credential Manager service name and the workspace can read profiles under either historical directory. The offline updater and imports still recognize earlier package and export identifiers. Keep existing release asset names so historical download links continue working.
