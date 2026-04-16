#!/usr/bin/env node

import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import sqlite3 from 'sqlite3';
import * as Y from 'yjs';
import yazl from 'yazl';

function openDb(filename) {
  return new sqlite3.Database(filename, sqlite3.OPEN_READONLY);
}

function dbAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

function dbClose(db) {
  return new Promise((resolve, reject) => {
    db.close(err => (err ? reject(err) : resolve()));
  });
}

function sanitizeFileName(name, fallback) {
  const cleaned = (name || fallback || 'Untitled')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback || 'Untitled';
}

function uniqueFileName(baseName, seen) {
  let candidate = baseName;
  let counter = 2;
  while (seen.has(candidate.toLowerCase())) {
    candidate = `${baseName} ${counter}`;
    counter += 1;
  }
  seen.add(candidate.toLowerCase());
  return candidate;
}

function textValue(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value?.toString === 'function' && value.toString !== Object.prototype.toString) {
    return value.toString();
  }
  return '';
}

function normalizeWhitespace(value) {
  return textValue(value).replace(/\s+/g, ' ').trim();
}

function summarizeTitle(value) {
  const text = normalizeWhitespace(value);
  if (!text) return '';
  if (text.length <= 72) return text;
  const words = text.split(' ');
  const short = [];
  for (const word of words) {
    if (`${short.join(' ')} ${word}`.trim().length > 72 || short.length >= 12) break;
    short.push(word);
  }
  const summary = short.join(' ');
  return summary ? `${summary}...` : `${text.slice(0, 69)}...`;
}

function indent(depth) {
  return '  '.repeat(Math.max(0, depth));
}

function headingPrefix(type) {
  const match = /^h([1-6])$/.exec(type || '');
  return match ? `${'#'.repeat(Number(match[1]))} ` : '';
}

function listMarker(type, order, checked) {
  if (type === 'numbered') return `${order || 1}. `;
  if (type === 'todo') return checked ? '- [x] ' : '- [ ] ';
  if (type === 'toggle') return '- ';
  return '- ';
}

function ensureBlankLine(lines) {
  if (lines.length === 0) return;
  if (lines[lines.length - 1] !== '') lines.push('');
}

function extFromMime(mime) {
  const known = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/svg+xml': '.svg',
    'application/pdf': '.pdf',
  };
  return known[mime] || '';
}

function escapeTableCell(value) {
  return textValue(value).replace(/\|/g, '\\|').replace(/\n/g, '<br>');
}

function columnDisplayName(column, index) {
  if (column?.name) return textValue(column.name);
  if (column?.type === 'title') return index === 0 ? 'Title' : 'Title';
  return textValue(column?.id) || `Column ${index + 1}`;
}

function formatDatabaseCellValue(cell, column) {
  if (!cell || typeof cell !== 'object') return '';
  const value = cell.value;
  if (value == null) return '';

  if (column?.type === 'multi-select') {
    const options = new Map(
      (column?.data?.options || []).map(option => [option.id, option.value])
    );
    if (Array.isArray(value)) {
      return value.map(item => options.get(item) || textValue(item)).join(', ');
    }
  }

  if (Array.isArray(value)) {
    return value.map(item => textValue(item)).join(', ');
  }

  if (typeof value === 'object') {
    return JSON.stringify(value);
  }

  return textValue(value);
}

function parseArgs(argv) {
  const positionals = [];
  let shouldZip = false;
  let zipFile = '';

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--zip') {
      shouldZip = true;
      continue;
    }
    if (arg === '--zip-file') {
      zipFile = argv[index + 1] || '';
      index += 1;
      continue;
    }
    positionals.push(arg);
  }

  return {
    input: positionals[0],
    outputDir: positionals[1],
    shouldZip,
    zipFile,
  };
}

async function collectFiles(rootDir, currentDir = rootDir) {
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(rootDir, fullPath)));
      continue;
    }
    if (entry.isFile()) {
      files.push({
        fullPath,
        relativePath: path.relative(rootDir, fullPath).split(path.sep).join('/'),
      });
    }
  }

  return files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

async function createZipArchive(sourceDir, zipPath) {
  await fs.mkdir(path.dirname(zipPath), { recursive: true });
  await fs.rm(zipPath, { force: true });

  const zipfile = new yazl.ZipFile();
  const output = createWriteStream(zipPath);
  const done = new Promise((resolve, reject) => {
    output.on('close', resolve);
    output.on('error', reject);
    zipfile.outputStream.on('error', reject);
  });

  zipfile.outputStream.pipe(output);

  const files = await collectFiles(sourceDir);
  for (const file of files) {
    zipfile.addFile(file.fullPath, file.relativePath);
  }

  zipfile.end();
  await done;
}

function collectDocProperties(updateBytes) {
  const ydoc = new Y.Doc();
  Y.applyUpdate(ydoc, new Uint8Array(updateBytes));
  const propertiesByDocId = new Map();

  for (const docId of ydoc.share.keys()) {
    const map = ydoc.getMap(docId);
    if (!map?.size) continue;
    const props = {};
    for (const [key, value] of map.entries()) {
      props[key] = value?.toJSON?.() ?? value;
    }
    propertiesByDocId.set(docId, props);
  }

  return propertiesByDocId;
}

