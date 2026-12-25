import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { type ChildProcess, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveServerPath } from '../utils/cargoBinaries.js';
import {
  callTool,
  ensureProductionArtifacts,
  initializeSession,
  listTools,
  spawnProductionMcp,
} from './mcpContract.helpers.js';

type Match = { record: number; value: string } | { sheet: string; cell: string; value: string };

describe('exact record lookup on the production CLI and MCP read surfaces', () => {
  let proc: ChildProcess;
  let binary: string;
  let root: string;
  let directory: string;
  let id = 10;

  beforeAll(async () => {
    ensureProductionArtifacts();
    binary = resolveServerPath();
    root = mkdtempSync(join(tmpdir(), 'anymd-lookup-'));
    directory = join(root, 'allowed');
    mkdirSync(directory);
    proc = spawnProductionMcp({ MCP_PDF_ALLOWED_DIRS: directory });
    expect((await initializeSession(proc, 'lookup-contract')).error).toBeUndefined();
  }, 420_000);

  afterAll(() => {
    proc?.kill('SIGTERM');
    if (root) rmSync(root, { recursive: true, force: true });
  });

  function fixture(name: string, body: string | Uint8Array): string {
    const source = join(directory, name);
    writeFileSync(source, body);
    return source;
  }

  async function check(
    source: string,
    key: string,
    matches: Match[] | null,
    options: Record<string, string | number> = {}
  ) {
    const flags = Object.entries(options).flatMap(([name, value]) => [
      `--${name.replace('_', '-')}`,
      String(value),
    ]);
    const cli = spawnSync(binary, ['lookup', source, 'id', key, 'note', ...flags], {
      encoding: 'utf8',
      env: { ...process.env, MCP_PDF_ALLOWED_DIRS: directory },
    });
    expect(cli.error).toBeUndefined();
    const mcp = await callTool(proc, id++, 'read', {
      source,
      lookup: { key_field: 'id', key, value_field: 'note' },
      ...options,
    });
    if (matches === null) {
      expect(cli.status).toBeGreaterThan(0);
      expect(cli.stdout).not.toContain('"matches"');
      expect(mcp.error !== undefined || mcp.result?.isError === true).toBe(true);
      return;
    }
    expect(cli.status).toBe(0);
    expect(mcp.error).toBeUndefined();
    expect(mcp.result?.isError).not.toBe(true);
    expect(mcp.result?.content).toHaveLength(1);
    expect(mcp.result?.content?.[0]?.type).toBe('text');
    for (const text of [cli.stdout.trimEnd(), mcp.result?.content?.[0]?.text ?? '']) {
      const parsed = JSON.parse(text);
      expect(parsed).toEqual({ complete: true, matches });
      expect(text).toBe(JSON.stringify(parsed));
    }
  }

  test('read advertises lookup and rejects incomplete requests', async () => {
    const tools = (await listTools(proc, id++)).result?.tools ?? [];
    expect(tools.map((tool) => tool.name)).not.toContain('lookup');
    const schema = tools.find((tool) => tool.name === 'read')?.inputSchema;
    expect(schema).toHaveProperty('properties.lookup');
    for (const field of ['key_field', 'key', 'value_field']) {
      expect(JSON.stringify(schema)).toContain(`"${field}"`);
    }
    const source = fixture('partial.csv', 'id,note\nA,ok\n');
    const mcp = await callTool(proc, id++, 'read', { source, lookup: { key: 'A' } });
    expect(mcp.error !== undefined || mcp.result?.isError === true).toBe(true);
  });

  for (const [ext, sep] of Object.entries({ csv: ',', tsv: '\t' })) {
    test(`${ext}: exact duplicates past the row cap and a verified miss`, async () => {
      const source = fixture(
        `records.${ext}`,
        `id${sep}note\nA${sep}"first\n""quoted"""\n` +
          `AA${sep}missing\n` +
          `a${sep}missing\n`.repeat(1998) +
          `A${sep}last\n`
      );
      await check(source, 'A', [
        { record: 1, value: 'first\n"quoted"' },
        { record: 2001, value: 'last' },
      ]);
      await check(source, 'missing', []);
    });
  }

  test('workbook coordinates refer to the original value cell, not the trimmed range', async () => {
    const ns = 'http://schemas.openxmlformats.org';
    const rel = `${ns}/officeDocument/2006/relationships`;
    const cell = (ref: string, text: string) =>
      `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;
    const archive = new Bun.Archive(
      {
        '_rels/.rels': `<Relationships xmlns="${ns}/package/2006/relationships">
          <Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/>
          </Relationships>`,
        'xl/workbook.xml': `<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${rel}">
          <sheets><sheet name="Ledger" sheetId="1" r:id="rId1"/></sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${ns}/package/2006/relationships">
          <Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/>
          </Relationships>`,
        'xl/worksheets/sheet1.xml': `<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>
          <row r="3">${cell('C3', 'id')}${cell('D3', 'note')}</row>
          <row r="4">${cell('C4', 'A')}${cell('D4', 'ok')}</row></sheetData></worksheet>`,
      },
      { format: 'zip' }
    );
    const source = fixture('offset.xlsx', await archive.bytes());
    await check(source, 'A', [{ sheet: 'Ledger', cell: 'D4', value: 'ok' }]);
  });

  test('4096 UTF-8 bytes of result JSON fit; neither budget may truncate matches', async () => {
    const base = JSON.stringify({ complete: true, matches: [{ record: 1, value: '界' }] });
    const value = `界${'x'.repeat(4096 - Buffer.byteLength(base))}`;
    const source = fixture('exact.csv', `id,note\nA,${value}\n`);
    await check(source, 'A', [{ record: 1, value }], { max_tokens: 2000 });
    await check(source, 'A', null, { max_tokens: 500 });
    await check(fixture('over.csv', `id,note\nA,${value}x\n`), 'A', null);
    await check(fixture('many.csv', `id,note\n${'A,ok\n'.repeat(200)}`), 'A', null);
  });

  test('reject pagination, unsupported input and malformed data', async () => {
    const csv = 'id,note\nA,ok\n';
    const source = fixture('valid.csv', csv);
    await check(source, 'A', null, { cursor: '1:0' });
    await check(source, 'A', null, { pages: '1' });
    await check(fixture('table.md', csv), 'A', null);
    await check(fixture('missing.csv', 'id,other\nA,ok\n'), 'missing', null);
    const broken = Buffer.concat([Buffer.from(`\uFEFF${csv}`, 'utf16le'), Buffer.from([0x41])]);
    await check(fixture('broken.csv', broken), 'A', null);
  });

  test('the allowed directory also confines symlink targets', async () => {
    const outside = join(root, 'outside.csv');
    writeFileSync(outside, 'id,note\nA,private\n');
    const link = join(directory, 'link.csv');
    symlinkSync(outside, link);
    await check(outside, 'A', null);
    await check(link, 'A', null);
  });
});
