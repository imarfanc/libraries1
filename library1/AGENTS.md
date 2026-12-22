# library1

Local HTML apps for practice, play and everyday tasks. Each app should open on its own, with no build step.

In ArfanHtml2, add the `library1/` folder itself. The viewer scans `APPS/` on refresh (⌘R) and serves the files locally. No server script, port setting or generated catalog is needed. Use relative URLs for assets, including files loaded with `fetch`.

## Where files go

- Library metadata lives in `_meta/`: `_library.yaml` and `svgs/favicon.svg`.
- Apps live in `APPS/`. A single app is `APPS/app1/`. A group of apps is `APPS/group1/app1/`.
- Group metadata lives in the group’s `_meta/`: `_group.yaml` and `svgs/favicon.svg`.
- An app keeps `_app.yaml`, `index.html` and `svgs/favicon.svg` in its own folder. Put extra scripts in the app folder and datasets in `data/`.

## Manifests

Copy the matching template from the repo root, then replace the sample values.

- Keep `name` the same as the folder for the library, and the same as the HTML `<title>` for an app.
- Store a favicon in `svgs/favicon.svg` and point the YAML at it.
- Quote dates as `'YYYY-MM-DD'`. Change `updated` when the file changes.
- In `_app.yaml`, list shortcuts under `keys` and saved data under `storage`, or write `storage: none`. Save in `localStorage` as `library1.<id>`.

See [Tests](APPS/test1/_meta/_group.yaml) for a group, and [Loom](APPS/loom1/_app.yaml) for an app.
