---
name: windows-desktop-packaging
description: Package, version, and locally install Windows desktop builds for ChatDeepSeek. Use when running desktop packaging or installer commands, preparing a release version, or recovering from Electron download certificate failures on Windows.
---

# Windows Desktop Packaging

Use this workflow for `pnpm desktop`, `pnpm desktop:pack`, `pnpm desktop:installer`, `electron-builder`, release-version preparation, or local overwrite installation.

## Mandatory version decision

Before every packaging command, confirm whether the user wants to update the application version.

- Ask whether to use the current version or bump `patch`, `minor`, or `major`; include the proposed concrete version when known.
- Do not infer "no bump" because the user only asked to package or install.
- An explicit version decision already present in the current request satisfies this check. For example, "package 0.9.13" does not require another question.
- Never silently overwrite an existing installation artifact with changed code under the same version.

If bumping, update the complete release source together instead of editing only `package.json`:

```powershell
pnpm version:bump patch
pnpm verify
```

Confirm that `package.json`, the latest dated `CHANGELOG.md` section, and both README artifact names agree. Follow `docs/version-management.md`; local packaging does not authorize commit, tag, push, or PR actions unless requested.

## Build the installer

For the installable NSIS package:

```powershell
pnpm desktop:installer
```

Record the resulting installer path, file version, size, and SHA-256.

### Windows certificate-chain failure

Electron downloads can fail with:

```text
unable to verify the first certificate; if the root CA is installed locally, try running Node.js with --use-system-ca
```

This means Node cannot build a trusted chain from its bundled certificate store, usually because Windows uses a local or organization-managed root CA. Retry the packaging command with Node's Windows system certificate store:

```powershell
$env:NODE_OPTIONS = '--use-system-ca'
pnpm desktop:installer
```

This setting is scoped to the current PowerShell process and does not change repository configuration. Keep TLS verification enabled. Never use `NODE_TLS_REJECT_UNAUTHORIZED=0`, `strict-ssl=false`, or certificate checking bypasses. If the system-CA retry still fails, the required root CA must be installed in the Windows Trusted Root store with the appropriate user or administrator process.

`no code signing certificate configured` is a separate condition: packaging succeeds, but the EXE is not Authenticode-signed. It does not mean the TLS chain failed and does not justify disabling verification. If publisher signing is required, configure signing credentials through secure CI secrets or the local certificate store and never commit them.

## Local overwrite installation

Only install locally when the user requested it.

1. Inspect running `ChatDeepSeek` processes and the existing uninstall registry entry.
2. Stop only processes launched from the installed application path if they block replacement.
3. Install the new per-user NSIS package silently:

   ```powershell
   $process = Start-Process -FilePath '<installer.exe>' -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
   $process.ExitCode
   ```

4. Require exit code `0`.
5. Verify the installed executable version, package version, registry `DisplayVersion`, install directory, and a hashed JS asset against the current build.
6. If appropriate, launch the installed executable and confirm processes use the installed path.

The installer upgrades in place and must not remove user data.
