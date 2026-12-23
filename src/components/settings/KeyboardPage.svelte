<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings › Keyboard: the three shortcuts you can change, how to add a task, an idea or a
  // deadline, and the way to All keys and gestures.
  import Part from "./Part.svelte";
  import GoRow from "./GoRow.svelte";
  import { store, defaultShortcuts } from "../../lib/store.svelte";
  import { pushLayer } from "../../lib/layers";
  import { firesWhileTyping, menuKey } from "../../lib/keyboard";
  import { crumbIn, crumbOut, fadeQuick, fold } from "../../lib/motion";
  import { keyRows } from "../../lib/settingsKeys";
  import { settingsState } from "../../lib/settingsState.svelte";
  import { keysText, t } from "../../lib/i18n.svelte";

  const s = settingsState();

  const KEY_NAMES: Record<string, string> = { Space: "Space", Enter: "Enter", Backquote: "`", Slash: "/", Period: ".", Comma: ",", Minus: "-", Equal: "=" };
  function accelOf(e: KeyboardEvent): string | null {
    if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return null;
    let key: string | null = null;
    if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
    else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
    else if (/^F\d{1,2}$/.test(e.code)) key = e.code;
    else key = KEY_NAMES[e.code] ?? null;
    if (!key) return null;
    const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(Boolean);
    return [...mods, key].join("+");
  }
  // A shortcut being recorded: every key is the new shortcut's (the shell's Ctrl+F waits too).
  $effect(() => {
    const which = s.recording;
    if (!which) return;
    const pop = pushLayer(() => (s.recording = null));
    const plain = (e: KeyboardEvent) => !e.ctrlKey && !e.altKey && !e.metaKey;
    const onKey = async (e: KeyboardEvent) => {
      if (e.key === "Escape") return;
      // Tab goes on (and stops the recording); Enter or Space alone is Cancel.
      if (e.key === "Tab" && plain(e)) return void (s.recording = null);
      if ((e.key === "Enter" || e.key === " ") && plain(e) && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        s.cancelledAt = performance.now();
        s.recording = null;
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const accel = accelOf(e);
      if (!accel) return;
      s.recording = null;
      // Windows' menu key (Shift+F10) would stop opening the right-click menu everywhere, and
      // Shift alone (Shift+A is a capital A) would fire while typing, in every app: refused here
      // as in Rust (set_shortcut), with the reason. (Shift+F5 and such type nothing: fine.)
      if (menuKey(e)) {
        s.keyError = { which, msg: t("{keys} is Windows’ menu key: it opens the menu in every app. Try another one.", { keys: keysText(accel) }) };
        return;
      }
      if (firesWhileTyping(e)) {
        s.keyError = { which, msg: t("Add Ctrl, Alt or Win so it doesn’t fire while you type (Shift alone isn’t enough).") };
        return;
      }
      try {
        await store.backend.setShortcut(which, accel);
        store.settings = { ...store.settings, [`shortcut_${which}`]: accel };
        s.keyError = null;
        s.taken = s.taken.filter((w) => w !== which);
      } catch (err) {
        s.keyError = { which, msg: String(err) };
      }
    };
    // A click elsewhere, or the window losing the keyboard, stops it too.
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(`[data-keys-row="${which}"]`)) s.recording = null;
    };
    const blur = () => (s.recording = null);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("blur", blur);
    return () => {
      pop();
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("blur", blur);
    };
  });
  let rows = $derived(keyRows());
</script>

<h2 class="visually-hidden" id="settings-page-keyboard">{t("Keyboard")}</h2>
<Part key="shortcuts" bucket="keyboard">
  {#each rows as [which, label] (which)}
    <div class="line opts">
      <span>{label}</span>
      <span class="keyset" data-keys-row={which}>
        <span class="keys" class:rec={s.recording === which} aria-live="polite"><span class="tswap">{#key s.recording === which}<span in:crumbIn out:crumbOut>{s.recording === which ? t("Press the new keys…") : keysText(store.shortcuts[which])}</span>{/key}</span></span>
        <button class="small" onclick={() => performance.now() - s.cancelledAt > 400 && ((s.recording = s.recording === which ? null : which), (s.keyError = null))}><span class="tswap">{#key s.recording === which}<span in:crumbIn out:crumbOut>{s.recording === which ? t("Cancel") : t("Change")}</span>{/key}</span></button>
        {#if store.shortcuts[which] !== defaultShortcuts[which] && s.recording !== which}
          <button class="link" transition:fadeQuick onclick={async () => {
            try {
              await store.backend.setShortcut(which, defaultShortcuts[which]);
              store.settings = { ...store.settings, [`shortcut_${which}`]: defaultShortcuts[which] };
              s.taken = s.taken.filter((w) => w !== which);
            } catch (e) {
              s.keyError = { which, msg: String(e) };
            }
          }}>{t("Reset")}</button>
        {/if}
      </span>
    </div>
    {#if s.keyError?.which === which}<p class="error" transition:fold>{s.keyError.msg}</p>
    {:else if s.taken.includes(which) && s.recording !== which}<p class="error" transition:fold>{t("{keys} is taken by another app, so it does nothing now. Choose another.", { keys: keysText(store.shortcuts[which]) })}</p>{/if}
  {/each}
  <div class="line opts">
    <span>{t("Add a task · an idea · a deadline")}</span>
    <span class="keys">{t("Enter · Shift+Enter · end with\u00a0!")}</span>
  </div>
  <GoRow label={t("All keys and gestures")} small={t("On the board, in the Calendar, on the wall, in the boards’ tree, and with the mouse.")} onclick={() => s.go("keys", { from: "keyboard" })} />
</Part>
