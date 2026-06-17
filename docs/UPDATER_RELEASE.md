# QIZZ updater release notes

Updater signing key:

- Private key: `C:\Users\trann\.qizz\updater\qizz-updater.key`
- Public key: `C:\Users\trann\.qizz\updater\qizz-updater.key.pub`
- Password file: `C:\Users\trann\.qizz\updater\qizz-updater.password.txt`

Keep the private key and password file off GitHub. The app embeds only the public key.

Recommended GitHub setup:

- Keep the source repository private if the code is commercial or not ready to publish.
- Host update assets in a public GitHub release location, because installed apps need unauthenticated access to `latest.json` and the installer asset.
- Current updater endpoint is `https://github.com/LinhTN11/QIZZ/releases/latest/download/latest.json`.

Release flow:

1. Increase version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`.
2. Run `npm.cmd run release:tauri`.
3. Create GitHub release tag `vX.Y.Z`.
4. Upload `.release\QIZZ_X.Y.Z_x64-setup.exe`, its `.sig` file, and `.release\latest.json`.

The currently installed app must already include the updater plugin. Users on older builds without updater support need one manual installer update first.
