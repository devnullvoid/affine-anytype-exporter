# AGENTS

## Purpose

This repo exists to convert AFFiNE `.affine` SQLite exports into Markdown/Obsidian-style vaults that import cleanly into Anytype.

## Current behavior

- Reads AFFiNE snapshots directly from SQLite
- Decodes snapshot blobs as Yjs updates
- Exports one Markdown file per page
- Writes attachments/blobs into `assets/`
- Can optionally create a zip archive of the generated vault
- Converts linked docs to wiki links
- Converts bookmarks to Markdown links
- Converts AFFiNE database blocks to Markdown tables when the row model is recoverable
- Prefers AFFiNE `journal` metadata for untitled journal pages
- Falls back to the first meaningful block text for untitled non-journal pages
- Skips completely empty untitled pages

## Important constraints

- Do not commit generated exports, source `.affine` files, or any vault contents from real workspaces
- Treat all input workspaces as potentially sensitive
- Keep the repo limited to code, docs, tests, and safe sample artifacts if ever added
- Preserve ASCII unless a file already requires something else

## Validation workflow

After changing the exporter:

1. Run:
   `node ./bin/export-affine-to-markdown.mjs /path/to/workspace.affine /path/to/output-vault`
2. Spot-check:
   - normal titled pages
   - untitled journal pages
   - linked-doc pages
   - image pages
   - database/table pages
3. Confirm no raw doc IDs are used as filenames unless there is truly no recoverable title/date
4. Confirm no generated vaults are staged for commit

## Known limitations

- Some AFFiNE block types may still degrade to placeholders
- Database export is best-effort and depends on recoverable row/cell structure
- The script currently targets practical Anytype import, not full AFFiNE fidelity