function blockTextForTitle(block) {
  if (!block) return '';
  const flavour = block['sys:flavour'];
  if (flavour === 'affine:paragraph' || flavour === 'affine:list' || flavour === 'affine:code') {
    return normalizeWhitespace(block['prop:text']);
  }
  if (flavour === 'affine:bookmark') {
    return normalizeWhitespace(block['prop:title'] || block['prop:url']);
  }
  if (flavour === 'affine:database') {
    return normalizeWhitespace(block['prop:title']);
  }
  return '';
}

function firstMeaningfulText(blockId, blocksById) {
  const block = blocksById.get(blockId);
  if (!block) return '';

  const ownText = blockTextForTitle(block);
  if (ownText) return ownText;

  for (const childId of block['sys:children'] || []) {
    const childText = firstMeaningfulText(childId, blocksById);
    if (childText) return childText;
  }

  return '';
}

function renderDatabaseSummary(block, blocksById, lines, depth) {
  const title = textValue(block['prop:title']) || 'Database';
  const columns = Array.isArray(block['prop:columns']) ? block['prop:columns'] : [];
  const rowIds = Array.isArray(block['sys:children']) ? block['sys:children'] : [];
  const extraColumns = columns.filter(column => column?.type !== 'title');
  ensureBlankLine(lines);
  lines.push(`${indent(depth)}## ${title}`);

  if (rowIds.length) {
    const tableColumns = [{ name: 'Title', synthetic: true }, ...extraColumns];
    lines.push(
      `${indent(depth)}| ${tableColumns.map(column => escapeTableCell(column.name || columnDisplayName(column))).join(' | ')} |`
    );
    lines.push(
      `${indent(depth)}| ${tableColumns.map(() => '---').join(' | ')} |`
    );

    const cells = block['prop:cells'] || {};
    for (const rowId of rowIds) {
      const rowBlock = blocksById.get(rowId);
      const rowTitle = textValue(rowBlock?.['prop:text']) || rowId;
      const rowCells = cells[rowId] || {};
      const values = [rowTitle];
      for (const column of extraColumns) {
        values.push(formatDatabaseCellValue(rowCells[column.id], column));
      }
      lines.push(`${indent(depth)}| ${values.map(escapeTableCell).join(' | ')} |`);
    }
    lines.push('');
  } else if (columns.length) {
    lines.push(`${indent(depth)}Columns: ${columns.map((col, index) => columnDisplayName(col, index)).join(', ')}`);
    lines.push('');
  }
}

function renderBlock(blockId, blocksById, lines, depth, ctx) {
  const block = blocksById.get(blockId);
  if (!block) return;

  const flavour = block['sys:flavour'];
  const children = Array.isArray(block['sys:children']) ? block['sys:children'] : [];

  if (
    flavour === 'affine:surface' ||
    flavour === 'affine:note' ||
    flavour === 'affine:page'
  ) {
    for (const childId of children) {
      renderBlock(childId, blocksById, lines, depth, ctx);
    }
    return;
  }

  if (flavour === 'affine:paragraph') {
    const type = block['prop:type'] || 'text';
    const text = textValue(block['prop:text']);
    if (!text && children.length === 0) {
      lines.push('');
      return;
    }
    if (type === 'quote') {
      lines.push(`${indent(depth)}> ${text}`);
    } else {
      lines.push(`${indent(depth)}${headingPrefix(type)}${text}`);
    }
    lines.push('');
    for (const childId of children) {
      renderBlock(childId, blocksById, lines, depth + 1, ctx);
    }
    return;
  }

  if (flavour === 'affine:list') {
    const marker = listMarker(block['prop:type'], block['prop:order'], block['prop:checked']);
    const text = textValue(block['prop:text']);
    lines.push(`${indent(depth)}${marker}${text}`);
    for (const childId of children) {
      renderBlock(childId, blocksById, lines, depth + 1, ctx);
    }
    return;
  }

  if (flavour === 'affine:code') {
    const language = textValue(block['prop:language']);
    const code = textValue(block['prop:text']);
    ensureBlankLine(lines);
    lines.push(`${indent(depth)}\`\`\`${language}`);
    lines.push(code);
    lines.push(`${indent(depth)}\`\`\``);
    const caption = textValue(block['prop:caption']);
    if (caption) lines.push(`${indent(depth)}${caption}`);
    lines.push('');
    return;
  }

  if (flavour === 'affine:image') {
    ensureBlankLine(lines);
    const sourceId = block['prop:sourceId'];
    const assetPath = ctx.assetRefs?.get(sourceId);
    const caption = textValue(block['prop:caption']);
    if (assetPath) {
      lines.push(`${indent(depth)}![](${assetPath})`);
    } else {
      lines.push(`${indent(depth)}[Image missing: ${sourceId}]`);
    }
    if (caption) lines.push(`${indent(depth)}${caption}`);
    lines.push('');
    return;
  }

  if (flavour === 'affine:bookmark') {
    ensureBlankLine(lines);
    const title = textValue(block['prop:title']) || textValue(block['prop:url']) || 'Bookmark';
    const url = textValue(block['prop:url']);
    const description = textValue(block['prop:description']);
    lines.push(`${indent(depth)}[${title}](${url})`);
    if (description) lines.push(`${indent(depth)}${description}`);
    lines.push('');
    return;
  }

  if (flavour === 'affine:embed-linked-doc') {
    const targetId = textValue(block['prop:pageId']);
    const target = ctx.docsById?.get(targetId);
    const label = target?.title || targetId || 'Linked document';
    if (target?.fileName) {
      lines.push(`${indent(depth)}[[${target.fileName}]]`);
    } else {
      lines.push(`${indent(depth)}[Linked document: ${label}]`);
    }
    return;
  }

  if (flavour === 'affine:database') {
    renderDatabaseSummary(block, blocksById, lines, depth);
    return;
  }

  ensureBlankLine(lines);
  lines.push(`${indent(depth)}[Unsupported block: ${flavour}]`);
  lines.push('');
}

