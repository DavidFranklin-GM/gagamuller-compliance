# UI conventions — must match the existing estate

The compliance portal is the fifth app on `my.gagamuller.com`. It follows the
same visual language as the hub, world clock, org chart and calendar. This
records the convention so it is implemented once, correctly, rather than
approximated.

## Dark is the default

`<html>` carries no attribute in dark mode. Light mode is opt-in via
`data-theme="light"` on the root element. This is the inverse of the usual
assumption and easy to get backwards.

```js
// theme.js — same shape as the hub's
const KEY = "gm_compliance_theme";

export function currentTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}
export function setTheme(theme) {
  if (theme === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem(KEY, theme); } catch (e) {}
}
export function toggleTheme() {
  const next = currentTheme() === "light" ? "dark" : "light";
  setTheme(next);
  return next;
}
```

## The compliance portal is inside the hub, so it skips the fragment dance

The portal is a route in the hub SPA (`/compliance`), not a separately hosted app
— see `ARCHITECTURE.md`. It therefore imports the hub's existing `src/theme.js`
and `src/styles/theme.css` directly and needs none of the fragment handling
below.

The rest of this section documents the convention for **separately hosted** apps
(world clock, org chart, calendar), and applies if the portal is ever split out.

The hub appends `#theme=light|dark` to every catalogue link
(`src/App.jsx`, `linkFrag`). Each app applies it **before first paint** in an
inline script in `index.html`, then strips it from the URL so it does not linger
in history or get shared. Without this, the app flashes the wrong theme on entry
from the hub.

```html
<!-- index.html, inline in <head> — before any stylesheet -->
<script>
  var m = (location.hash || "").match(/[#&]theme=(light|dark)\b/);
  var t = m ? m[1] : (localStorage.getItem("gm_compliance_theme") || "dark");
  if (t === "light") document.documentElement.dataset.theme = "light";
  if (m) {
    var h = location.hash.replace(/([#&])theme=(light|dark)&?/, "$1").replace(/[#&]$/, "");
    history.replaceState(null, "", location.pathname + location.search + h);
  }
</script>
```

Also handle `hashchange`, as the calendar does, so a theme change in the hub
propagates to an already-open tab.

## Palette — Brand Guidelines 2026

Defined as CSS custom properties on `:root`, overridden under
`:root[data-theme="light"]`. Do not hardcode hex values in components.

| Token | Dark | Light | Use |
|---|---|---|---|
| `--bg` | `#0A0A0F` | `#F6F6F9` | page |
| `--card` | `#131319` | `#FFFFFF` | panels |
| `--surface` | `#1C1C26` | `#ECEBF2` | insets, quotes |
| `--p1` | `#7215F4` | `#7215F4` | primary purple |
| `--p3` | `#B681FF` | `#6B10E8` | light purple / accent |
| `--wh` | `#F5F4F8` | `#17161D` | primary text |
| `--s1` `--s2` `--s3` | `#CFC9DD` `#A9A1B8` `#8A8399` | `#3B3946` `#5D5A6A` `#807D8E` | text tiers |
| `--pink` | `#F692C2` | `#D2004D` | alert / overdue |
| `--amber` | `#E7891C` | `#B96C0A` | warning / due soon |
| `--green` `--ok` | `#0CF571` | `#0A9E4C` | healthy |
| `--bdr` | `rgba(255,255,255,0.11)` | `rgba(20,16,40,0.10)` | borders |

Font: `'Plus Jakarta Sans Variable', 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif`.

## Obligation status colours

Map to existing tokens rather than inventing a status palette:

| Status | Token |
|---|---|
| `OK` | `--green` |
| `BASELINE` | `--p3` (informational, not a failure) |
| `DUE_SOON` | `--amber` |
| `OVERDUE` | `--pink` |
| `ESCALATED` | `#FF6E9C` dark / `#9B0039` light — a deepened `--pink`, so severity reads above OVERDUE without leaving the palette |

## Reminder emails

`collector/shared/notify.js` renders a complete HTML document using this palette.
Light values are **inline** and dark is applied through
`@media (prefers-color-scheme: dark)` with `!important`. That order is
deliberate: Outlook on Windows ignores the media query and strips `<style>`, so
it must be the light rendering that survives without any CSS applied.

Dark rendering is honoured by Apple Mail, iOS Mail and Outlook on the web. It is
not honoured by Outlook desktop on Windows, which is the likely client for most
of the estate — so the light version is the one that matters most in practice.

Preview both without changing OS settings:

```
node collector/test/preview-notifications.js
```

Writes `collector/test/preview.html` with each email rendered light and dark, in
isolated iframes so the preview page's own styling cannot leak in.
