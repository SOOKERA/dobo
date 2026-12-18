<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings › Days and reminders: My day, Work hours, Reminders (with Dates written in a note),
  // Tidy the Inbox.
  import { roving } from "../../lib/gridkeys";
  import Icon from "../Icon.svelte";
  import RhythmFields from "../RhythmFields.svelte";
  import TimeField from "../TimeField.svelte";
  import Part from "./Part.svelte";
  import NoteSwap from "./NoteSwap.svelte";
  import { store } from "../../lib/store.svelte";
  import { fold } from "../../lib/motion";
  import { crossesMidnight } from "../../lib/plan";
  import { shownHHMM } from "../../lib/time";
  import { DAYS, PRESET_NAME, settingsState } from "../../lib/settingsState.svelte";
  import { dayName, t } from "../../lib/i18n.svelte";

  const s = settingsState();
  // A button's words or a short example in quotes never part across two lines (« Je m’en
  // occupe », “Really done?”, « lundi 14h30 »): a longer one may. Nor does a number and its
  // unit ("15 min", « 2 h »).
  const whole = (text: string) =>
    text
      .replace(/(«\u00a0|“)([^«»“”]{1,24}?)(\u00a0»|”)/g, (_, a: string, w: string, b: string) => a + w.replace(/ /g, "\u00a0") + b)
      .replace(/(\d) (min|h)\b/g, "$1\u00a0$2");
</script>

<h2 class="visually-hidden" id="settings-page-days">{t("Days and reminders")}</h2>
<Part key="day" title={t("My day")} bucket="my day">
  <div class="hours">
    <label>{t("Starts at")} <TimeField label={t("My day starts at")} value={s.day.start} onChange={(v) => s.setDay({ start: v })} /></label>
    <label>{t("Ends at")} <TimeField label={t("My day ends at")} value={s.day.end} onChange={(v) => s.setDay({ end: v })} /></label>
  </div>
  <p class="note">{t("Used for “Later… this evening / tomorrow morning”, the hours shown when you drag a task onto a time, and the evening look back (at the end of work hours on work days, else at the end of your day).")}</p>
</Part>
<Part key="work" title={t("Work hours")} bucket="work hours">
  <label class="line check">
    <span>{t("Switch between Work and Personal by the clock")}</span>
    <input type="checkbox" checked={s.wh.on} onchange={(e) => s.setWh({ on: e.currentTarget.checked })} />
    <span class="sw" aria-hidden="true"></span>
  </label>
  {#if s.wh.on}
    <div transition:fold>
      <div class="days" role="group" aria-label={t("Days")}>
        {#each DAYS as d (d)}
          {@const on = s.wh.days.includes(d)}
          <button class:on aria-pressed={on} onclick={() => s.setWh({ days: on ? s.wh.days.filter((x) => x !== d) : [...s.wh.days, d] })}>{dayName(d)}</button>
        {/each}
      </div>
      <div class="hours">
        <label>{t("Work from")} <TimeField label={t("Work from")} value={s.wh.from} onChange={(v) => s.setWh({ from: v })} /></label>
        <label>{t("until")} <TimeField label={t("Work until")} value={s.wh.until} onChange={(v) => s.setWh({ until: v })} /></label>
        <span class="soft">{t("then Personal")}</span>
      </div>
      {#if crossesMidnight(s.wh)}
        <p class="note overnight" transition:fold={{ duration: 240 }}>{t("These hours cross midnight: work ends the next day at {time}.", { time: shownHHMM(s.wh.until) })}</p>
      {/if}
      <p class="note"><Icon name="bell" size={14} /> {t("Reminders always ring. When one from the other space rings, the board switches to it. You can still switch by hand; the clock takes over again at its next change.")}</p>
    </div>
  {/if}
</Part>
<Part key="reminders" title={t("Reminders")} bucket="reminders">
  <div class="line">
    <span>{t("Default rhythm for deadlines")} <small>{t("End a line with\u00a0! to make a deadline.")}</small></span>
  </div>
  <div class="tabs" role="radiogroup" aria-label={t("Default rhythm")} use:roving>
    {#each ["gentle", "normal", "insistent", "custom"] as const as p (p)}
      <button role="radio" class:on={s.defaultPreset === p} aria-checked={s.defaultPreset === p} onclick={() => store.setSetting("deadline_preset", p)}>{t(PRESET_NAME[p])}</button>
    {/each}
  </div>
  {#if s.defaultPreset === "custom" && s.customDefault}
    <div transition:fold><RhythmFields value={s.customDefault} onSave={(r) => store.setSetting("deadline_custom", r)} /></div>
  {:else if s.presets}
    {@const r = s.presets[s.defaultPreset]}
    <div transition:fold>
      <NoteSwap key={s.defaultPreset} text={whole(t("Starts {start} min before, again at {pre} min before, then every {every} min after the time, at most {max} times. After “I’m on it”, asks “Really done?” {checkin} min later; after “Not yet”, {notyet} min later.", { start: r.start, pre: r.pre.join(" · "), every: r.every, max: r.max, checkin: r.checkin, notyet: r.notyet }))} />
    </div>
  {/if}
  <p class="note">{whole(t("A simple reminder rings at the time, then again every 5 min until you answer, at most 6 times."))}</p>
  <!-- (From the old Notes section: its own other words come with it.) -->
  <div class="line opts" data-find="dates">
    <span>{t("Dates written in a note")} <small>{t("“Call the client tomorrow 9am”: the date gets a dotted line and can become a reminder.")}</small></span>
    <div class="seg" role="group" aria-label={t("Dates written in a note")}>
      {#each [["ask", "Ask"], ["auto", "Automatic"], ["off", "Off"]] as const as [k, label] (k)}
        <button class:on={store.smartDates === k} aria-pressed={store.smartDates === k} onclick={() => store.setSetting("smart_dates", k)}>{t(label)}</button>
      {/each}
    </div>
  </div>
  <p class="note">{whole(t("Automatic adds the reminder only when the date is certain (a day and an hour, like “Monday 2:30pm”)."))}</p>
</Part>
<Part key="tidy" title={t("Tidy the Inbox")} bucket="reminders">
  <label class="line check">
    <span class="sentence">{t("Every day at")} <TimeField variant="inline" label={t("Tidy every day at")} value={s.tidy.time} onChange={(v) => s.setTidy({ time: v })} /></span>
    <input type="checkbox" checked={s.tidy.daily} onchange={(e) => s.setTidy({ daily: e.currentTarget.checked })} />
    <span class="sw" aria-hidden="true"></span>
  </label>
  <label class="line check">
    <span class="sentence">{t("When")} <input class="inline num" type="number" min="2" max="99" value={s.tidy.many} onchange={(e) => s.setTidy({ many: Math.max(2, Number(e.currentTarget.value) || 10) })} onclick={(e) => e.stopPropagation()} /> {t("things wait")}</span>
    <input type="checkbox" checked={s.tidy.when_many} onchange={(e) => s.setTidy({ when_many: e.currentTarget.checked })} />
    <span class="sw" aria-hidden="true"></span>
  </label>
</Part>
