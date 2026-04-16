# AFFiNE Anytype Exporter

Small Node.js utility to extract content from an AFFiNE `.affine` export and write it as an Obsidian-style vault that Anytype can import.

Keep committed project contents limited to the exporter code and docs. Do not commit generated vaults or source workspace exports.

## What it does

- Reads the AFFiNE SQLite export directly
- Decodes `snapshots.data` as Yjs updates
- Exports one Markdown file per AFFiNE page
- Writes blobs to `assets/`
- Converts linked docs to `[[wiki links]]`
- Converts bookmarks to normal Markdown links
- Converts recoverable AFFiNE database blocks to Markdown tables
- Uses AFFiNE `journal` metadata for untitled journal entries when available
- Falls back to the first meaningful block text for untitled non-journal notes

## Current limitations

- Unsupported block types are emitted as placeholders
- The output may contain secrets if the source workspace contains them
- The exporter is designed for practical import into Anytype, not lossless AFFiNE reconstruction

## Install

```bash
cd ~/Dev/misc/affine-anytype-exporter
npm install
```

## Usage

```bash
node ./bin/export-affine-to-markdown.mjs /path/to/workspace.affine /path/to/output-vault
```

The output directory is replaced on each run.

To also create a zip next to the output directory:

```bash
node ./bin/export-affine-to-markdown.mjs /path/to/workspace.affine /path/to/output-vault --zip
```

To control the zip path explicitly:

```bash
node ./bin/export-affine-to-markdown.mjs /path/to/workspace.affine /path/to/output-vault --zip-file /path/to/export.zip
```

Example:

```bash
node ./bin/export-affine-to-markdown.mjs \
  ~/Downloads/-dev-null.void_8db1e503-f7fa-4783-9ab0-d25c9c775c46.affine \
  ~/Downloads/affine-anytype-export
```

## Notes

- Journal-style pages with no AFFiNE page title will use the stored journal date when available, for example `2024-11-18.md`
- Completely empty untitled pages are skipped
- Real workspace exports may contain credentials, personal notes, or other sensitive material

## License

MIT. See [LICENSE](./LICENSE).
