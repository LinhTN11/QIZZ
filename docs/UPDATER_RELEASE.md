# QIZZ updater release notes

Updater signing key:

- Private key: `C:\Users\trann\.qizz\updater\qizz-updater.key`
- Public key: `C:\Users\trann\.qizz\updater\qizz-updater.key.pub`
- Password file: `C:\Users\trann\.qizz\updater\qizz-updater.password.txt`

Keep the private key and password file off GitHub. The app embeds only the public key.

Recommended GitHub setup:

- With the current raw-file updater setup, the repository must be public because installed apps need unauthenticated access to `releases/latest.json` and the installer asset.
- Current updater endpoint is `https://raw.githubusercontent.com/LinhTN11/QIZZ/main/releases/latest.json`.
- If the source repository must stay private later, move these `releases/` files to a separate public release-only repository and update the endpoint in `src-tauri/tauri.conf.json`.

Release flow:

1. Add a `## <version>` section in `docs/RELEASE_NOTES.md` written in plain, user-friendly Vietnamese (no technical logs, file paths, or code jargon).
2. Increase version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`.
3. Run `npm.cmd run release:tauri`.
4. Commit and push the generated files in `releases/`.
5. Run `powershell -ExecutionPolicy Bypass -File scripts/wait-for-release-cdn.ps1` so GitHub CDN is verified to serve the new `latest.json` before notifying users.
6. Update Firestore document `qizz_app_meta/latest_release` (`version`, `notes`, `published_at`) so open desktop apps immediately display the real-time update notification and can download on the first click.

The currently installed app must already include the updater plugin. Users on older builds without updater support need one manual installer update first.
