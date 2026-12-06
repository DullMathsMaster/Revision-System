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
