# libraries1

This repo holds local HTML libraries and the YAML templates used to make them.

## Layout

- `_app_template.yaml`, `_group_template.yaml` and `_library_template.yaml` stay at the repo root. Copy them; do not fill them in place.
- Each library is its own folder, such as `library1/`.
- Follow that library’s `AGENTS.md` for apps, groups and metadata.

## Templates

| Copy from | Place as |
| --- | --- |
| `_library_template.yaml` | `library1/_meta/_library.yaml` |
| `_group_template.yaml` | `library1/APPS/group1/_meta/_group.yaml` |
| `_app_template.yaml` | `library1/APPS/app1/_app.yaml` |

Replace the sample values after copying. Keep `schema_version: 2`.
