// 站内 /studio/ 写作与发布核心引擎：
// 纯原生零重型依赖，负责 UTF-8/二进制 Base64 编解码、Frontmatter 双向解析、
// 10 段固定结构知识讲解模板、安全 Markdown 实时预览与 GitHub Contents REST API 交互。

export interface ArticleDraft {
  filename: string;
  sha?: string | undefined;
  title: string;
  description: string;
  pubDate: string;
  updatedDate: string;
  category: string;
  tags: string[];
  draft: boolean;
  references: string[];
  body: string;
}

export interface StudioConfig {
  owner: string;
  repo: string;
  branch: string;
  token: string;
}

export interface CommitResult {
  sha: string;
  commitUrl: string;
  path: string;
}

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 单图 4MB 上限

/** 过滤已发布文章（draft === true 的草稿不出现在公开页面和 RSS 中） */
export function filterPublishedArticles<T extends { data: { draft?: boolean | undefined } }>(
  items: T[],
): T[] {
  return items.filter(item => item.data.draft !== true);
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    let part = '';
    for (let j = 0; j < slice.length; j++) {
      part += String.fromCharCode(slice[j] ?? 0);
    }
    binary += part;
  }
  return btoa(binary);
}

export function utf8ToBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text));
}

export function base64ToUtf8(base64: string): string {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeSlug(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/\.mdx?$/i, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `post-${todayIsoDate()}`;
}

export function createKnowledgeTemplate(): ArticleDraft {
  return {
    filename: `java-note-${todayIsoDate()}.md`,
    title: '',
    description: '',
    pubDate: todayIsoDate(),
    updatedDate: '',
    category: 'Java 集合',
    tags: ['Java'],
    draft: true,
    references: [],
    body: [
      '## 一、我最初困惑的问题',
      '',
      '写出当时卡住你的具体问题，以及为什么书上或教程里的一句话没让你真正懂。',
      '',
      '## 二、我的理解',
      '',
      '用自己的话概括核心机制，假设读者刚开始学这部分内容。',
      '',
      '## 三、代码例子',
      '',
      '```java',
      '// 放一段你自己亲手跑通并验证过的最小代码例子',
      '```',
      '',
      '## 四、为什么这样工作',
      '',
      '顺着关键源码或底层数据结构，把每一步因果关系拆开讲清楚。',
      '',
      '## 五、换个场景会怎样',
      '',
      '如果把并发量、数据量或参数条件换一下，结果会发生什么变化？',
      '',
      '## 六、容易踩的坑',
      '',
      '- 坑点 1：现象是什么，根因在哪里，如何避免。',
      '',
      '## 七、与我的项目有什么关系',
      '',
      '这部分知识在我做过的项目或正在写的 Java 小程序里，具体用在哪里。',
      '',
      '## 八、现在的结论',
      '',
      '用 2 到 3 句话收束成可复用的判断标准。',
      '',
      '## 九、还没搞懂的地方',
      '',
      '诚实记下目前还没完全弄透的边界问题，留待后续继续查证。',
      '',
    ].join('\n'),
  };
}

export function createEssayTemplate(): ArticleDraft {
  return {
    filename: `essay-${todayIsoDate()}.md`,
    title: '',
    description: '',
    pubDate: todayIsoDate(),
    updatedDate: '',
    category: '随笔',
    tags: ['随笔'],
    draft: true,
    references: [],
    body: '从这一刻的真实想法开始写。\n',
  };
}

function escapeYamlString(value: string): string {
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function unquoteYaml(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  return trimmed;
}

function parseInlineArray(raw: string): string[] {
  const inner = raw.trim().replace(/^\[/, '').replace(/\]$/, '').trim();
  if (!inner) return [];
  return inner
    .split(',')
    .map(item => unquoteYaml(item))
    .filter(Boolean);
}

export function parseArticleMarkdown(filename: string, raw: string, sha?: string): ArticleDraft {
  const normalized = raw.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const fmBlock = match?.[1] ?? '';
  const body = (match?.[2] ?? normalized).replace(/^\n+/, '');

  const draft: ArticleDraft = {
    filename,
    sha,
    title: filename.replace(/\.mdx?$/i, ''),
    description: '',
    pubDate: todayIsoDate(),
    updatedDate: '',
    category: 'Java 集合',
    tags: [],
    draft: false,
    references: [],
    body,
  };

  if (!fmBlock) return draft;

  const lines = fmBlock.split('\n');
  let activeListKey: 'tags' | 'references' | null = null;

  for (const line of lines) {
    if (/^\s*-\s+/.test(line) && activeListKey) {
      const val = unquoteYaml(line.replace(/^\s*-\s+/, ''));
      if (val) draft[activeListKey].push(val);
      continue;
    }
    activeListKey = null;

    const kv = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    const value = (kv[2] ?? '').trim();

    if (key === 'title') draft.title = unquoteYaml(value);
    else if (key === 'description') draft.description = unquoteYaml(value);
    else if (key === 'pubDate') draft.pubDate = unquoteYaml(value).slice(0, 10);
    else if (key === 'updatedDate') draft.updatedDate = unquoteYaml(value).slice(0, 10);
    else if (key === 'category') draft.category = unquoteYaml(value);
    else if (key === 'draft') draft.draft = value.toLowerCase() === 'true';
    else if (key === 'tags') {
      if (value.startsWith('[')) {
        draft.tags = parseInlineArray(value);
      } else {
        draft.tags = [];
        activeListKey = 'tags';
      }
    } else if (key === 'references') {
      if (value.startsWith('[')) {
        draft.references = parseInlineArray(value);
      } else {
        draft.references = [];
        activeListKey = 'references';
      }
    }
  }

  return draft;
}

export function serializeArticleMarkdown(article: ArticleDraft): string {
  const lines: string[] = [
    '---',
    `title: ${escapeYamlString(article.title.trim() || '未命名文章')}`,
    `description: ${escapeYamlString(article.description.trim())}`,
    `pubDate: ${article.pubDate.trim() || todayIsoDate()}`,
  ];

  if (article.updatedDate.trim()) {
    lines.push(`updatedDate: ${article.updatedDate.trim()}`);
  }

  lines.push(`category: ${escapeYamlString(article.category.trim() || 'Java 集合')}`);

  const cleanTags = article.tags.map(t => t.trim()).filter(Boolean);
  lines.push(`tags: [${cleanTags.map(escapeYamlString).join(', ')}]`);
  lines.push(`draft: ${article.draft ? 'true' : 'false'}`);

  const cleanRefs = article.references.map(r => r.trim()).filter(Boolean);
  if (cleanRefs.length > 0) {
    lines.push('references:');
    for (const ref of cleanRefs) {
      lines.push(`  - ${escapeYamlString(ref)}`);
    }
  }

  lines.push('---', '');
  const cleanBody = article.body.replace(/\r\n/g, '\n').trimEnd();
  return `${lines.join('\n')}${cleanBody}\n`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function encodeRepoPath(repoPath: string): string {
  const segments = repoPath.split('/');
  if (segments.length === 0) {
    throw new Error('仓库路径不能为空');
  }
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      throw new Error(`非法仓库路径段：${repoPath}`);
    }
  }
  return segments.map(seg => encodeURIComponent(seg)).join('/');
}

function sanitizeHref(url: string): string {
  const trimmed = url.trim();
  if (trimmed.includes('\u0000')) return '#';
  if (/^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return '#';
}

function formatInline(raw: string): string {
  // 先清除可能伪造占位符的零字节，再转义 HTML
  let out = escapeHtml(raw.replace(/\u0000/g, ''));
  // 行内代码使用不可伪造的零字节边界占位保护
  const codeSlots: string[] = [];
  out = out.replace(/`([^`]+)`/g, (_, code: string) => {
    const idx = codeSlots.push(`<code>${code}</code>`) - 1;
    return `\u0000CODE_${idx}\u0000`;
  });
  // 图片 ![alt](src)
  out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt: string, src: string) => {
    return `<img src="${sanitizeHref(src)}" alt="${alt}" loading="lazy" />`;
  });
  // 链接 [text](url)
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, href: string) => {
    return `<a href="${sanitizeHref(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  // 加粗与斜体
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // 还原行内代码（仅在安全正文节点，绝不进入已校验的 href/src 属性）
  out = out.replace(/\u0000CODE_(\d+)\u0000/g, (_, i: string) => codeSlots[Number(i)] ?? '');
  return out;
}

/** 安全轻量 Markdown 实时预览渲染器（严格转义 HTML，零 XSS 风险） */
export function renderMarkdownPreview(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCode = false;
  let codeLang = '';
  let codeLines: string[] = [];
  let inList = false;
  let inQuote = false;
  let paraLines: string[] = [];

  const flushPara = () => {
    if (paraLines.length > 0) {
      html.push(`<p>${formatInline(paraLines.join('<br />'))}</p>`);
      paraLines = [];
    }
  };
  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };
  const closeQuote = () => {
    if (inQuote) {
      html.push('</blockquote>');
      inQuote = false;
    }
  };

  for (const line of lines) {
    const fence = line.match(/^```([A-Za-z0-9_-]*)\s*$/);
    if (fence) {
      if (!inCode) {
        flushPara();
        closeList();
        closeQuote();
        inCode = true;
        codeLang = escapeHtml(fence[1] ?? '');
        codeLines = [];
      } else {
        html.push(
          `<pre><code class="lang-${codeLang}">${escapeHtml(codeLines.join('\n'))}</code></pre>`,
        );
        inCode = false;
      }
      continue;
    }

    if (inCode) {
      codeLines.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushPara();
      closeList();
      closeQuote();
      continue;
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushPara();
      closeList();
      closeQuote();
      const level = heading[1]?.length ?? 2;
      html.push(`<h${level}>${formatInline(heading[2] ?? '')}</h${level}>`);
      continue;
    }

    if (trimmed.startsWith('> ')) {
      flushPara();
      closeList();
      if (!inQuote) {
        html.push('<blockquote>');
        inQuote = true;
      }
      html.push(`<p>${formatInline(trimmed.slice(2))}</p>`);
      continue;
    } else {
      closeQuote();
    }

    if (/^[-*]\s+/.test(trimmed)) {
      flushPara();
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${formatInline(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
      continue;
    } else {
      closeList();
    }

    paraLines.push(trimmed);
  }

  if (inCode) {
    html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }
  flushPara();
  closeList();
  closeQuote();

  return html.join('\n');
}

export class GitHubStudioClient {
  private readonly cfg: StudioConfig;
  private readonly fetchImpl: typeof fetch;

  constructor(
    cfg: StudioConfig,
    fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init),
  ) {
    this.cfg = cfg;
    this.fetchImpl = fetchImpl;
  }

  private headers(): Record<string, string> {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.cfg.token.trim()}`,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.fetchImpl(`https://api.github.com${path}`, {
      ...init,
      headers: {
        ...this.headers(),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const err = (await res.json()) as { message?: string };
        if (err.message) detail = `${detail}: ${err.message}`;
      } catch {
        // 忽略非 JSON 错误体
      }
      throw new Error(detail);
    }
    return (await res.json()) as T;
  }

  async verifyAccess(): Promise<{ fullName: string; defaultBranch: string }> {
    const repo = await this.request<{
      full_name: string;
      default_branch: string;
      permissions?: { push?: boolean };
    }>(`/repos/${encodeURIComponent(this.cfg.owner)}/${encodeURIComponent(this.cfg.repo)}`);
    if (!repo.permissions?.push) {
      throw new Error('当前 Token 缺少该仓库的 Contents 写入权限，请重新生成具备 Contents: Read and write 权限的 Fine-grained Token。');
    }
    return {
      fullName: repo.full_name,
      defaultBranch: repo.default_branch || this.cfg.branch,
    };
  }

  async readTextFile(repoPath: string): Promise<{ content: string; sha: string }> {
    const data = await this.request<{ content?: string; sha: string }>(
      `/repos/${encodeURIComponent(this.cfg.owner)}/${encodeURIComponent(this.cfg.repo)}/contents/${encodeRepoPath(repoPath)}?ref=${encodeURIComponent(this.cfg.branch)}`,
    );
    return {
      content: base64ToUtf8(data.content ?? ''),
      sha: data.sha,
    };
  }

  async listArticles(): Promise<ArticleDraft[]> {
    const entries = await this.request<Array<{ name: string; path: string; type: string; sha: string }>>(
      `/repos/${encodeURIComponent(this.cfg.owner)}/${encodeURIComponent(this.cfg.repo)}/contents/src/content/articles?ref=${encodeURIComponent(this.cfg.branch)}`,
    );
    const mdEntries = entries.filter(item => item.type === 'file' && /\.mdx?$/i.test(item.name));
    const loaded = await Promise.all(
      mdEntries.map(async entry => {
        const file = await this.readTextFile(entry.path);
        return parseArticleMarkdown(entry.name, file.content, file.sha);
      }),
    );
    return loaded.sort(
      (a, b) => b.pubDate.localeCompare(a.pubDate) || a.filename.localeCompare(b.filename),
    );
  }

  async saveTextFile(
    repoPath: string,
    text: string,
    message: string,
    sha?: string,
  ): Promise<CommitResult> {
    const body: Record<string, unknown> = {
      message,
      content: utf8ToBase64(text),
      branch: this.cfg.branch,
    };
    if (sha) body['sha'] = sha;

    const res = await this.request<{
      content?: { sha?: string; path?: string };
      commit?: { html_url?: string };
    }>(`/repos/${encodeURIComponent(this.cfg.owner)}/${encodeURIComponent(this.cfg.repo)}/contents/${encodeRepoPath(repoPath)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });

    return {
      sha: res.content?.sha ?? '',
      path: res.content?.path ?? repoPath,
      commitUrl: res.commit?.html_url ?? '',
    };
  }

  async deleteFile(repoPath: string, sha: string, message: string): Promise<void> {
    await this.request(`/repos/${encodeURIComponent(this.cfg.owner)}/${encodeURIComponent(this.cfg.repo)}/contents/${encodeRepoPath(repoPath)}`, {
      method: 'DELETE',
      body: JSON.stringify({
        message,
        sha,
        branch: this.cfg.branch,
      }),
    });
  }

  async uploadImage(file: File | Blob, filenameHint = 'image.png'): Promise<{ publicUrl: string; commitUrl: string }> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error('图片体积超过 4MB 上限，请先压缩后再上传。');
    }
    const extMatch = filenameHint.match(/\.([a-zA-Z0-9]+)$/);
    const mimeExt = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
    const ext = (extMatch?.[1] || mimeExt).toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    if (!['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].includes(ext)) {
      throw new Error(`不支持的图片格式：.${ext}`);
    }

    const baseName = sanitizeSlug(filenameHint.replace(/\.[^.]+$/, ''));
    const month = todayIsoDate().slice(0, 7);
    const stamped = `${Date.now().toString(36)}-${baseName}.${ext}`;
    const repoPath = `public/uploads/${month}/${stamped}`;

    const bytes = new Uint8Array(await file.arrayBuffer());
    const res = await this.request<{ commit?: { html_url?: string } }>(
      `/repos/${encodeURIComponent(this.cfg.owner)}/${encodeURIComponent(this.cfg.repo)}/contents/${encodeRepoPath(repoPath)}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          message: `assets: 上传文章插图 ${stamped}`,
          content: bytesToBase64(bytes),
          branch: this.cfg.branch,
        }),
      },
    );

    return {
      publicUrl: `/uploads/${month}/${stamped}`,
      commitUrl: res.commit?.html_url ?? '',
    };
  }
}
