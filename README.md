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

## Current limitations

- AFFiNE database blocks are only summarized, not converted to full tables
- Unsupported block types are emitted as placeholders
- The output may contain secrets if the source workspace contains them

## Install

```bash
cd ~/Dev/misc/affine-anytype-exporter
npm install
```

## Usage

```bash
node ./bin/export-affine-to-markdown.mjs /path/to/workspace.affine /path/to/output-vault
```

Example:

```bash
node ./bin/export-affine-to-markdown.mjs \
  ~/Downloads/-dev-null.void_8db1e503-f7fa-4783-9ab0-d25c9c775c46.affine \
  ~/Downloads/affine-anytype-export
```
