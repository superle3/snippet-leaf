# Changelog

## 0.1.6 (2026-12-17)

- Only enable conceal when enabled.

## 0.1.5 (2026-12-05)

- Pull changes from latex suite 1.14.0-1.14.6
- Add support for markdown in overleaf as they now have an experimental markdown editor

### Settings

- `autofractionSpaceSymbols`: symbols like greek that can have a space after them such that `1\cdot 2/` expands to `\frac{1 \cdot 2}{}`
- `concealMaps`: added a key `function_macros` in which macro concealment can be turned on/off like `operators`, so if you don't like the concealment of `\set` you can turn that off.
- `concealLogLevel`: `off` or `verbose`, should only be turned on for bug reports

## 0.1.4 (2026-10-29)

- Compressed keys concealmaps and textmacros weren't being uncompressed causing them not to be saved.

## 0.1.3 (2026-10-28)

- Only enable conceal, color brackets and highlighting brackets when enabled.
- Remove unnecessary valibot code from settings_bundle userscript, keeping only the settings and the loading of the settings.
- Add ui for missing settings.

## 0.1.2 (2026-10-19)

- fix: only run visual snippets on their trigger key (by @Andr3wPearce in https://github.com/superle3/snippet-leaf/pull/34)
- pull upstream changes from 1.13.0-1.14.0

### Added settings

```ts
type Added = {
    snippetIMEVersion: boolean;
    /** json stringified version of the latex suite conceal maps */
    concealMaps: string;
    reverseTaboutTrigger: string;
    /** json stringified version of the latex suite text macros, e.g. `text` and `restricted` */
    textMacros: string;
};
```

## 0.1.1 (2026-09-14)

### Bug fixes

- Wrong compiler options for typescript cause the settings editor not to load
- Settings weren't reloaded due to nested codemirror compartments.

## 0.1.0 (2026-09-09)

- pull upstream changes from 1.9.8 - 1.13.0

### Settings added

```ts
type addedSettings = {
    taboutExitEquationOnlyOnEOL: true;
    taboutClosingSymbols: "), ], \\rbrack, \\}, \\rbrace, \\rangle, \\rvert, \\rVert, \\rfloor, \\rceil, \\urcorner, }";
    matrixShortcutsMacroNames: "eqnarray";
    snippetsTrigger: "Tab";
    snippetNextTabstopTrigger: "Tab";
    snippetPreviousTabstopTrigger: "Shift-Tab";
    autofractionTrigger: "/";
    matrixShortcutsCellTrigger: "Tab";
    matrixShortcutsNewlineTrigger: "Enter";
    matrixShortcutsExitTrigger: "Shift-Enter";
    taboutTrigger: "Tab";
};
```

## 0.0.13 (2026-05-25)

### Features

- Add a keymap to toggle the features/conceal temporarily.

## 0.0.12 (2026-05-18)

### Features

- Only when the settings bundle changes, will the version be updated. This doesn't always mean a new setting was added as in this case the userscript banner was added to the settings bundle. Though any time a new setting is added, it will be clearly stated in the releases of that version.

### Bug fixes

- Fix math bounds computation for inline math `$$`

## 0.0.11 (2026-04-23)

### Features

- Add support for greasemonkey

## 0.0.7 (2026-03-18)

### Bug fixes

- Recognize dollar inline math correctly (#26).

## 0.0.6 (2025-12-18)

### Bug fixes

- Don't override codemirror theme to dark and adhere to codemirror theme syntax of `light` and `dark`

## 0.0.5 (2025-11-10)

### Bug fixes

- Adhere to new `manifest.json` standard.

## 0.0.4 (2025-11-09)

### New features

- Optimized snippet detection and expansion
- Optimized concealment

### Bug fixes

- Bounds are detected correctly for `$$` and `\begin{...} \end{...}` such that you can still type `\begin{array}[]{cc}... \end{array}`

### Breaking changes

- changed id in `manifest.json` so when installing a new version it doesn't override the previous one. (id was nonsensical at first).

## 0.0.3 (2025-09-11)

### Bug fixes

- Fix OOM bug. The extension kept trying to get the settings and with that causing an update which made it ask settings again.

### New features

- Show small message that settings are loaded.
- Debounce the settings listener, such that the storage qoute doesn't get used up.

## 0.0.2 (2025-09-10)

### Bug fixes

- Export the objects needed to run this as an codemirror extension

### New features

- Delay the error message given when editing snippets.

## 0.0.1 (2025-08-26)

Initial Release

A self-signed extension file will be provided. The extension
will (hopefully) be uploaded later on AMO and the chrome extension store.

### New features

- Snippet engine
    - snippet config in typescript
    - Auto-fraction
    - Math context adjusted for latex
    - Snippet variables in json5
- Keymaps:
    - Matrix shortcuts
    - Tabout
- Highlighting and colorizing brackets
- Concealment of math equations with possible delayed reveal
- Settings
    - TypeScript (es2015) instead of javascript and custom hovertooltip for
      jsdoc documentation.

### Breaking changes

- Snippet syntax changed from `$X`, `${X:placeholder}`, `[[X]]`, to `@X`, `@{X}`, `@{X:placeholder}` and `@[X]`. Where you can now escape `@` with `@@`, so you can still use all characters.

### Removed

- Math preview (not currently possible for Overleaf, therefor omitted)
