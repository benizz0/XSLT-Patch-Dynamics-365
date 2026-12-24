# XSLT Patch for Dynamics CRM 8.2, 9.1, 9.2

[FR](README.fr.md) - **EN**

Chrome is removing native XSLT support (`XSLTProcessor`, `<?xml-stylesheet?>`).
Dynamics CRM 8.2 to 9.2 (on-premise and online, legacy web client and UCI alike) still
contains code that relies on it, especially around SSRS reports. Existing browser extensions
do not cover every case: iframes, popups, report pages.

This Dynamics solution injects an XSLT polyfill into the application's windows, with no
extension to install and no workstation to configure. The polyfill is a local fork of
[mfreed7/xslt_polyfill](https://github.com/mfreed7/xslt_polyfill) (libxslt + libxml2
compiled to WebAssembly) with Dynamics-specific fixes.

## Installation

Download the solution from the **[latest release](https://github.com/benizz0/XSLT-Patch-Dynamics-365/releases/latest)**.

Each release publishes one managed solution per Dynamics version, named
`XSLT_Patch_<version>_crm<target>_managed.zip`. The version is written with `_`
(`1_0_0_10` for `1.0.0.10`), and `crm<target>` is the Dynamics version without the dot:

| Asset | For |
|-------|-----|
| `..._crm82_managed.zip` | CRM 8.2 |
| `..._crm91_managed.zip` | Dynamics 9.0 and 9.1 on-premise |
| `..._crm92_managed.zip` | Dynamics 365 online (9.2) |

The `crm82` package can also be imported into 9.x, but without the UCI global bar button:
on 9.x, use `crm91` on-premise and `crm92` online.

1. Settings > Solutions > Import, then choose the zip for your target.
2. Publish all customizations.
3. Check: open a grid, then run a report. In the console (F12):
   `bnz.XsltPatch.diagnostics()`.

> **Note:** after importing or updating the solution, you may need to reload the Dynamics
> tab, or even clear the browser cache (Ctrl+F5, or Ctrl+Shift+Del). A tab opened before the
> import keeps the old command bar, and the browser may serve an old version of the web
> resources.

**The base language of the solution is French (1036).** For an org with a different base
language, build the package in that language: see
[Changing the base language](#changing-the-base-language).

## Tests on a real org

"Tested" means tried on a real org, not only on the
[test bench](#testing-without-dynamics). "Not yet" means nobody has tried that version; it is
not a failure.

| Dynamics version | On-prem / online | Repository version | Tested | Features tested |
|------------------|------------------|--------------------|--------|-----------------|
| 9.2 | Online | [1.0.1.2](https://github.com/benizz0/XSLT-Patch-Dynamics-365/releases/tag/1.0.1.2) | Not yet | |
| 9.2 | Online | [1.0.0.9](https://github.com/benizz0/XSLT-Patch-Dynamics-365/releases/tag/1.0.0.9) | ✅ | Advanced Find, sharing, form editing, view editing, SSRS, mailbox editing |
| 9.1 | On-prem | [1.0.1.2](https://github.com/benizz0/XSLT-Patch-Dynamics-365/releases/tag/1.0.1.2) | ✅ | Advanced Find, sharing, form editing, view editing, SSRS, role management, SLA, mailbox editing |
| 9.0 | On-prem | [1.0.1.2](https://github.com/benizz0/XSLT-Patch-Dynamics-365/releases/tag/1.0.1.2) | Not yet | |
| 8.2 | On-prem | [1.0.1.2](https://github.com/benizz0/XSLT-Patch-Dynamics-365/releases/tag/1.0.1.2) | Not yet | |
| 8.2 | On-prem | [1.0.0.9](https://github.com/benizz0/XSLT-Patch-Dynamics-365/releases/tag/1.0.0.9) | ✅ | Advanced Find, sharing, form editing, view editing, SSRS, mailbox editing |

> Test reports and feedback on any version are welcome, whether the test passed or failed:
> [open an issue](https://github.com/benizz0/XSLT-Patch-Dynamics-365/issues/new?template=test-report.yml)
> with the Dynamics version, on-prem or online, the repository version and the features tested.

## How it works

An "XSLT Patch" button is added to the application ribbon: grids, forms and subgrids of every
entity, Advanced Find, pages without an entity (`BasicHomeTab`) and the UCI global bar (9.x
packages only: it does not exist in 8.2). The button itself does almost nothing. What matters
is its **Enable rule** (`CustomRule`): Dynamics evaluates it every time a command bar is
displayed, and that is what starts the patch.

1. **Detection.** The rule calls `bnz.XsltPatch.Ribbon.enable`. The loader goes up to the
   root window (same origin), then walks through every accessible window. For each one, it
   checks whether an `XSLTProcessor` works and whether the page contains XSLT: an
   `<?xml-stylesheet?>` instruction, elements in the XSL namespace, an SSRS report URL.
2. **Loading the fork.** If there is no usable `XSLTProcessor`:
   - page with XSLT, or report page: the polyfill (`bnz_/xsltpatch/xsltpolyfill.js`, about
     1.4 MB) is downloaded once, then run in the window;
   - otherwise, the loader installs a **lazy stub**. The first `new XSLTProcessor()` installs
     the real polyfill synchronously, downloading it if the background preload (`prefetch`)
     has not finished. A page that never uses XSLT therefore never runs the polyfill.
3. **Polyfill.** `window.XSLTProcessor` is replaced in the window (its own JS realm).
   Existing Dynamics code works unchanged.
4. **Watching ("99").**
   - `window.open` is intercepted in every window of the tab. The popup receives the stub and
     a copy of the loader **while it is still on `about:blank`**. The browser reuses that
     `Window` for the first page loaded, which therefore sees the patch from its very first
     script. The copy then watches the popup, its iframes and its own popups, even if the
     popup's ribbon never loads. This covers UCI → Advanced Settings → Advanced Find.
   - Iframes are tracked in three ways: an `appendChild`/`insertBefore` hook (synchronous stub
     before navigation), a `MutationObserver` and the `load` event.
   - The whole window tree is swept continuously: every 25 ms after a window opens, every
     400 ms the rest of the time.
   - An Advanced Find window found **already loaded** without XSLT is reopened once by its
     opener, this time watched from `about:blank`.
   - A `/_static/css/<language>/…` stylesheet that returns 404 (as `cui.css` does in 1036
     online) is supplemented with its 1033 copy: without it, the legacy ribbon renders as
     plain text.

The Enable rule returns `false`, so the button is hidden in UCI. In the legacy web client,
where a disabled button stays visible, the loader hides it. In diagnostic mode, the button is
enabled and shows the state of the patch.

## Structure

```text
.
├─ solution/
│  ├─ solution.config.json   # name, version, publisher (bnz), languages, 8.2/9.1/9.2 targets, web resources (fixed GUIDs)
│  ├─ templates/             # Solution.xml, Customizations.xml (with {{...}} tokens)
│  ├─ ribbon/RibbonDiffXml.xml  # application ribbon: button, command, Enable rule
│  └─ reference/9.2/         # original raw export (metadata baseline)
├─ src/
│  ├─ loader/                # loader, in ES5; concatenated in name order -> bnz_/xsltpatch/loader.js
│  └─ polyfill/              # Dynamics wrapper around the fork (prelude/postlude)
├─ vendor/xslt_polyfill/     # local fork of upstream (+ dist/xslt-wasm.js, emscripten glue)
│  ├─ UPSTREAM.json          # original commit and version
│  └─ DYNAMICS_PATCHES.md    # applied fixes and backlog (in French)
├─ scripts/                  # build, zip, test server, autotest, release, fork status
├─ .github/workflows/        # CI (tests) and Release (tag + managed solutions)
├─ test/harness/             # test bench without Dynamics (simulated Xrm, iframe, SSRS, Advanced Find)
├─ CHANGELOG.md              # solution version history (in French)
├─ build/                    # (generated) ready-to-use web resources
└─ dist/                     # (generated) solution .zip files + unpacked version per target
```

## Requirements

- Node.js 18 or later (tested with Node 24).
- For `npm test`: Chrome or Edge installed (otherwise, set `BROWSER=<path>`).
- No need for emscripten: the WASM glue is versioned in the fork. libxslt only has to be
  recompiled to change `src/transform.c`, see the fork's README.

## Building the solution

```powershell
npm install
npm run build              # dist/XSLT_Patch_<version>_crm82.zip, ..._crm91.zip, ..._crm92.zip
npm run build:82           # a single target
node scripts/build.mjs --version 1.0.1.0
node scripts/build.mjs --managed           # managed solutions (..._managed.zip)
node scripts/build.mjs --base-language 1033   # base language of the target org (default: 1036)
node scripts/build.mjs --out C:\temp\xslt     # destination folder of the zips (default: dist/)
node scripts/build.mjs --target 9.2 --out .\test.zip   # exact zip name, single target
npm run build:dev          # unminified polyfill (debug)
npm run size               # polyfill size: raw, gzip, brotli, per wasm encoding
.\scripts\build.ps1 -Target 8.2 -Version 1.0.1.0   # PowerShell equivalent
```

| Target | For | Differences |
|--------|-----|-------------|
| `8.2` | CRM 8.2 (can also be imported into 9.x) | `SolutionPackageVersion="8.2"`, no `behavior` on RootComponents, no `CustomControls` or `EntityDataProviders`, no `OrganizationVersion`/`OrganizationSchemaType` on the root of `customizations.xml`, no UCI global bar button (`Mscrm.GlobalTab`), `generatedBy="OnPremise"`. When imported into 9.x, it therefore does not cover the UCI global bar: prefer the 9.x package |
| `9.1` | 9.0 and 9.1 on-premise | same as `9.2`, with `SolutionPackageVersion="9.1"` and `generatedBy="OnPremise"` |
| `9.2` | online (9.2) | metadata identical to the reference export, including `generatedBy="CrmLive"` |

By default, the solution is **unmanaged**. `--managed` produces a **managed** solution
(`<Managed>1</Managed>`, `_managed` suffix). Those are the ones published in the GitHub
releases. A managed solution cannot be exported and is uninstalled as a whole.

**Before each delivery, increment the version** (`solution.config.json` or `--version`) and
update [CHANGELOG.md](CHANGELOG.md). The version is used as a cache-buster (`?ver=`) for the
web resources. The loader sends it as an integer, in every package
(`1.0.0.10` becomes `1000010`, `1.0.1.0` becomes `1000100`).

A locally built solution is imported as described in [Installation](#installation).

### Changing the base language

1. **Find the base language of the org.** In a browser signed in to the org, open
   `<org URL>/api/data/v9.2/organizations?$select=languagecode`, replacing `v9.2` with the
   version of the org (`v8.2`, `v9.0`, `v9.1`). `languagecode` is the language identifier
   (LCID): `1033` for English, `1036` for French, `1031` for German.
2. **Run the build** with that LCID, for the target of the org (`8.2`, `9.1` or `9.2`, see the
   table in [Installation](#installation)):

   ```powershell
   npm install
   node scripts/build.mjs --managed --target 9.2 --base-language 1033 --out C:\temp\xslt-1033.zip
   # PowerShell equivalent
   .\scripts\build.ps1 -Managed -Target 9.2 -BaseLanguage 1033 -Out C:\temp\xslt-1033.zip
   ```

3. **Import the zip** it wrote, here `C:\temp\xslt-1033.zip`.

The zip name does not contain the language: without `--out`, two builds in different languages
overwrite each other in `dist/`. `--out` only receives the zips, the unpacked version stays in
`dist/`. A value ending with `.zip` is the exact file name, replaced if it exists. It needs a
single target (`--target`), otherwise the build fails.

There is no need to edit `solution/solution.config.json`. It holds the defaults and the texts:

- `baseLanguage`: base language when `--base-language` is not given;
- `labelLanguages`: languages of the ribbon labels. The base language is always added;
- `labels`: `default` holds every text, short and in English. An entry per LCID (`"1036"`)
  translates all or part of them. A language without a translation gets the `default` text.

## Configuration and diagnostics

The default behaviour is set in `src/loader/10-config.js`. It can be overridden without
redeploying, one workstation at a time, through `localStorage` (same origin as the org):

```js
// F12 console on the org (in the window concerned, e.g. the Advanced Find popup)
copy(bnz.XsltPatch.report());   // JSON report (windows, XSLT errors, includes) to the clipboard
bnz.XsltPatch.setDebug(true);   // logs + visible button, reload needed
localStorage.setItem('bnz.xsltpatch.config', JSON.stringify({ mode: 'off' }));  // kill switch
localStorage.removeItem('bnz.xsltpatch.config');
```

| Key | Default | Effect |
|-----|---------|--------|
| `mode` | `auto` | `auto`: polyfill only if `XSLTProcessor` is missing or broken. `always`: everywhere (tests). `off`: does nothing. |
| `debug` | `false` | `[bnz.XsltPatch]` console logs, warnings included. The only log channel: outside debug, the loader writes nothing (a failing Enable rule leaves no trace). |
| `showButton` | `false` | Enables the diagnostics button. |
| `hideLegacyButton` | `true` | Hides the disabled button in the legacy web client. |
| `watchFrames`, `watchPopups` | `true` | Tracking of iframes and `window.open`. |
| `propagateToPopups` | `true` | Copy of the loader evaluated in each tracked popup. |
| `adoptOpener` | `true` | A popup that starts late hands over to its opener, which can reopen it. |
| `prefetch` | `true` | Background preload of the polyfill at startup. |
| `ssrsUrlPatterns` | `/crmreports/`, `reserved.reportviewerwebcontrol.axd`, `/reportserver` | URLs that receive the polyfill immediately. |
| `advancedFindUrlPatterns` | `pagetype=advancedfind`, `/advancedfind/` | Same, for Advanced Find. |
| `reloadIfMissedPatterns` | same as Advanced Find | Pages reopened or reloaded once if they were loaded before the patch. |
| `sweepFastMs` / `sweepSlowMs` / `burstMs` | 25 / 400 / 15000 | Timing of the window sweep. |
| `cssFallbackLcid` | `'1033'` | Fallback language for a stylesheet that returns 404 (`''`: disabled). |
| `cssFallbackPatterns` | `/_static/css/` | URL prefixes followed by a language segment, covered by the fallback (e.g. `cui.css`, legacy ribbon). |

The report and the diagnostics dialog also show how the polyfill was served
(`polyfillTransfer`, issue #18): encoding (`contentEncoding`, read from `Content-Encoding` or,
on Chrome 158, which hides that header, from `X-Content-Encoding-Over-Network`), Resource
Timing sizes, duration and number of full downloads in the tab (`count` at 2: preload and stub
running concurrently). Chrome 158 does not expose the compressed size: `encodedBodySize` holds
the decoded size there. With the reported encoding, `npm run size` gives the size actually
transferred.

## Testing without Dynamics

```powershell
npm test          # build --check then headless autotest (Chrome/Edge)
npm run serve     # http://127.0.0.1:8282/: manual test bench
npm run serve -- --no-compress   # uncompressed web resources (on-premise without IIS compression)
```

The bench removes `XSLTProcessor` to simulate Chrome without XSLT. Recent Chrome versions, 158
for example, no longer have XSLT anyway. It also provides a fake `Xrm` and a fake AMD `define`
(like RequireJS). Cases covered:

- lazy stub in the main window;
- dynamically added iframe;
- `/crmreports/viewer/` popup;
- Advanced Find (`main.aspx?pagetype=advancedfind` with an `AdvFind.aspx` iframe that calls
  XSLT during parsing);
- settings only → Advanced Find chain;
- recovery of an Advanced Find window opened without the patch noticing;
- legacy ribbon `cui.css` returning 404 in the user's language, replaced with the 1033 copy;
- measurement of the polyfill download (encoding, sizes). The server compresses web resources
  (br, otherwise gzip) like Dynamics online; with the environment variable
  `BNZ_NO_COMPRESS=1`, `npm test` replays the bench without compression.

The version history is in [CHANGELOG.md](CHANGELOG.md) (in French). This bench does not replace
a test on a real org, whether 8.2 or 9.2.

## Known limitations

- **First navigation only.** `about:blank` is only reused for the first navigation of a popup
  or iframe. Later navigations (link, reload, iframe whose `src` changes) depend on the 25 ms
  sweep. A page that calls XSLT as early as its `<head>` can then run before the patch.
- An Advanced Find window opened from a window where the loader never ran, and whose ribbon
  does not load, is not fixed. Example: a settings only tab opened by direct URL, on a page
  without a command bar.
- Popups opened with `noopener` are not tracked.
- `document()` does not work in synchronous calls (backlog DYN-101). `xsl:include` and
  `xsl:import` are resolved by synchronous XHR and copied into the stylesheet (DYN-006).
  `xsl:apply-imports` then has nothing left to apply.
- A CSP without `'wasm-unsafe-eval'` blocks the polyfill.
- The other upstream limitations apply: see `vendor/xslt_polyfill/README.md`.

The Dynamics fixes (applied and planned) are listed in
[vendor/xslt_polyfill/DYNAMICS_PATCHES.md](vendor/xslt_polyfill/DYNAMICS_PATCHES.md) (in French).

## Features affected by the XSLT removal

Dynamics features known to break, partly or completely, in a browser without XSLT. The list is
not exhaustive: according to Microsoft, any feature of the legacy web client may show up blank
or incomplete.

| Feature | Edition | Reported by | Tested with the patch |
|---------|---------|-------------|-----------------------|
| Advanced Find | All (online: mitigation exists) | Microsoft | ✅ |
| Form editing | On-prem | Microsoft | ✅ |
| Role management | On-prem | Microsoft | ✅ |
| SSRS reports (Report Viewer) | All | Microsoft | ✅ |
| Report Wizard | All | Microsoft | Not yet |
| Dashboard editing | On-prem (online: unknown) | Microsoft, Dynamics forum | Not yet |
| View editing | On-prem | Personally observed | ✅ |
| Web resource editing | On-prem | Personally observed | Not yet |
| Mailbox editing | All (online: mitigation exists) | Personally observed | ✅ |
| Sharing | All | Personally observed | ✅ |
| SLA | On-prem | Personally observed | ✅ |

**Edition** is where the feature breaks: `On-prem`, `Online` or `All` (both).

✅ means tested on at least one real org: the versions are in
[Tests on a real org](#tests-on-a-real-org). To report a test or another affected feature,
[open an issue](https://github.com/benizz0/XSLT-Patch-Dynamics-365/issues/new?template=test-report.yml).

## Licences

- Code in this repository: BSD-3-Clause ([LICENSE](LICENSE)).
- `vendor/xslt_polyfill`: local fork of
  [mfreed7/xslt_polyfill](https://github.com/mfreed7/xslt_polyfill) (version and commit in
  [UPSTREAM.json](vendor/xslt_polyfill/UPSTREAM.json)). BSD-3-Clause, © 2025 Mason Freed
  ([LICENSE](vendor/xslt_polyfill/LICENSE)).
- `vendor/xslt_polyfill/dist/xslt-wasm.js`: taken from the npm package
  [xslt-polyfill](https://www.npmjs.com/package/xslt-polyfill) of the same version, same licence.
- [libxml2](https://gitlab.gnome.org/GNOME/libxml2) and
  [libxslt](https://gitlab.gnome.org/GNOME/libxslt) (GNOME projects, embedded in the WASM):
  MIT licence.
- [Emscripten](https://github.com/emscripten-core/emscripten) (JavaScript glue for the WASM):
  MIT / University of Illinois NCSA licence.
- [terser](https://github.com/terser/terser) (minification at build time, not shipped):
  BSD-2-Clause.
