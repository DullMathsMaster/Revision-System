# Revision diary

The [diary](https://dullmathsmaster.github.io/Revision-System/) runs on GitHub Pages. Use the personal access key for quick entry or sign in through Google admin for the dashboard. The dashboard can switch to the quick-entry view.

- Set an estimated duration in minutes and start the digital timer. The surrounding ring tracks elapsed time against that estimate and the clock keeps counting when the estimate is exceeded. Pause, resume or finish a session. Use **Log time** for a completed interval, including overnight sleep. Each day displays entries in chronological order.
- Select **Month** to see dated activity previews. Select a date for its full timeline. The admin chart shows the distribution of recorded time for the selected month or day.
- Add a university module through **Add module** at the bottom of **Revision cards → Browse modules**. Review cards and module totals in place.
- The encrypted diary saves locally first and synchronizes on unlock, after edits, on reconnect, and periodically while open. Open a device holding older local records once to merge them. Check the sync status before switching devices. Conflicting edits remain local until resolved using **Resolve conflicting edits**.
- The live key-protected endpoint supports password-only devices. With only the owner deployment configured, synchronization uses the signed-in Google account in an embedded frame. Browser privacy settings can prevent that frame from using the Google session.
- With the Sheets/Calendar deployment enabled, the private Revision diary spreadsheet holds the encrypted snapshot plus readable entries, activities, revision cards and reflections. Completed intervals appear in the dedicated Revision diary calendar. Updates flow from the diary to Google. Reopening the dashboard also checks for pending updates.

## Bulk import revision cards

Save a JSON file with a module name and question–answer pairs.

```json
{
  "module": "Parallel Scientific Computing",
  "cards": [
    {"question": "What is a barrier?", "answer": "A point where workers wait for one another."}
  ]
}
```

Set the `REVISION_DIARY_KEY` environment variable to your personal access key and run `node scripts/import-cards.mjs cards.json` with Node.js 22 or later. Add `--dry-run` to preview what will be added. The importer skips cards already present and preserves their review progress. The imported cards appear after the diary syncs.

To integrate with another Node.js program, import `importCards` from `scripts/import-cards.mjs` and call it with `{ endpoint, accessKey, moduleName, cards }`. It uses the authenticated sync URL in `config.js` and returns the number of cards added and skipped.

## Deployment

Publish the root of main on GitHub Pages. Deploy apps-script/Code.gs privately with the two secret placeholders substituted in the Google editor. ADMIN_URL identifies the owner-only Google deployment. CLOUD_URL can identify a separate deployment available to password-only devices. Each sync request to that deployment must pass a credential derived from the high-entropy diary key. Never publish the secrets or the substituted script. Keep the same encryption key, storage name and snapshot format when updating existing diaries.

For the Sheets/Calendar sync deployment, load apps-script/Sync.gs.template by itself in the same Apps Script project, substituting the authenticated sync credential’s SHA-256 verifier locally. Run setupDiary as the owner and approve the requested Sheets and Calendar access. Publish a new version of the existing sync deployment, keeping the owner deployment pinned to its owner-only version. Existing property-based snapshots are read during migration. The client can continue syncing its diary with the earlier endpoint while Google setup is pending.

## Private study packs

From Dashboard → Revision cards → Browse modules, choose the matching module and **Import study pack**. Preview a local JSON file, then import and wait for Synced. The pack stays inside the encrypted diary and cards use its existing Sheets projection. Keep personal files outside the public Pages checkout.

```json
{
  "module": "Example module", "id": "unit-a", "title": "First unit",
  "sections": [{"title":"Indexing","topic":"Arrays","source":"Lecture 1","blocks":[{"label":"Origin","body":"The first element has index zero."}]}],
  "cards": [{"id":"origin","topic":"Arrays","kind":"Recall","question":"Which index starts a zero-based array?","answer":"Zero.","source":"Lecture 1"}]
}
```

Keep pack and card IDs stable. Reimport replaces the pack's notes and updates matching card text, retaining scheduling and omitted cards. A table block is an array of string rows with headers first. For interactive MCQs use kind MCQ, a stem and four newline-separated choices starting A through D, and an answer starting with the correct letter followed by a full stop. Test using `node scripts/study.test.mjs path-to-pack.json`.

Review schedules due cards. Practice goes through the filtered selection without recording grades. All cards includes earlier standalone cards.

## Timed study

Select **Study cards** at the top of Quick entry or Dashboard, choose a module and press **Start session**. This closes any active interval and starts a separate session even for the same module. Opening the picker or browsing the library leaves the timer alone.

**Review** records grades. **Practice** and **Notes** keep the same timer running without grading. Use **Filters** to narrow the pack, topic or question type. **End session** saves the elapsed time and returns to the diary. Browser Back leaves timing active so **Resume study** can reopen the page.

Study sessions hide elapsed time by default. **Show more** displays it and **Show less** hides it again. **Shuffle** starts a new order for the current selection. Review includes only due cards and Practice includes the whole selection. Changing modes or filters restores the normal order.

Notes use a question from the same topic for ungraded retrieval. GPU packs also have a searchable glossary and tappable definitions. Reference material includes the [GCN3 ISA, table 3.1](https://www.amd.com/content/dam/amd/en/documents/radeon-tech-docs/instruction-set-architectures/gcn3-instruction-set-architecture.pdf#page=26), [OpenCL C specification](https://registry.khronos.org/OpenCL/specs/unified/html/OpenCL_C.html), [Clang frontend](https://clang.llvm.org/index.html) and [ahead-of-time compilation](https://www.intel.com/content/www/us/en/developer/articles/technical/ahead-of-time-compilation.html).

## Interactive notes for any subject

Include a top-level `glossary` array in a private pack. Each entry has a `term`, optional `aliases` array, `definition` and `example`. Give each section a `check` object with a `question` and `answer` for the opening reveal. Use the same topic on at least one card so the section links directly into Practice.

```json
{
  "glossary": [{
    "term": "Sampling rate",
    "aliases": ["sample rate"],
    "definition": "The sampling rate tells you how often a device measures a signal each second.",
    "example": "At 500 samples per second, three seconds of sound give 1,500 readings per channel."
  }]
}
```

The diary links literal terms and aliases in notes and cards. Keep names unique within the pack. Existing GPU guides without a glossary use the built-in computing definitions. Older sections without a check reuse a topic card. The four-way classification follows [LLNL’s introduction to parallel computing](https://hpc.llnl.gov/documentation/tutorials/introduction-parallel-computing-tutorial).

### Switching devices

Use **Sync now** on the left of the navigation bar. The last sync time and Google version appear below it. After pending changes finish, both devices should show the same version. In Notes, **Reading options → Check Google copy** also compares each visible reading mark with the encrypted diary fetched from Google. Use **Resume study** to continue a running study session. If separate sessions were started offline, the later start ends the older running interval and the newer timer continues.

The diary combines compatible edits, including independent reading marks and changes to different fields. New card reviews are counted per browser. If two review schedules differ, choose the next review while keeping both counts. **Review conflicts** shows the saved Google and device values. The app checks the choices against both copies again before applying them. Timer or timeline conflicts can hold back a sync until reviewed.

Allow sync to finish before closing the page or switching devices.

## iPhone and offline access

Open the Pages URL in Safari, choose Share → Add to Home Screen, enable Open as Web App and tap Add. Open the new icon on Wi-Fi. Enter your personal access key and let the first sync finish in that installation. In Settings select **Download for offline use**. Check for **Ready offline**, confirm your modules are present, then try closing and reopening with Airplane Mode on. Keep your key available. The Google admin link needs a connection.

Offline edits go to the existing encrypted local diary. Open and unlock the same installation when connected and wait for **Synced** before switching devices. Compatible edits merge automatically. Use **Review conflicts** if both devices changed the same field. iOS can suspend an app in the background. Avoid removing the app, clearing website data or running out of storage while changes are pending.

### Updating the offline release

After editing public app assets, bump the relevant query versions in index.html. Run `node scripts/build-offline.mjs` and commit sw.js with the assets. The worker activates only after a full matching release downloads. It ignores the sync endpoint. The current page can keep running during an update. Reopen it to load the new interface.

Run `node scripts/build-offline.mjs --check` and `node --test scripts/*.test.mjs`. The isolated browser checks use Python Playwright with Chrome or WebKit installed. Run `python scripts/offline.test.py` or `python scripts/offline.test.py --webkit`. They use a temporary diary and a local sync server.
