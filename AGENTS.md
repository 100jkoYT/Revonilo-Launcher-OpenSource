# Developing Revonilo Launcher

Revonilo Launcher is a Windows and Linux x64 desktop application. Keep the source, installer identity, and user-data location compatible across updates. Keep changes scoped to the feature under development.

The legacy `nexora-hub` package name, `com.nexora.hub` app ID, `Nexora Hub` user-data identity and Windows executable name are intentional compatibility identifiers. Do not rename them without an explicit migration and an upgrade test.

## Working in the repository

- Use Node.js 24 LTS and the committed npm lockfile. Run `npm ci` on a clean checkout.
- Run `npm run dev` to work in the actual Electron window. Vite serves the renderer on `127.0.0.1`. Restart the command after editing the backend or preload.
- Run `npm run lint`, `npm run typecheck`, and `npm run test` before packaging. Use `npm run dist` for the per-user Windows NSIS installer.
- Keep generated bundles, dependency directories, machine-specific paths, library databases, and personal game artwork out of source control.

## Application boundaries

- Put platform discovery in `desktop/integrations`. Give each source a stable platform-scoped ID. Prefer manifests, supported registry entries, and official launch protocols.
- Route privileged work through `desktop/main.ts`. Add narrow, typed methods to `shared/contracts.ts` and `desktop/preload.ts`. Validate callers, argument types, identifiers, paths, and protocol components in the main process.
- Preserve sandboxing, context isolation, the production content security policy, permission denial, navigation restrictions, and native file selection. Keep tokens and account credentials outside the application.
- Keep scans read-only with respect to game installations. Make a complete scan transactional. Preserve favorites, playtime, custom covers, and launch history when a game moves or disappears. Add an explicit migration when extending a shipped database schema.
- Keep directly tracked process time separate from platform handoffs. Label download snapshots with their freshness. New integrations remain visibly marked as coming soon until tested.
- Keep English and Slovenian UI copy together in `src/i18n.ts`. Check light and dark themes, keyboard focus, empty states, and the minimum 780 × 570 window when changing a page.

## Verification

Detection tests should use temporary fixture libraries and SQLite tests should use disposable databases. Include realistic malformed and partial manifests, repeated refreshes, missing install paths, and transaction rollback. For desktop smoke checks, use a separate Electron user-data directory. A harmless fixture executable can verify the manual import, launch, process exit, and duration flow. Document hardware, operating system, and client behavior that still require live verification.

