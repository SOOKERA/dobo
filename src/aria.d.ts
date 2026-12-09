// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// `aria-description` (ARIA 1.3): an element's description given as words, with no hidden element
// of its own to point at. WebView2 is Chromium, which reads it. Svelte's types don't list it yet.
// (Calendar fix F3: each Calendar line's box, hundreds in a Month.)
import "svelte/elements";

declare module "svelte/elements" {
  interface AriaAttributes {
    "aria-description"?: string | undefined | null;
  }
}
