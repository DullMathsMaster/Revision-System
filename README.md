# Daybook

A personal revision diary hosted at [Daybook](https://dullmathsmaster.github.io/Revision-System/). Open it with the personal access key or use **Google admin** in the owner account.

## Using the diary

- Choose an activity and start its timer. Pause excludes the gap, resume continues the same session, and finish closes it. Selecting an activity tile starts tracking it immediately. The timer uses timestamps and continues across reloads, locking and sleep.
- Use the date picker to revisit a day. **Log time** adds a missed interval, including overnight sleep. The timeline splits overnight time at local midnight. Edit completed intervals to correct times or add notes.
- Add university modules and other activities under **Activities**. Each module has a seven-day study chart, editable question-and-answer cards, and a review queue. **Again** returns the card in ten minutes. **Remembered** schedules it in one, three, seven, fourteen or thirty days.
- **Settings** downloads and restores encrypted diary backups. The diary saves on this browser and device. Bring a backup and the same key to move it. Google admin can also keep a private encrypted backup of up to 210 KB. Upload the downloaded file there and retrieve it from the owner account on another device. Locking or reloading removes the unlocked key from memory.

## Deployment

Static files deploy from the root of the main branch on GitHub Pages. No build is required. The separate Google Apps Script project hosts the owner admin page. The public repository contains the key verifier and deployment address. The private deployment substitutes the personal key for the placeholder in `apps-script/Code.gs`. Keep the key and live script source with that substitution outside Git.

Data is encrypted with AES-GCM using a fresh IV for each save. A 192-bit randomly generated access key supplies separately derived encryption, verification and backup credentials. The owner-only script checks the signed-in account before showing access details. Google backup requests, when configured, store encrypted snapshots with revision checks.
