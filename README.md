# Revision diary

The [diary](https://dullmathsmaster.github.io/Revision-System/) runs on GitHub Pages. Use the personal access key for quick entry or sign in through Google admin for the dashboard. The dashboard can switch to the quick-entry view.

- Start, pause, resume or finish an activity timer. Use **Log time** for a completed interval, including overnight sleep. Each day displays entries in chronological order.
- Select **Month** to see dated activity previews. Select a date for its full timeline. The admin chart shows the distribution of recorded time for the selected month or day.
- Add a university module through **Add activity** or **Revision cards → Browse modules → Add module**. Review cards and module totals in place.
- The encrypted diary saves locally first and synchronizes on unlock, after edits, on reconnect, and periodically while open. Open a device holding older local records once to merge them. Check the sync status before switching devices. Conflicting edits remain local until resolved under **Sync details and backup**.
- The live key-protected endpoint supports password-only devices. With only the owner deployment configured, synchronization uses the signed-in Google account in an embedded frame. Browser privacy settings can prevent that frame from using the Google session.
- File backups remain available under **Sync details and backup**. The current Apps Script storage limit is 210 KB per encrypted snapshot.

## Deployment

Publish the root of main on GitHub Pages. Deploy apps-script/Code.gs privately with the two secret placeholders substituted in the Google editor. ADMIN_URL identifies the owner-only Google deployment. CLOUD_URL can identify a separate deployment available to password-only devices. Each sync request to that deployment must pass a credential derived from the high-entropy diary key. Never publish the secrets or the substituted script. Keep the same encryption key, storage name and snapshot format when updating existing diaries.

The live sync deployment is a separate immutable Apps Script version in the same project. It contains only the sync routes and shared storage functions. Its POST handler checks the SHA-256 verifier of the incoming sync credential before accessing storage. Its GET handler returns plain status text. The editor retains the owner implementation for owner-only deployments.