async function main() {
  const { input, outputDir, shouldZip, zipFile } = parseArgs(process.argv.slice(2));

  if (!input || !outputDir) {
    console.error('Usage: export-affine-to-markdown.mjs <input.affine> <output-dir> [--zip] [--zip-file /path/to/archive.zip]');
    process.exit(1);
  }

  const db = openDb(input);
  const snapshots = await dbAll(
    db,
    `select doc_id, data, updated_at
     from snapshots
     where doc_id not like 'db$%'
       and doc_id not like 'userdata$%'`
  );
  const docPropertiesRow = await dbAll(
    db,
    `select data from snapshots where doc_id = 'db$docProperties'`
  );
  const blobs = await dbAll(
    db,
    `select key, data, mime from blobs where deleted_at is null`
  );
  const docPropertiesById =
    docPropertiesRow[0]?.data ? collectDocProperties(docPropertiesRow[0].data) : new Map();

  await fs.rm(outputDir, { recursive: true, force: true });
  await fs.mkdir(outputDir, { recursive: true });
  await fs.mkdir(path.join(outputDir, 'assets'), { recursive: true });

  const docsById = new Map();
  const fileNamesSeen = new Set();

  for (const row of snapshots) {
    const ydoc = new Y.Doc();
    try {
      Y.applyUpdate(ydoc, new Uint8Array(row.data));
    } catch {
      continue;
    }
    const blocksMap = ydoc.getMap('blocks');
    if (!blocksMap?.size) continue;

    const blocksById = new Map();
    let pageBlock = null;
    for (const id of blocksMap.keys()) {
      const block = blocksMap.get(id);
      const json = block?.toJSON?.();
      if (!json) continue;
      blocksById.set(id, json);
      if (json['sys:flavour'] === 'affine:page') pageBlock = json;
    }
    if (!pageBlock) continue;

    const explicitTitle = normalizeWhitespace(pageBlock['prop:title']);
    const docProps = docPropertiesById.get(row.doc_id) || {};
    const journalTitle = normalizeWhitespace(docProps.journal);
    let inferredTitle = '';
    for (const childId of pageBlock['sys:children'] || []) {
      inferredTitle = firstMeaningfulText(childId, blocksById);
      if (inferredTitle) break;
    }

    const title = explicitTitle || journalTitle || summarizeTitle(inferredTitle);
    if (!title) continue;

    const fileName = uniqueFileName(sanitizeFileName(title, row.doc_id), fileNamesSeen);
    docsById.set(row.doc_id, {
      docId: row.doc_id,
      title,
      explicitTitle,
      fileName,
      updatedAt: row.updated_at,
      blocksById,
      pageBlock,
    });
  }

  const assetRefs = new Map();
  for (const blob of blobs) {
    const ext = extFromMime(blob.mime);
    const fileName = `${blob.key.replace(/[^A-Za-z0-9._-]/g, '_')}${ext}`;
    const relativePath = path.posix.join('assets', fileName);
    assetRefs.set(blob.key, relativePath);
    await fs.writeFile(path.join(outputDir, relativePath), blob.data);
  }

  for (const doc of docsById.values()) {
    const lines = [];
    lines.push(`# ${doc.title}`);
    lines.push('');
    for (const childId of doc.pageBlock['sys:children'] || []) {
      renderBlock(childId, doc.blocksById, lines, 0, { docsById, assetRefs });
    }
    while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    lines.push('');
    await fs.writeFile(
      path.join(outputDir, `${doc.fileName}.md`),
      `${lines.join('\n')}`,
      'utf8'
    );
  }

  const manifest = {
    source: input,
    exportedAt: new Date().toISOString(),
    documents: docsById.size,
    blobs: blobs.length,
  };
  await fs.writeFile(
    path.join(outputDir, 'affine-export.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  );

  await dbClose(db);
  console.log(`Exported ${docsById.size} documents and ${blobs.length} blobs to ${outputDir}`);

  if (shouldZip || zipFile) {
    const targetZip = zipFile || `${outputDir}.zip`;
    await createZipArchive(outputDir, targetZip);
    console.log(`Created zip archive at ${targetZip}`);
  }
}

await main();
