// 全站浏览器验收脚本：落寞的温柔个人求职 + 知识讲解网站（紫藤花棚首屏 + 单页滚动叙事）。

async (page) => {
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const origin = 'http://127.0.0.1:4321';
  const externalRequests = [];
  page.on('request', req => {
    const url = req.url();
    if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:')) {
      externalRequests.push(url);
    }
  });

  // 1) 三端视口首页检查：无横向溢出、30秒关键求职信息完整、无旧署名与资料站目录
  for (const vp of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'tablet', width: 768, height: 1024 },
    { name: 'phone', width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const res = await page.goto(origin + '/');
    check(res?.ok(), `首页在 ${vp.name} 无法访问`);
    const info = await page.evaluate(() => ({
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      text: document.body.innerText,
      hasAudio: !!document.querySelector('audio, #music-toggle, #sound'),
      hasCanvas: !!document.querySelector('.js-canvas-container canvas'),
    }));
    check(!info.overflowX, `首页在 ${vp.name} 出现横向溢出`);
    check(info.text.includes('落寞的温柔'), '缺少站主昵称');
    check(info.text.includes('2028 届') && info.text.includes('Java 全栈'), '缺少岗位与阶段');
    check(!info.text.includes('老刘') && !info.text.includes('JavaGuide') && !info.text.includes('小林'), '首页出现禁止或旧署名文本');
    check(!info.hasAudio, '求职版仍残留音频控件');
  }

  // 2) 全路由可访问与无横向溢出：作品列表、3 个独立作品详情页、知识讲解列表与筛选、文章详情与代码复制、自述
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const route of [
    '/projects/',
    '/projects/my-first-project/',
    '/projects/personalweb/',
    '/projects/saas/',
    '/articles/',
    '/about/',
  ]) {
    const r = await page.goto(origin + route);
    check(r?.ok(), `${route} 访问失败`);
    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check(!overflowX, `${route} 出现横向溢出`);
  }

  // 3) 知识讲解筛选与文章代码块复制按钮检查
  await page.goto(origin + '/articles/');
  await page.locator('[data-filter="随笔"]').click();
  const visibleEssay = await page.locator('#article-list .article-row:not([data-hidden="true"])').count();
  check(visibleEssay >= 1, '主题筛选未正常工作');

  await page.locator('[data-filter="Java 集合"]').click();
  await page.locator('#article-list .article-row:not([data-hidden="true"])').first().click();
  await page.waitForURL('**/articles/**');
  const copyBtns = await page.locator('.code-copy-btn').count();
  check(copyBtns >= 1, '技术文章详情页缺少代码复制按钮');

  check(externalRequests.length === 0, `存在外部网络请求: ${externalRequests.join(', ')}`);
  return { passed: true, copyBtns, externalRequests: externalRequests.length };
};
