import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { summarize } from '../mcp/mcpServer.mjs';

test('MCP sunucusu açılır, araçları listeler, serbest betik aracı içermez', async () => {
  const t = new StdioClientTransport({ command: process.execPath, args: ['backend/mcp/mcpServer.mjs'], env: { ...process.env, AJANSOS_PORT: '1' } });
  const c = new Client({ name: 't', version: '0' });
  await c.connect(t);
  const { tools } = await c.listTools();
  const names = tools.map(x => x.name);
  for (const n of ['doc_state', 'doc_create', 'doc_save', 'text_add', 'shape_rect']) assert.ok(names.includes(n), n);
  assert.ok(!names.some(n => /jsx|batchplay|eval|script/i.test(n)));
  const r = await c.callTool({ name: 'doc_state', arguments: {} });
  assert.equal(r.isError, true); // uygulama kapalı
  await c.close();
});
test('summarize katman ağacını özetler', () => {
  assert.match(summarize({ name: 'a', width: 10, height: 20, layers: [{ name: 'X', kind: 'text' }] }), /- X \[text\]/);
  assert.equal(summarize(null), 'Belge yok.');
});
