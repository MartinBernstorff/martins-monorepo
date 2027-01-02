# ui-lib

Shared React UI components. Source-only: consumers import `src/index.ts` directly.

## Styling (shared Tailwind config)

Tailwind v4 is configured in CSS. `src/styles.css` is the shared config: theme tokens, plugins, and an `@source` for ui-lib's own files. To use it in an app:

1. Add `tailwindcss` and `@tailwindcss/vite` as devDependencies and `tailwindcss()` to the Vite `plugins`.
2. `import "@martins-monorepo/ui-lib/styles.css";` in the app entry (`src/app/main.tsx`).
3. Add `"types": ["vite/client"]` to the app's `tsconfig.json` so the CSS import typechecks.

### Themes

Components take every colour, font, radius and card shadow from the variables in `src/styles.css`. A theme is a CSS file in `src/themes/` that overrides those variables, for light (`:root`) and dark (`.dark`). An app opts in by importing it after the shared styles:

```ts
import "@martins-monorepo/ui-lib/styles.css";
import "@martins-monorepo/ui-lib/themes/honey.css";
```

Without a theme, an app keeps the default look. To add one, copy `honey.css`, change the values and add the file to `exports` in `package.json`. Set every variable in both blocks: a value missing from `.dark` falls back to the theme's light one.

- `--typeface-body` and `--typeface-heading` set the fonts. Give titles the `font-heading` class.
- `--highlight` (`bg-highlight`, `text-highlight-foreground`) marks the one thing that matters most on a page.
- `--card-shadow` (`shadow-card`) is the shadow of cards; `--on-destructive` is the text on a red button.

Dark mode is on when `<html>` has the class `dark`. The app decides when to set it; `apps/courses/index.html` follows the device.

## Components

- `src/components/ui/`: [coss ui](https://coss.com/ui/docs) components (Base UI, shadcn registry). The theme tokens in `src/styles.css` come from coss too. Add new primitives from coss, not plain shadcn, so the look stays consistent.
- `src/components/kibo-ui/`: kibo-ui components (built on the shadcn ones).
- `src/components/*.tsx`: our components that enforce the UI conventions in `AGENTS.md` (`HotkeyButton`, `DestructiveActionButton`, `DataTable`, …).

A component belongs here when it has no app domain in it. Domain components (anything that imports an app's entities) stay in the app.

Add components with the shadcn CLI from this directory; `components.json` registers coss as `@coss` and kibo-ui as `@kibo-ui`:

```sh
pnpm exec shadcn add @coss/<component>    # coss ui, e.g. @coss/dialog
pnpm exec shadcn add @kibo-ui/<component> # kibo-ui, e.g. @kibo-ui/status
```

Generated imports use the `#ui/*` subpath import (`package.json` `imports`), so they resolve from any app. Then export the component from `src/index.ts` and run `moon run :phase-1` to format and fix lint.

Generated files may contain comments; `moon run :phase-1` strips them (`repo/no-comments`). They also use `import type * as React`, which the memoization lint bans: switch to named type imports (`import type { ComponentProps } from "react"`).

## Behaviour

- `HotkeyButton`: the hotkey presses the button. Keydown clicks it immediately and shows the pressed state until any key is released, also when the click opened a dialog that suspends the hotkey. Holding the key clicks once (auto-repeat is ignored). The pressed state is released early if the window loses focus or `disabled` changes mid-press, because the keyup would otherwise never arrive. The Kbd hint is `aria-hidden`; `aria-keyshortcuts` announces the shortcut instead.
- `DestructiveActionButton`: red, and runs `onConfirm` only after the user confirms in a dialog. Use it for every action that deletes or cannot be undone. The dialog's hotkeys live in an `exclusive` scope that exists only while it is open, so Enter (confirm) and Escape (cancel) suspend every other hotkey, and Enter confirms even while a dialog button has focus.
- `DestructiveActionDialog`: the confirmation on its own, for a destructive action that starts somewhere other than a button, such as a context menu.
- `HotkeyContextMenuPopup` and `HotkeyContextMenuItem`: a right-click (or long-press) menu whose items show and answer to their hotkeys. While the menu is open, its `exclusive` scope suspends every other hotkey, and its hotkeys listen in the capture phase, because the menu itself takes letter keys to jump between items. A context menu is easy to miss, so offer its actions elsewhere on the page too.
- `PickerPopover`: with `numberHotkeys`, the first nine options show 1–9 and pressing the digit picks that option, even while the search input has focus (so digits can't be searched). Options can carry a `leading` icon; so can `SelectCombobox` options, and the selected one's icon shows in the closed input.
- `SearchDialog`: a search field above a list of results. The caller does the searching. The arrow keys move through the results while the field keeps focus, Enter picks one, and its `exclusive` scope suspends the page's hotkeys.
- `useIsMobile`: true on touch-first devices without a hardware keyboard (phones, most tablets), where keyboard hints are noise. jsdom has no `matchMedia`, so tests count as desktop.
- `vitest.setup.ts` runs Testing Library's `cleanup` after each test, because Vitest runs without globals and Testing Library cannot register it itself. Apps need the same setup file.
