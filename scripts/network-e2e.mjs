import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { testServer } from '../tests/helpers.mjs';

const password = 'browser-network-test-password';
const server = await testServer();
let browser;

try {
  const setup = await server.request('/api/auth/setup', { method: 'POST', body: { password } });
  assert.equal(setup.status, 201);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  await context.addCookies([{ name: 'zhixu_session', value: server.getCookie().split('=')[1], url: server.base }]);
  const page = await context.newPage();
  await page.clock.install();
  const visible = locator => locator.waitFor({ state: 'visible', timeout: 15000 });
  const navigation = page.getByRole('navigation', { name: '主要功能' });
  const navigate = name => navigation.getByRole('button', { name, exact: true }).click();
  const loginHeading = page.getByRole('heading', { name: '欢迎回到知序' });
  const localizedError = page.getByRole('alert').filter({ hasText: /网络|连接/ });

  let authDisconnected = true;
  let failedAuthRequests = 0;
  await page.route('**/api/auth', route => {
    if (!authDisconnected) return route.continue();
    failedAuthRequests++;
    return route.abort('connectionreset');
  });
  await page.goto(server.base);
  await visible(localizedError);
  assert.equal(failedAuthRequests, 3);
  authDisconnected = false;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await visible(navigation);

  let planReads = 0;
  let planWrites = 0;
  let planWriteDisconnected = true;
  await page.route('**/api/plans', route => {
    if (route.request().method() === 'GET') {
      planReads++;
      if (planReads === 1) return route.abort('connectionreset');
      if (planReads === 2) return route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad Gateway</h1>' });
    } else if (route.request().method() === 'POST') {
      planWrites++;
      if (planWriteDisconnected) return route.abort('connectionreset');
    }
    return route.continue();
  });
  await navigate('学习计划');
  await visible(page.getByRole('heading', { name: '从一个可以完成的小目标开始' }));
  assert.equal(planReads, 3);
  await page.getByRole('button', { name: '新建计划' }).click();
  const title = page.getByLabel('计划名称', { exact: true });
  const draft = '网络恢复后继续编辑';
  await title.fill(draft);

  const warning = page.getByText('暂时无法确认登录状态', { exact: false });
  const authFailuresBeforePoll = failedAuthRequests;
  authDisconnected = true;
  await page.clock.fastForward(30000);
  await visible(warning);
  assert.equal(failedAuthRequests - authFailuresBeforePoll, 3);
  assert.equal(await navigation.isVisible(), true);
  assert.equal(await title.inputValue(), draft);
  authDisconnected = false;
  await page.clock.fastForward(30000);
  await warning.waitFor({ state: 'hidden' });
  assert.equal(await title.inputValue(), draft);

  const save = page.getByRole('button', { name: '保存计划', exact: true });
  await save.click();
  await visible(localizedError);
  await page.clock.runFor(5000);
  assert.equal(planWrites, 1);
  assert.equal(await title.inputValue(), draft);
  planWriteDisconnected = false;
  await save.click();
  await visible(page.getByRole('heading', { name: draft }));
  assert.equal(planWrites, 2);

  let unauthorizedReads = 0;
  const unauthorized = route => {
    unauthorizedReads++;
    return route.fulfill({ status: 401, json: { error: '请先登录。' } });
  };
  await page.route('**/api/sources', unauthorized);
  await navigate('我的资料库');
  await visible(loginHeading);
  assert.equal(unauthorizedReads, 1);
  await page.unroute('**/api/sources', unauthorized);
  await page.getByLabel('访问密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: '进入我的知识空间' }).click();
  await visible(navigation);
  await navigate('学习计划');
  await visible(page.getByRole('heading', { name: draft }));
  await context.clearCookies({ name: 'zhixu_session' });
  const expiredCheck = page.waitForResponse(response => response.url() === server.base + '/api/auth');
  await page.clock.fastForward(30000);
  assert.equal((await expiredCheck).status(), 200);
  await visible(loginHeading);

  console.log('✓ 网络断开与 502 恢复、启动失败中文提示、登录检查期间保留编辑、写请求不重复、会话过期回到登录');
} finally {
  await browser?.close();
  await server.close();
}
