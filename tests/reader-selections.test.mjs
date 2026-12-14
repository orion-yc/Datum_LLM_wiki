import test from 'node:test';
import assert from 'node:assert/strict';
import { testServer } from './helpers.mjs';

test('正文摘录随笔记和关联保存，知识点合并、解除关联和旧版笔记兼容', async t => {
  const server = await testServer();
  t.after(() => server.close());
  const call = (path, method, body) => server.request(path, { method, body });
  await call('/api/auth/setup', 'POST', { password: 'selection-test-password' });
  const sample = (await call('/api/sources/sample', 'POST')).data;
  const source = await server.ready(sample.id), chunk = source.chunks[1];
  const selection = { chunk_id: chunk.id, end_chunk_id: chunk.id, start_offset: 2, end_offset: 8, quote: chunk.content.slice(2, 8) };
  const sourcePath = '/api/sources/' + source.id, links = sourcePath + '/knowledge-links';
  const noteData = { title: '阅读记录', content: '需要复习', source_id: source.id, chunk_id: chunk.id };
  const note = await call('/api/notes', 'POST', { ...noteData, selection });
  assert.equal(note.status, 201); assert.deepEqual(note.data.selection, selection);
  const changed = await call('/api/notes/' + note.data.id, 'PUT', { ...noteData, content: '已经复习' });
  assert.deepEqual(changed.data.selection, selection);
  const legacy = await call('/api/notes', 'POST', noteData);
  assert.equal(legacy.data.selection, null);

  const target = { title: '知识点', summary: '根据原文练习' };
  const upload = new FormData();
  upload.append('files', new Blob(['# 其他资料\n这段原文属于另一份独立的资料。']), 'other.md');
  const other = await server.ready((await server.request('/api/sources/upload', { method: 'POST', raw: upload })).data[0].id);
  for (const invalid of [{ ...selection, start_offset: -1 }, { ...selection, end_offset: 20000 },
    { ...selection, start_offset: selection.end_offset }, { ...selection, quote: ' ' },
    { ...selection, end_chunk_id: other.chunks[0].id },
    { ...selection, end_chunk_id: source.chunks[0].id }]) {
    assert.equal((await call(links, 'POST', { selection: invalid, new_knowledge: target })).status, 400);
  }
  assert.deepEqual((await call('/api/knowledge', 'GET')).data, []);
  const linked = await call(links, 'POST', { selection, new_knowledge: target });
  assert.equal(linked.status, 201); assert.deepEqual(linked.data.selection, selection);
  const knowledge = linked.data.knowledge_id;
  const backlinks = await call('/api/knowledge/' + knowledge + '/source-links', 'GET');
  assert.equal(backlinks.status, 200); assert.equal(backlinks.data[0].source_title, source.title);
  assert.equal(backlinks.data[0].page, chunk.page); assert.deepEqual(backlinks.data[0].selection, selection);
  const repeat = await call(links, 'POST', { knowledge_id: knowledge, selection });
  assert.equal(repeat.status, 200); assert.equal(repeat.data.id, linked.data.id);
  const merged = await call('/api/knowledge', 'POST', { ...target, title: '合并后的知识点' });
  const end = source.chunks[2];
  const cross = { ...selection, end_chunk_id: end.id, quote: chunk.content.slice(2) + end.content.slice(0, 8) };
  assert.equal((await call(links, 'POST', { knowledge_id: knowledge, selection: cross })).status, 201);
  assert.equal((await call(links, 'POST', { knowledge_id: merged.data.id, selection })).status, 201);
  assert.equal((await call('/api/knowledge/' + merged.data.id + '/merge', 'POST', { from_id: knowledge })).status, 200);
  await server.restart();
  const detail = (await call(sourcePath, 'GET')).data;
  assert.equal(detail.knowledge_links.length, 2);
  assert.ok(detail.knowledge_links.every(l => l.knowledge_id === merged.data.id));
  assert.ok(detail.notes.some(n => n.selection?.quote === selection.quote));
  const exported = (await call('/api/export', 'GET')).data;
  assert.ok(exported.source_knowledge_links.some(l => l.selection.quote === cross.quote));
  assert.equal((await call('/api/sources/' + crypto.randomUUID() + '/knowledge-links/' + detail.knowledge_links[0].id, 'DELETE')).status, 404);
  assert.equal((await call(links + '/' + detail.knowledge_links[0].id, 'DELETE')).status, 200);
  assert.equal((await call(sourcePath, 'GET')).data.knowledge_links.length, 1);
  assert.equal((await call('/api/knowledge/' + merged.data.id, 'DELETE')).status, 200);
  assert.deepEqual((await call(sourcePath, 'GET')).data.knowledge_links, []);
  const keep = await call(links, 'POST', { selection, new_knowledge: target });
  assert.equal((await call(sourcePath, 'DELETE')).status, 200);
  assert.deepEqual((await call('/api/knowledge/' + keep.data.knowledge_id + '/source-links', 'GET')).data, []);
});

test('阅读按页段加载正文，保留完整目录和跨页选区', async t => {
  const server = await testServer();
  t.after(() => server.close());
  await server.request('/api/auth/setup', { method: 'POST', body: { password: 'reader-window-test' } });
  const upload = new FormData();
  const markdown = Array.from({ length: 60 }, (_, i) => `## 标题 ${i + 1}\n阅读内容 ${i + 1}。`).join('\n');
  upload.append('files', new Blob([markdown]), 'reader.md');
  const { data } = await server.request('/api/sources/upload', { method: 'POST', raw: upload });
  const source = await server.ready(data[0].id);
  const path = '/api/sources/' + source.id;
  const initial = (await server.request(path + '?reader_page=1')).data;
  assert.deepEqual(initial.window, { first: 1, last: 24 });
  assert.equal(initial.chunks.length, 24);
  assert.equal(initial.directory.length, 60);

  const status = (await server.request(path + '/status')).data;
  assert.equal(status.status, 'ready');
  assert.equal(status.parse_revision, initial.parse_revision);
  assert.equal(status.chunks, undefined);
  assert.equal(status.directory, undefined);

  const first = source.chunks[23], last = source.chunks[24];
  const range = new URLSearchParams({ reader_page: '1', chunk: first.id, end_chunk: last.id });
  const cross = (await server.request(path + '?' + range)).data;
  assert.deepEqual(cross.window, { first: 1, last: 25 });
  assert.equal(cross.chunks.at(-1).id, last.id);
  const jump = (await server.request(path + '?reader_page=1&chunk=' + source.chunks[58].id)).data;
  assert.deepEqual(jump.window, { first: 49, last: 60 });
  assert.equal(jump.chunks.length, 12);
});
