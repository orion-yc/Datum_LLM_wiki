import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { testServer, projectRoot } from '../tests/helpers.mjs';

const server = await testServer(), browser = await chromium.launch({ headless: true });
const out = join(projectRoot, 'test-results'); await mkdir(out, { recursive: true });
const errors = [], context = await browser.newContext({ viewport: { width: 1440, height: 1060 }, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' }), page = await context.newPage();
page.on('pageerror', e => errors.push(e.message));
const visible = locator => locator.waitFor({ state: 'visible', timeout: 15000 });
const nav = name => page.getByRole('navigation', { name: '主要功能' }).getByRole('button', { name, exact: true }).click();
const dialog = name => page.getByRole('dialog', { name, exact: true });
try {
  await page.goto(server.base); await page.getByLabel('显示姓名', { exact: true }).fill('Wiki 整理者'); await page.getByLabel('空间名称', { exact: true }).fill('知识生长实验室'); await page.getByLabel('设置访问密码', { exact: true }).fill('wiki-browser-password'); await page.getByLabel('确认访问密码', { exact: true }).fill('wiki-browser-password'); await page.getByRole('button', { name: '创建我的知识空间', exact: true }).click();
  await nav('我的资料库'); await page.getByRole('button', { name: '上传资料', exact: true }).click();
  await page.getByLabel('选择学习资料', { exact: true }).setInputFiles([
    { name: '查找教材.md', mimeType: 'text/markdown', buffer: Buffer.from('# 算法前提\n二分查找需要有序序列，候选区间每轮缩小。\n## 边界规则\n闭区间在左右边界相等时仍然存在一个候选值。') },
    { name: '边界实验.md', mimeType: 'text/markdown', buffer: Buffer.from('# 测试设计\n边界验证应覆盖空数组、单个元素和目标不存在。\n## 复杂度\n有序查找需要对数次比较，应同时记录数据规模和排序成本。') },
  ]);
  await page.getByRole('button', { name: '上传 2 份资料', exact: true }).click(); await visible(page.getByRole('heading', { name: '查找教材', exact: true }));
  await server.request('/api/auth/login', { method: 'POST', body: { password: 'wiki-browser-password' } });
  await nav('知识 Wiki'); await page.getByRole('button', { name: '从资料整理', exact: true }).click();
  await page.getByLabel('整理主题', { exact: true }).fill('查找边界实践 boundarybridgealias'); await page.getByLabel('希望解决的问题', { exact: true }).fill('比较教材规则和实验验证的关系。');
  await page.getByRole('checkbox', { name: /查找教材/ }).check(); await page.getByRole('checkbox', { name: /边界实验/ }).check(); await page.getByRole('button', { name: '生成可编辑草稿', exact: true }).click();
  await visible(dialog('整理 Wiki 知识页草稿')); assert.equal((await server.request('/api/wiki')).data.length, 0);
  assert.equal(await page.getByLabel('知识页标题', { exact: true }).evaluate(input => input === document.activeElement), true, '编辑器出现时立即完成焦点定位');
  await visible(page.getByText('查找教材：使用 2/2 个片段', { exact: true })); await page.getByLabel('知识页摘要', { exact: true }).fill('把算法前提、区间不变量与实验边界整理在一起。'); await page.getByLabel('知识页标签', { exact: true }).fill('算法，边界，实验');
  const dilation = String.raw`A\oplus B=\{z\mid(\hat B)_z\cap A\neq\varnothing\}`;
  const body = [
    '重复选段。', '## 适用条件', '重复选段。', '有序序列是二分查找的前提。[1]', '## 如何验证',
    '测试空数组、首尾元素和目标不存在，并核对循环不变量。[3]',
    `集合运算 $${dilation}$。`, '$$', String.raw`\frac{a}{b}`, '$$',
    String.raw`括号公式 \(x_i\)，独立公式 \[x^2\]。`,
    '代码 `$code$`。', '```cpp', 'while (left <= right) { /* $raw$ */ }', '```',
    String.raw`错误输入 $\notARealMacro{x}$。之后仍可阅读。`,
  ].join('\n');
  async function verifyMath(scope) {
    const latex = scope.locator('.katex annotation[encoding="application/x-tex"]');
    const formulas = [dilation, String.raw`\frac{a}{b}`, 'x_i', 'x^2'];
    await scope.locator('.katex .katex-html').nth(formulas.length - 1).waitFor({ state: 'visible' });
    assert.deepEqual((await latex.allTextContents()).map(t => t.trim()), formulas);
    assert.equal(await scope.locator('.katex-display').count(), 2);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => [...document.fonts].some(face => face.family.includes('KaTeX') && face.status === 'loaded')), '公式使用站点提供的数学字体');
    assert.equal(await scope.locator('code .katex').count(), 0);
    await visible(scope.locator('code').filter({ hasText: '$raw$' }));
    await visible(scope.getByText(/错误输入.*notARealMacro.*之后仍可阅读/).last());
  }
  await page.getByLabel('知识页正文', { exact: true }).fill(body);
  await page.getByRole('button', { name: '预览正文', exact: true }).click();
  await verifyMath(page.locator('.wiki-preview'));
  await page.getByRole('button', { name: '继续编辑', exact: true }).click();
  assert.equal(await page.getByLabel('知识页正文', { exact: true }).inputValue(), body);
  const gen = '生成改写建议';
  const clickButton = (scope, name) => scope.getByRole('button', {name, exact:true}).click();
  const rewrites = [];
  await page.route('**/api/wiki/rewrite', route => {
    const payload = route.request().postDataJSON(); rewrites.push(payload);
    return route.fulfill({json:{body:payload.scope === 'page' ? '## 新结构\n改写后的解释。[1]' : '新的说法',
      summary:payload.previous ? '调整后的摘要' : '建议摘要'}});
  });
  await clickButton(page, '整页重新总结');
  const fullRewrite = dialog('整页重新总结');
  await fullRewrite.getByLabel('修改意见').fill('按学习顺序组织');
  await clickButton(fullRewrite, gen);
  await visible(fullRewrite.getByRole('button',{name:'采用整页改写'}));
  await fullRewrite.getByLabel('修改意见').fill('摘要再短一些');
  await clickButton(fullRewrite, '继续调整');
  await visible(fullRewrite.getByText('调整后的摘要', {exact:true}));
  assert.equal(rewrites.at(-1).previous.summary, '建议摘要');
  assert.equal((await server.request('/api/wiki')).data.length, 0);
  await clickButton(fullRewrite, '采用整页改写');
  assert.equal(await page.getByLabel('知识页摘要', {exact:true}).inputValue(), '调整后的摘要');
  await clickButton(page, '撤销上次改写');
  assert.equal(await page.getByLabel('知识页正文', {exact:true}).inputValue(), body);
  await page.getByRole('button', { name: '保存知识页草稿', exact: true }).click(); await visible(page.getByRole('heading', { name: '查找边界实践 boundarybridgealias', exact: true }));
  const id = (await page.evaluate(() => location.hash)).split('/')[2];
  await page.reload();
  await verifyMath(page.locator('.wiki-article'));
  assert.equal((await server.request(`/api/wiki/${id}`)).data.body, body);
  async function selectText(locator, text) {
    await locator.scrollIntoViewIfNeeded();
    await locator.evaluate((element, value) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const start = node.data.indexOf(value);
        if (start < 0) continue;
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, start + value.length);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        return;
      }
      throw new Error('找不到要选取的文字');
    }, text);
  }
  const duplicate = '重复选段';
  await selectText(page.locator('.wiki-article .text-line').filter({hasText:duplicate}).last(), duplicate);
  await clickButton(page, '重新总结');
  const partial = dialog('重新总结选段');
  await clickButton(partial, gen);
  await clickButton(partial, '采用这次改写');
  await visible(page.getByRole('button',{name:'撤销上次改写'}));
  const pos = body.lastIndexOf(duplicate);
  assert.equal(rewrites.at(-1).start, pos);
  assert.equal((await server.request('/api/wiki/'+id)).data.body, body.slice(0,pos)+'新的说法'+body.slice(pos+duplicate.length));
  await clickButton(page, '撤销上次改写');
  await clickButton(page.locator('.wiki-article .wiki-rewrite-heading').first(), '重写本节');
  await clickButton(dialog('重写本节'), gen);
  await visible(dialog('重写本节').getByRole('button',{name:'采用这次改写'}));
  assert.equal(body.slice(rewrites.at(-1).start,rewrites.at(-1).end), body.slice(body.indexOf('## 适用条件'), body.indexOf('## 如何验证')).trimEnd());
  await clickButton(dialog('重写本节'), '关闭');
  assert.equal((await server.request('/api/wiki/'+id)).data.body, body);
  await page.unroute('**/api/wiki/rewrite');
  console.log('✓ 整页改写与追加反馈、未保存草稿撤销、重复选段精确替换和小节范围');
  const quote = '有序序列是二分查找的前提';
  const question = '为什么无序数组不能直接二分？';
  const requests = [];
  const askRoute = `**/api/wiki/${id}/ask-selection`;
  await page.route(askRoute, route => {
    requests.push(route.request().postDataJSON());
    return requests.length === 1
      ? route.fulfill({status: 503, json: {error: '模型暂时不可用'}})
      : route.fulfill({json: {answer: '## 为什么需要有序\n\n每次比较都能排除 **一半区间**。'}});
  });
  const askButton = page.getByRole('button', {name: '问 AI', exact: true});
  const line = page.locator('.wiki-article .text-line').filter({hasText: quote}).first();
  await selectText(line, quote);
  await visible(askButton);
  await selectText(page.locator('.wiki-side h3').first(), '关联知识页');
  await askButton.waitFor({state: 'hidden'});
  await selectText(line, quote);
  await askButton.click();
  const askDialog = dialog('选中提问');
  await visible(askDialog.getByText(quote, {exact: true}));
  const questionInput = askDialog.getByLabel('你的问题', {exact: true});
  await questionInput.fill(question);
  const submit = askDialog.getByRole('button', {name: '发送问题', exact: true});
  await submit.click();
  await visible(askDialog.getByText('模型暂时不可用', {exact: true}));
  assert.equal(await questionInput.inputValue(), question);
  await submit.click();
  await visible(askDialog.getByRole('heading', {name: '为什么需要有序', exact: true}));
  assert.equal(await askDialog.locator('strong').filter({hasText: '一半区间'}).count(), 1);
  assert.deepEqual(requests.map(({quote, question}) => ({quote, question})), [{quote, question}, {quote, question}]);
  await askDialog.getByRole('button', {name: '关闭窗口'}).click();
  await page.unroute(askRoute);
  console.log('✓ Wiki 正文选区限定、带原文提问、失败重试及 Markdown 回答');
  await page.getByRole('button', { name: '[1]', exact: true }).first().click(); await visible(page.locator('#wiki-evidence-1[open]'));
  await page.getByRole('button', { name: '核对并发布', exact: true }).click(); await page.getByRole('button', { name: '确认发布知识页', exact: true }).click(); await visible(page.getByText('已发布', { exact: true }));
  assert.equal((await server.request(`/api/wiki/${id}`)).data.status, 'published'); await page.screenshot({ path: join(out, 'wiki-published.png'), fullPage: true });
  console.log('✓ 网页上传、跨资料草稿、范围提示、代码预览、真实引用与发布');
  await nav('知识 Wiki'); await page.getByRole('button', { name: '手动建立知识页', exact: true }).click(); await page.getByLabel('知识页标题', { exact: true }).fill('区间不变量备忘'); await page.getByLabel('知识页正文', { exact: true }).fill('循环边界需要和区间定义保持一致。[1]');
  await page.getByRole('button', { name: '添加原文证据', exact: true }).click(); const sources = (await server.request('/api/sources')).data; await page.getByLabel('证据来源资料', { exact: true }).selectOption(sources.find(s => s.title === '查找教材').id); await page.getByLabel('筛选原文片段', { exact: true }).fill('边界');
  await page.locator('.evidence-picker input[type="checkbox"]').first().check(); await page.getByRole('button', { name: '添加选中证据（1/32）', exact: true }).click();
  await page.getByLabel('关联知识页', { exact: true }).selectOption(id); await page.getByRole('button', { name: '保存知识页草稿', exact: true }).click(); await visible(page.getByRole('heading', { name: '区间不变量备忘', exact: true }));
  await page.locator('.wiki-side').getByRole('button', { name: /查找边界实践 boundarybridgealias/ }).click(); await visible(page.locator('.wiki-side').getByRole('button', { name: /区间不变量备忘/ }));
  await page.getByRole('button', { name: '历史版本', exact: true }).click(); await visible(dialog('知识页版本记录')); await page.getByRole('button', { name: '关闭窗口', exact: true }).click();
  const issueSystem = (await server.request('/api/wiki/systems', {method:'POST',body:{title:'质量检查测试'}})).data;
  const potentialDuplicate = async title => {
    const result = await server.request('/api/wiki',{method:'POST',body:{title,kind:'concept',system_id:issueSystem.id,body:'',citations:[],related_ids:[]}});
    assert.equal(result.status,201,JSON.stringify(result.data));
    return result.data;
  };
  await potentialDuplicate('候选对照页');
  const candidate = await potentialDuplicate('候选 对照页');
  await nav('知识 Wiki');
  await page.reload();
  await page.getByRole('button', { name: /质量检查/ }).click(); await visible(page.getByRole('heading', { name: '知识库质量检查', exact: true })); await visible(page.getByText('草稿待整理与核对，尚未用于辅助问答检索。', { exact: true }).first()); await page.screenshot({ path: join(out, 'wiki-audit.png'), fullPage: true });
  await page.getByLabel('问题类型', { exact: true }).selectOption('draft');
  await visible(page.getByText('草稿待整理与核对，尚未用于辅助问答检索。', { exact: true }).first());
  await page.getByLabel('优先级', { exact: true }).selectOption('high');
  assert.equal(await page.getByText('草稿待整理与核对，尚未用于辅助问答检索。', { exact: true }).count(), 0);
  await page.getByLabel('优先级', { exact: true }).selectOption('all');
  await page.getByLabel('检查范围', { exact: true }).selectOption(issueSystem.id);
  await page.getByLabel('问题类型', { exact: true }).selectOption('duplicate-title');
  const issue = page.locator('.wiki-review-row').filter({
    has: page.getByRole('link',{name:'候选对照页',exact:true})
  });
  await issue.getByText('查看同名候选页（1）',{exact:true}).click();
  await issue.getByRole('link',{name:'候选 对照页',exact:true}).click();
  await page.waitForURL('**/#/wiki/' + candidate.id);
  await visible(page.getByRole('heading',{name:'候选 对照页',exact:true}));
  await page.goBack();
  await visible(page.getByRole('heading',{name:'知识库质量检查',exact:true}));
  console.log('✓ 网页手动建页、证据选择、关联与反向链接、历史查看和质量检查');
  await nav('和知识对话'); await page.getByLabel('输入学习问题', { exact: true }).fill('boundarybridgealias'); await page.getByRole('button', { name: '发送问题', exact: true }).click(); await visible(page.getByText('经由知识 Wiki 定位原文', { exact: true }));
  await page.locator('.wiki-trace button').first().click(); await visible(page.getByRole('heading', { name: '查找边界实践 boundarybridgealias', exact: true }));
  await page.getByRole('button', { name: '转为草稿', exact: true }).click(); await page.getByRole('button', { name: '确认转为草稿', exact: true }).click(); await visible(page.getByRole('button', { name: '编辑知识页', exact: true }));
  await page.getByRole('button', { name: '编辑知识页', exact: true }).click(); await page.getByLabel('知识页摘要', { exact: true }).fill('新的摘要用于验证恢复。'); await page.getByRole('button', { name: '保存知识页草稿', exact: true }).click(); await visible(page.getByText('新的摘要用于验证恢复。', { exact: true }));
  await page.getByRole('button', { name: '历史版本', exact: true }).click(); await page.getByRole('button', { name: '恢复为新草稿', exact: true }).last().click(); await page.getByRole('button', { name: '恢复知识页版本', exact: true }).click(); await visible(page.getByText('把算法前提、区间不变量与实验边界整理在一起。', { exact: true }));
  await page.getByRole('button', { name: '搜索你的知识…', exact: false }).click(); await page.getByLabel('全局搜索', { exact: true }).fill('boundarybridgealias'); await visible(page.getByRole('heading', { name: 'Wiki 知识页', exact: true })); await page.getByRole('button', { name: '关闭窗口', exact: true }).click();
  console.log('✓ 网页 Wiki 检索线索、管理员重开、版本恢复和全局搜索');
  const removable = [];
  for (const title of ['筛选测试甲', '筛选测试乙']) {
    const saved = await server.request('/api/wiki', { method: 'POST', body: { title, kind: 'concept', body: '待整理', citations: [], related_ids: [] } });
    assert.equal(saved.status, 201); removable.push(saved.data.id);
  }
  await page.goto(server.base + '/#/wiki');
  await page.reload();
  assert.equal(await page.getByRole('heading', { name: '筛选测试甲', exact: true }).count(), 0);
  await page.getByRole('button', { name: '新建体系', exact: true }).click();
  await page.getByLabel('体系名称', { exact: true }).fill('测试索引');
  await page.getByRole('button', { name: '保存体系', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const system = (await server.request('/api/wiki/systems')).data.find(s => s.title === '测试索引');
  assert.ok(system?.id);
  await page.goto(server.base + '/#/wiki');
  await page.getByRole('button', { name: '全部知识页', exact: true }).click();
  await visible(page.getByRole('heading', { name: '筛选测试甲', exact: true }));
  await page.getByLabel('筛选 Wiki 知识页', { exact: true }).fill('筛选测试');
  await page.getByRole('button', { name: '批量管理', exact: true }).click();
  await page.getByLabel('全选筛选结果', { exact: true }).check();
  for (const title of ['筛选测试甲', '筛选测试乙']) assert.ok(await page.getByLabel('选择「' + title + '」').isChecked());
  await page.getByRole('button', { name: '移入体系', exact: true }).click();
  await page.getByLabel('目标体系', { exact: true }).selectOption(system.id);
  await page.getByRole('button', { name: '确认移动', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.goto(server.base + '/#/wiki');
  await page.getByRole('button', { name: '打开体系「测试索引」', exact: true }).click();
  await visible(page.getByRole('heading', { name: '筛选测试乙', exact: true }));
  assert.equal(await page.getByRole('heading', { name: '区间不变量备忘', exact: true }).count(), 0);
  for (const target of removable) assert.equal((await server.request('/api/wiki/' + target)).data.system_id, system.id);
  await page.getByRole('button', { name: '批量管理', exact: true }).click();
  await page.getByLabel('全选筛选结果', { exact: true }).check();
  await page.getByRole('button', { name: '移入体系', exact: true }).click();
  const moveDialog = page.getByRole('dialog', { name: '移动 2 篇知识页', exact: true });
  const targetSystem = moveDialog.getByLabel('目标体系', { exact: true });
  const currentSystem = targetSystem.getByRole('option', { name: /测试索引.*已在此体系/ });
  assert.equal(await currentSystem.getAttribute('value'), system.id);
  const confirmMove = moveDialog.getByRole('button', { name: '确认移动', exact: true });
  if (!(await currentSystem.isDisabled())) await targetSystem.selectOption(system.id);
  assert.ok(await confirmMove.isDisabled());
  await targetSystem.selectOption('unassigned');
  assert.ok(await confirmMove.isEnabled());
  await moveDialog.getByRole('button', { name: '取消', exact: true }).click();
  const removeSelected = page.getByRole('button', { name: '删除所选知识页', exact: true });
  await removeSelected.click();
  const confirmBatch = page.getByRole('dialog', { name: '删除这 2 篇知识页？' });
  await confirmBatch.getByRole('button', { name: '取消', exact: true }).click();
  for (const target of removable) assert.equal((await server.request('/api/wiki/' + target)).status, 200);
  await removeSelected.click();
  await confirmBatch.getByRole('button', { name: '确认删除 2 篇', exact: true }).click();
  await confirmBatch.waitFor({ state: 'hidden' });
  await page.reload();
  for (const target of removable) assert.equal((await server.request('/api/wiki/' + target)).status, 404);
  assert.equal((await server.request('/api/wiki/' + id)).status, 200);
  await page.goto(server.base + '/#/wiki');
  await page.getByRole('button', { name: '全部知识页', exact: true }).click();
  await visible(page.getByRole('heading', { name: '查找边界实践 boundarybridgealias', exact: true }));
  console.log('✓ 筛选后的两篇 Wiki 全选、取消、确认批量删除，刷新后其余页面可读');
  const source = (await server.request('/api/sources/' + sources.find(item => item.title === '查找教材').id)).data;
  const createPublishDraft = async (title, citations) => {
    const saved = await server.request('/api/wiki', { method: 'POST', body: {
      title, kind: 'concept', system_id: system.id, body: '根据来源核对流程。[1]', citations, related_ids: [],
    } });
    assert.equal(saved.status, 201, JSON.stringify(saved.data));
    return saved.data;
  };
  const readyToPublish = await createPublishDraft('批量发布测试 · 已核对', [
    { source_id: source.id, chunk_id: source.chunks[0].id },
  ]);
  const needsEvidence = await createPublishDraft('批量发布测试 · 待补证据', []);
  await page.goto(server.base + '/#/wiki?system=' + system.id);
  await page.reload();
  await visible(page.getByRole('heading', { name: readyToPublish.title, exact: true }));
  await page.getByRole('button', { name: '批量管理', exact: true }).click();
  const publishButton = page.getByRole('button', { name: '批量核对并发布', exact: true });
  assert.ok(await publishButton.isDisabled());
  await page.getByLabel('全选筛选结果', { exact: true }).check();
  await publishButton.click();
  const publishDialog = dialog('批量核对并发布');
  await visible(publishDialog.getByRole('link', { name: readyToPublish.title, exact: true }));
  await visible(publishDialog.getByRole('link', { name: needsEvidence.title, exact: true }));
  await visible(publishDialog.getByText('发布前请补充正文和原文证据。', { exact: true }));
  assert.equal((await server.request('/api/wiki/' + readyToPublish.id)).data.status, 'draft');
  await publishDialog.getByRole('button', { name: '确认发布 1 篇', exact: true }).click();
  await visible(page.getByText('已发布 1 篇知识页', { exact: true }));
  await page.getByRole('button', { name: '完成', exact: true }).click();
  assert.equal((await server.request('/api/wiki/' + readyToPublish.id)).data.status, 'published');
  assert.equal((await server.request('/api/wiki/' + needsEvidence.id)).data.status, 'draft');
  console.log('✓ 批量核对先显示校验结果，确认后发布合格草稿');

  const emptySystem = (await server.request('/api/wiki/systems', {
    method: 'POST', body: { title: '批量删除测试空体系' }
  })).data;
  await page.getByRole('button', { name: '返回体系目录', exact: true }).click();
  await page.reload();
  const systemCard = page.getByRole('button', { name: `打开体系「${system.title}」`, exact: true });
  await visible(systemCard);
  assert.equal(await page.getByRole('button', { name: /^删除体系/ }).count(), 0);
  await page.getByRole('button', { name: '批量管理', exact: true }).click();
  const selectSystem = name => page.getByRole('checkbox', { name: `选择体系「${name}」`, exact: true });
  assert.ok(await selectSystem('待归类').isDisabled());
  const deleteSelectedSystems = page.getByRole('button', { name: '删除所选体系', exact: true });
  assert.ok(await deleteSelectedSystems.isDisabled());
  await page.getByLabel('全选体系', { exact: true }).check();
  assert.ok(await selectSystem(system.title).isChecked());
  await page.getByLabel('全选体系', { exact: true }).uncheck();
  await selectSystem(system.title).click();
  await selectSystem(emptySystem.title).click();
  await deleteSelectedSystems.click();
  const deleteSystemDialog = dialog('批量删除体系');
  await visible(deleteSystemDialog.getByText(/2 篇知识页和 0 本书的目录.*待归类/));
  await visible(deleteSystemDialog.getByText(emptySystem.title, { exact: true }));
  assert.equal(new URL(page.url()).hash, '#/wiki');
  await deleteSystemDialog.getByRole('button', { name: '取消', exact: true }).click();
  assert.ok(await selectSystem(system.title).isChecked());
  assert.equal((await server.request('/api/wiki/' + readyToPublish.id)).data.system_id, system.id);
  await deleteSelectedSystems.click();
  await deleteSystemDialog.getByRole('button', { name: '确认删除 2 个体系', exact: true }).click();
  await deleteSystemDialog.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '取消批量管理', exact: true }).click();
  await visible(page.getByRole('button', { name: '打开体系「待归类」', exact: true }));
  assert.equal(await systemCard.count(), 0);
  assert.equal(await page.getByRole('button', { name: `打开体系「${emptySystem.title}」`, exact: true }).count(), 0);
  assert.equal(new URL(page.url()).hash, '#/wiki');
  await page.getByRole('button', { name: '打开体系「待归类」', exact: true }).click();
  await page.waitForURL('**/#/wiki?system=unassigned');
  await visible(page.getByRole('heading', { name: readyToPublish.title, exact: true }));
  await visible(page.getByRole('heading', { name: needsEvidence.title, exact: true }));
  const remainingSystems = (await server.request('/api/wiki/systems')).data;
  assert.ok(!remainingSystems.some(item => [system.id, emptySystem.id].includes(item.id)));
  console.log('✓ 体系批量管理支持全选、取消、确认删除多个体系与知识页归档');

  const invite = (await server.request('/api/team/invitations', { method: 'POST', body: { role: 'viewer' } })).data;
  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' }), mobile = await mobileContext.newPage(); mobile.on('pageerror', e => errors.push(e.message));
  await mobile.goto(`${server.base}/#/join?token=${invite.token}`); await mobile.getByLabel('成员账号', { exact: true }).fill('wikiviewer'); await mobile.getByLabel('显示姓名', { exact: true }).fill('Wiki 只读者'); await mobile.getByLabel('设置访问密码', { exact: true }).fill('viewer-browser-password'); await mobile.getByLabel('确认访问密码', { exact: true }).fill('viewer-browser-password'); await mobile.getByRole('button', { name: '创建账号并加入团队', exact: true }).click(); await visible(mobile.getByRole('heading', { name: '成员与权限', exact: true }));
  await mobile.goto(`${server.base}/#/wiki`);
  await visible(mobile.getByRole('button', { name: `打开体系「${issueSystem.title}」`, exact: true }));
  assert.equal(await mobile.getByRole('button', { name: '批量管理', exact: true }).count(), 0);
  await mobile.goto(`${server.base}/#/wiki/${id}`); await visible(mobile.getByRole('heading', { name: '查找边界实践 boundarybridgealias', exact: true })); assert.equal(await mobile.getByRole('button', { name: '编辑知识页', exact: true }).count(), 0); assert.equal(await mobile.getByRole('button', { name: '核对并发布', exact: true }).count(), 0); assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mobile.getByRole('button', { name: '历史版本', exact: true }).click(); await visible(mobile.getByRole('dialog', { name: '知识页版本记录', exact: true })); await mobile.getByRole('button', { name: '关闭窗口', exact: true }).click(); await mobile.screenshot({ path: join(out, 'wiki-mobile-readonly.png'), fullPage: true });
  console.log('✓ Wiki 手机阅读、代码与证据布局、只读权限和历史窗口关闭');
  assert.deepEqual(errors, []); console.log('Wiki 浏览器验收全部通过。');
} catch (error) {
  console.error('Wiki 验收失败时的编辑器状态：', await page.evaluate(() => ({
    dialogs: [...document.querySelectorAll('[role="dialog"]')].map(dialog => ({
      text: dialog.textContent, body: dialog.querySelector('textarea[rows="13"]')?.value,
      preview: dialog.querySelector('.wiki-preview')?.textContent,
      codeBlocks: dialog.querySelectorAll('pre code').length
    })), alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent)
  })).catch(() => null));
  await page.screenshot({ path: join(out, 'wiki-failure.png'), fullPage: true }).catch(() => {});
  throw error;
} finally { await browser.close(); await server.close(); }
