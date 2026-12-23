// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo's own folders as the board knows them (backend.ts asks lib.rs `own_folders`; ownFiles.ts
// shows only their files), asked again when the pictures and files move (audit D14).

/** Dobo's own folders as the board knows them (lib.rs `own_folders`, asked through `ask`): asked
 * again on `refresh` (one asking at a time; an answer that fails keeps the list known, and says
 * so in the log; none known at first). `settled`: once the asking under way, if any, is answered. */
export function ownFolderList(ask: () => Promise<string[]>) {
  let folders: string[] = [];
  let asking: Promise<void> | null = null;
  let again = false;
  const refresh = (): Promise<void> => {
    if (asking) {
      again = true;
      return asking;
    }
    asking = ask()
      .then(
        (f) => {
          folders = f;
        },
        (e) => console.error("Dobo's own folders aren't known: pictures may show as missing.", e),
      )
      .finally(() => {
        asking = null;
        if (again) {
          again = false;
          void refresh();
        }
      });
    return asking;
  };
  return {
    get: (): readonly string[] => folders,
    refresh,
    settled: async (): Promise<void> => {
      while (asking) await asking;
    },
  };
}
