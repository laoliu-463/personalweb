import { describe, expect, it } from 'vitest';
import {
  base64ToUtf8,
  createEssayTemplate,
  createKnowledgeTemplate,
  encodeRepoPath,
  filterPublishedArticles,
  GitHubStudioClient,
  parseArticleMarkdown,
  renderMarkdownPreview,
  sanitizeSlug,
  serializeArticleMarkdown,
  utf8ToBase64,
} from '../src/lib/studio-client';

describe('studio-client 编解码与 Frontmatter 契约', () => {
  it('UTF-8 与 Base64 往返完全保真（含中文与特殊符号）', () => {
    const sample = '落寞的温柔 · HashMap 为什么扩容是 2 倍？`table[i]` 🚀';
    expect(base64ToUtf8(utf8ToBase64(sample))).toBe(sample);
  });

  it('sanitizeSlug 拦截路径穿越与非法字符', () => {
    expect(sanitizeSlug('../etc/passwd')).toBe('etc-passwd');
    expect(sanitizeSlug('HashMap-Resize.md')).toBe('hashmap-resize');
    expect(sanitizeSlug('   ')).toMatch(/^post-\d{4}-\d{2}-\d{2}$/);
  });

  it('知识讲解模板包含 10 段核心结构且默认为草稿', () => {
    const tpl = createKnowledgeTemplate();
    expect(tpl.draft).toBe(true);
    expect(tpl.body).toContain('我最初困惑的问题');
    expect(tpl.body).toContain('我的理解');
    expect(tpl.body).toContain('代码例子');
    expect(tpl.body).toContain('容易踩的坑');
    expect(tpl.body).toContain('与我的项目有什么关系');
    expect(tpl.body).toContain('还没搞懂的地方');

    const essay = createEssayTemplate();
    expect(essay.category).toBe('随笔');
    expect(essay.draft).toBe(true);
  });

  it('Frontmatter 序列化与反解析保持草稿状态、标签与参考来源一致', () => {
    const original = {
      filename: 'test-post.md',
      title: 'ArrayList 扩容：为什么是 "1.5" 倍',
      description: '旧数组去哪了？',
      pubDate: '2026-12-13',
      updatedDate: '2026-12-14',
      category: 'Java 集合',
      tags: ['Java', 'ArrayList'],
      draft: true,
      references: ['OpenJDK 8 ArrayList.java', 'Java 集合框架文档'],
      body: '## 一、问题\n\n正文内容。',
    };
    const md = serializeArticleMarkdown(original);
    const parsed = parseArticleMarkdown('test-post.md', md, 'sha123');
    expect(parsed.title).toBe(original.title);
    expect(parsed.description).toBe(original.description);
    expect(parsed.pubDate).toBe('2026-12-13');
    expect(parsed.updatedDate).toBe('2026-12-14');
    expect(parsed.category).toBe('Java 集合');
    expect(parsed.tags).toEqual(['Java', 'ArrayList']);
    expect(parsed.draft).toBe(true);
    expect(parsed.references).toEqual(original.references);
    expect(parsed.body.trim()).toBe(original.body);
  });

  it('草稿文章在公开站文章过滤中被严格排除', () => {
    const items = [
      { id: 'pub-1', data: { draft: false } },
      { id: 'pub-2', data: {} },
      { id: 'draft-1', data: { draft: true } },
    ];
    expect(filterPublishedArticles(items).map(i => i.id)).toEqual(['pub-1', 'pub-2']);
  });

  it('Markdown 预览严格转义 XSS 脚本、协议相对链接与占位符伪造攻击', () => {
    const html = renderMarkdownPreview(
      '# 标题\n\n<script>alert(1)</script>\n\n[点我](javascript:alert(2))\n\n[协议相对](//evil.example/phish)\n\n`x` [伪造](@@CODE0@@) [真零字节](\u0000CODE_0\u0000)\n\n[安全链接](https://github.com/lonely-tenderness)',
    );
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('evil.example');
    expect(html).not.toContain('href="<code>');
    expect(html).toContain('href="https://github.com/lonely-tenderness"');
  });

  it('encodeRepoPath 逐段编码特殊字符并显式拒绝空段与点段穿越', () => {
    expect(encodeRepoPath('src/content/articles/a#b?c%d.md')).toBe(
      'src/content/articles/a%23b%3Fc%25d.md',
    );
    expect(() => encodeRepoPath('../secret.md')).toThrow(/非法仓库路径段/);
    expect(() => encodeRepoPath('src//double.md')).toThrow(/非法仓库路径段/);
    expect(() => encodeRepoPath('src/./a.md')).toThrow(/非法仓库路径段/);
  });

  it('GitHubStudioClient 校验无写权限 Token 时明确报错拒绝', async () => {
    const mockFetch = async () =>
      ({
        ok: true,
        json: async () => ({
          full_name: 'lonely-tenderness/personalweb',
          default_branch: 'main',
          permissions: { push: false },
        }),
      }) as Response;

    const client = new GitHubStudioClient(
      { owner: 'lonely-tenderness', repo: 'personalweb', branch: 'main', token: 'fake' },
      mockFetch as unknown as typeof fetch,
    );
    await expect(client.verifyAccess()).rejects.toThrow(/写入权限/);
  });
});
