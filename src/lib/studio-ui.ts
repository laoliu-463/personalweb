// 站内 /studio/ 写作发布台前端控制器：
// 负责 Token 验证锁屏、文章(草稿/公开/10段骨架/实时预览/剪贴板传图)、
// 真实作品复盘(projects.json) 与 NOW/成长里程碑(site-status.json) 的全可视化编辑与提交。

import type { MilestoneItem, RealProject, SiteStatusData } from '../data/real-projects';
import {
  createEssayTemplate,
  createKnowledgeTemplate,
  GitHubStudioClient,
  renderMarkdownPreview,
  sanitizeSlug,
  serializeArticleMarkdown,
  todayIsoDate,
  type ArticleDraft,
} from './studio-client';
import { GITHUB_USERNAME } from './config.mjs';

const STORAGE_KEY = 'lt_studio_session_v1';
const DEFAULT_REPO = 'personalweb';
const DEFAULT_BRANCH = 'main';

interface StoredSession {
  owner: string;
  repo: string;
  branch: string;
  token: string;
}

function qs<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Studio UI missing element: ${selector}`);
  return el;
}

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (!parsed.token) return null;
    return {
      owner: parsed.owner || GITHUB_USERNAME,
      repo: parsed.repo || DEFAULT_REPO,
      branch: parsed.branch || DEFAULT_BRANCH,
      token: parsed.token,
    };
  } catch {
    return null;
  }
}

export function initStudioApp(): void {
  const authGate = qs<HTMLElement>('#studio-auth');
  const workspace = qs<HTMLElement>('#studio-workspace');
  const authForm = qs<HTMLFormElement>('#auth-form');
  const authError = qs<HTMLElement>('#auth-error');
  const tokenInput = qs<HTMLInputElement>('#auth-token');
  const branchInput = qs<HTMLInputElement>('#auth-branch');
  const toastEl = qs<HTMLElement>('#studio-toast');
  const repoBadge = qs<HTMLElement>('#studio-repo-badge');

  let client: GitHubStudioClient | null = null;
  let articles: ArticleDraft[] = [];
  let activeArticleIdx = -1;
  let isNewArticle = false;
  let articleDirty = false;
  let busy = false;

  let projects: RealProject[] = [];
  let projectsSha = '';
  let activeProjectIdx = 0;

  let siteStatus: SiteStatusData = {
    nowTask: { label: 'NOW', title: '', steps: ['查资料', '自己写', '调试', '复盘'] },
    milestones: [],
  };
  let statusSha = '';

  const formatCommitError = (action: string, err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    if (raw.includes('409') || raw.toLowerCase().includes('does not match')) {
      return `${action}冲突（HTTP 409）：仓库文件已有更新版本，请点击右上角「重新同步」后再提交，以免覆盖外部改动。`;
    }
    return `${action}失败：${raw}`;
  };

  const confirmLeaveDirtyArticle = (): boolean => {
    if (!articleDirty) return true;
    return window.confirm('当前文章有尚未保存的修改，确定放弃这些修改并切换吗？');
  };

  const showToast = (msg: string, isError = false, linkUrl = '') => {
    toastEl.textContent = '';
    toastEl.dataset.state = isError ? 'error' : 'ok';
    toastEl.hidden = false;
    const span = document.createElement('span');
    span.textContent = msg;
    toastEl.appendChild(span);
    if (linkUrl) {
      const a = document.createElement('a');
      a.href = linkUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = '查看本次提交 ↗';
      toastEl.appendChild(a);
    }
  };

  // ==================== Tab 切换 ====================
  const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-studio-tab]'));
  const tabPanels = Array.from(document.querySelectorAll<HTMLElement>('[data-studio-panel]'));
  for (const btn of tabButtons) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.studioTab;
      for (const b of tabButtons) {
        b.setAttribute('aria-selected', String(b === btn));
      }
      for (const panel of tabPanels) {
        panel.hidden = panel.dataset.studioPanel !== target;
      }
    });
  }

  // ==================== 文章编辑区 ====================
  const artListEl = qs<HTMLElement>('#art-list');
  const artTitle = qs<HTMLInputElement>('#art-title');
  const artSlug = qs<HTMLInputElement>('#art-slug');
  const artDesc = qs<HTMLInputElement>('#art-desc');
  const artCategory = qs<HTMLInputElement>('#art-category');
  const artTags = qs<HTMLInputElement>('#art-tags');
  const artDate = qs<HTMLInputElement>('#art-date');
  const artDraft = qs<HTMLInputElement>('#art-draft');
  const artRefs = qs<HTMLTextAreaElement>('#art-refs');
  const artBody = qs<HTMLTextAreaElement>('#art-body');
  const artPreview = qs<HTMLElement>('#art-preview');
  const artDeleteBtn = qs<HTMLButtonElement>('#art-delete-btn');
  const imgInput = qs<HTMLInputElement>('#art-img-input');

  const syncPreview = () => {
    artPreview.innerHTML = renderMarkdownPreview(artBody.value);
  };

  const renderArticleList = () => {
    artListEl.textContent = '';
    articles.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'studio-list-item';
      btn.dataset.active = String(!isNewArticle && idx === activeArticleIdx);

      const top = document.createElement('div');
      top.className = 'studio-item-top';
      const status = document.createElement('span');
      status.className = item.draft ? 'studio-pill studio-pill--draft' : 'studio-pill studio-pill--pub';
      status.textContent = item.draft ? '草稿' : '已发布';
      const date = document.createElement('span');
      date.className = 'studio-item-date';
      date.textContent = item.pubDate;
      top.append(status, date);

      const title = document.createElement('strong');
      title.textContent = item.title || item.filename;

      const meta = document.createElement('span');
      meta.className = 'studio-item-meta';
      meta.textContent = `${item.category} · ${item.filename}`;

      btn.append(top, title, meta);
      btn.addEventListener('click', () => {
        if (!confirmLeaveDirtyArticle()) return;
        isNewArticle = false;
        activeArticleIdx = idx;
        fillArticleForm(item);
        renderArticleList();
      });
      artListEl.appendChild(btn);
    });
  };

  const fillArticleForm = (item: ArticleDraft) => {
    artTitle.value = item.title;
    artSlug.value = item.filename.replace(/\.mdx?$/i, '');
    artSlug.disabled = !isNewArticle;
    artDesc.value = item.description;
    artCategory.value = item.category;
    artTags.value = item.tags.join(', ');
    artDate.value = item.pubDate;
    artDraft.checked = item.draft;
    artRefs.value = item.references.join('\n');
    artBody.value = item.body;
    artDeleteBtn.hidden = isNewArticle || !item.sha;
    articleDirty = false;
    syncPreview();
  };

  const collectArticleFromForm = (forceDraft?: boolean): ArticleDraft => {
    const existing = !isNewArticle ? articles[activeArticleIdx] : undefined;
    const safeSlug = sanitizeSlug(artSlug.value || artTitle.value);
    const filename = isNewArticle ? `${safeSlug}.md` : (existing?.filename ?? `${safeSlug}.md`);
    return {
      filename,
      sha: existing?.sha,
      title: artTitle.value.trim(),
      description: artDesc.value.trim(),
      pubDate: artDate.value.trim() || todayIsoDate(),
      updatedDate: existing ? todayIsoDate() : '',
      category: artCategory.value.trim() || 'Java 集合',
      tags: artTags.value
        .split(/[,，]/)
        .map(s => s.trim())
        .filter(Boolean),
      draft: forceDraft ?? artDraft.checked,
      references: artRefs.value
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean),
      body: artBody.value,
    };
  };

  artBody.addEventListener('input', () => {
    articleDirty = true;
    syncPreview();
  });
  for (const field of [artTitle, artSlug, artDesc, artCategory, artTags, artDate, artDraft, artRefs]) {
    field.addEventListener('input', () => { articleDirty = true; });
    field.addEventListener('change', () => { articleDirty = true; });
  }

  qs<HTMLButtonElement>('#btn-new-knowledge').addEventListener('click', () => {
    if (!confirmLeaveDirtyArticle()) return;
    isNewArticle = true;
    activeArticleIdx = -1;
    fillArticleForm(createKnowledgeTemplate());
    renderArticleList();
    artTitle.focus();
  });

  qs<HTMLButtonElement>('#btn-new-essay').addEventListener('click', () => {
    if (!confirmLeaveDirtyArticle()) return;
    isNewArticle = true;
    activeArticleIdx = -1;
    fillArticleForm(createEssayTemplate());
    renderArticleList();
    artTitle.focus();
  });

  const insertImageAtCursor = (markdownSnippet: string) => {
    const start = artBody.selectionStart ?? artBody.value.length;
    const end = artBody.selectionEnd ?? artBody.value.length;
    const before = artBody.value.slice(0, start);
    const after = artBody.value.slice(end);
    artBody.value = `${before}\n${markdownSnippet}\n${after}`;
    syncPreview();
  };

  const handleImageUpload = async (file: File) => {
    if (!client) return;
    try {
      showToast('正在上传图片到仓库 public/uploads/ ...');
      const { publicUrl, commitUrl } = await client.uploadImage(file, file.name || 'paste.png');
      const alt = (file.name || '插图').replace(/\.[^.]+$/, '');
      insertImageAtCursor(`![${alt}](${publicUrl})`);
      showToast(`图片已上传并插入：${publicUrl}`, false, commitUrl);
    } catch (err) {
      showToast(`图片上传失败：${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  qs<HTMLButtonElement>('#btn-upload-img').addEventListener('click', () => imgInput.click());
  imgInput.addEventListener('change', () => {
    const file = imgInput.files?.[0];
    if (file) void handleImageUpload(file);
    imgInput.value = '';
  });

  artBody.addEventListener('paste', event => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          void handleImageUpload(file);
          return;
        }
      }
    }
  });

  const saveDraftBtn = qs<HTMLButtonElement>('#art-save-draft-btn');
  const publishBtn = qs<HTMLButtonElement>('#art-publish-btn');

  const setArticleButtonsDisabled = (disabled: boolean) => {
    saveDraftBtn.disabled = disabled;
    publishBtn.disabled = disabled;
    artDeleteBtn.disabled = disabled;
  };

  const saveArticle = async (forceDraft: boolean) => {
    if (!client || busy) return;
    const payload = collectArticleFromForm(forceDraft);
    if (!payload.title) {
      showToast('请先填写文章标题后再保存。', true);
      artTitle.focus();
      return;
    }
    const repoPath = `src/content/articles/${payload.filename}`;
    const actionLabel = forceDraft ? '保存草稿' : '公开发布';
    busy = true;
    setArticleButtonsDisabled(true);
    try {
      showToast(`正在${actionLabel}：${payload.filename} ...`);
      const md = serializeArticleMarkdown(payload);
      const res = await client.saveTextFile(
        repoPath,
        md,
        `${forceDraft ? 'docs(draft)' : 'feat(post)'}: ${actionLabel}《${payload.title}》`,
        payload.sha,
      );
      payload.sha = res.sha;
      artDraft.checked = forceDraft;
      if (isNewArticle) {
        articles.unshift(payload);
        isNewArticle = false;
        activeArticleIdx = 0;
      } else if (activeArticleIdx >= 0) {
        articles[activeArticleIdx] = payload;
      }
      fillArticleForm(payload);
      renderArticleList();
      showToast(
        `${actionLabel}成功！Vercel 将在约 30 到 60 秒内自动构建更新。`,
        false,
        res.commitUrl,
      );
    } catch (err) {
      showToast(formatCommitError(actionLabel, err), true);
    } finally {
      busy = false;
      setArticleButtonsDisabled(false);
    }
  };

  saveDraftBtn.addEventListener('click', () => void saveArticle(true));
  publishBtn.addEventListener('click', () => void saveArticle(false));

  artDeleteBtn.addEventListener('click', async () => {
    if (!client || isNewArticle || busy) return;
    const current = articles[activeArticleIdx];
    if (!current || !current.sha) return;
    if (!window.confirm(`确定从仓库删除文章《${current.title}》（${current.filename}）吗？此操作可从 Git 历史恢复。`)) {
      return;
    }
    busy = true;
    setArticleButtonsDisabled(true);
    try {
      showToast(`正在删除 ${current.filename} ...`);
      await client.deleteFile(
        `src/content/articles/${current.filename}`,
        current.sha,
        `chore(post): 删除文章 ${current.filename}`,
      );
      articles.splice(activeArticleIdx, 1);
      if (articles.length > 0) {
        activeArticleIdx = 0;
        const first = articles[0];
        if (first) fillArticleForm(first);
      } else {
        isNewArticle = true;
        activeArticleIdx = -1;
        fillArticleForm(createKnowledgeTemplate());
      }
      renderArticleList();
      showToast('文章已删除并提交到仓库。');
    } catch (err) {
      showToast(formatCommitError('删除', err), true);
    } finally {
      busy = false;
      setArticleButtonsDisabled(false);
    }
  });

  // ==================== 作品复盘编辑区 ====================
  const projListEl = qs<HTMLElement>('#proj-list');
  const projSlug = qs<HTMLInputElement>('#proj-slug');
  const projIndex = qs<HTMLInputElement>('#proj-index');
  const projName = qs<HTMLInputElement>('#proj-name');
  const projYear = qs<HTMLInputElement>('#proj-year');
  const projStatus = qs<HTMLInputElement>('#proj-status');
  const projType = qs<HTMLInputElement>('#proj-type');
  const projLang = qs<HTMLInputElement>('#proj-lang');
  const projTutorial = qs<HTMLInputElement>('#proj-tutorial');
  const projGithub = qs<HTMLInputElement>('#proj-github');
  const projDemo = qs<HTMLInputElement>('#proj-demo');
  const projSummary = qs<HTMLTextAreaElement>('#proj-summary');
  const projSummaryTwo = qs<HTMLTextAreaElement>('#proj-summary-two');
  const projBackground = qs<HTMLTextAreaElement>('#proj-background');
  const projFeatures = qs<HTMLTextAreaElement>('#proj-features');
  const projMyRole = qs<HTMLTextAreaElement>('#proj-my-role');
  const projStuckAt = qs<HTMLTextAreaElement>('#proj-stuck-at');
  const projResolution = qs<HTMLTextAreaElement>('#proj-resolution');
  const projLearned = qs<HTMLTextAreaElement>('#proj-learned');
  const projNext = qs<HTMLTextAreaElement>('#proj-next');

  const syncProjectFormToState = () => {
    const p = projects[activeProjectIdx];
    if (!p) return;
    p.slug = sanitizeSlug(projSlug.value || projName.value);
    p.index = projIndex.value.trim() || String(activeProjectIdx + 1).padStart(2, '0');
    p.name = projName.value.trim();
    p.year = projYear.value.trim();
    p.status = projStatus.value.trim();
    p.type = projType.value.trim();
    p.language = projLang.value.trim();
    p.isTutorial = projTutorial.checked;
    p.github = projGithub.value.trim();
    p.demo = projDemo.value.trim();
    p.summary = projSummary.value.trim();
    p.summaryTwo = projSummaryTwo.value.trim();
    p.background = projBackground.value.trim();
    p.features = projFeatures.value.split('\n').map(s => s.trim()).filter(Boolean);
    p.myRole = projMyRole.value.trim();
    p.stuckAt = projStuckAt.value.trim();
    p.resolution = projResolution.value.trim();
    p.learned = projLearned.value.trim();
    p.customizedOrNext = projNext.value.trim();
  };

  const fillProjectForm = (p: RealProject) => {
    projSlug.value = p.slug;
    projIndex.value = p.index;
    projName.value = p.name;
    projYear.value = p.year;
    projStatus.value = p.status;
    projType.value = p.type;
    projLang.value = p.language ?? '';
    projTutorial.checked = p.isTutorial;
    projGithub.value = p.github;
    projDemo.value = p.demo ?? '';
    projSummary.value = p.summary;
    projSummaryTwo.value = p.summaryTwo;
    projBackground.value = p.background;
    projFeatures.value = p.features.join('\n');
    projMyRole.value = p.myRole;
    projStuckAt.value = p.stuckAt;
    projResolution.value = p.resolution;
    projLearned.value = p.learned;
    projNext.value = p.customizedOrNext;
  };

  const renderProjectList = () => {
    projListEl.textContent = '';
    projects.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'studio-list-item';
      btn.dataset.active = String(idx === activeProjectIdx);
      const top = document.createElement('div');
      top.className = 'studio-item-top';
      const badge = document.createElement('span');
      badge.className = p.isTutorial ? 'studio-pill studio-pill--draft' : 'studio-pill studio-pill--pub';
      badge.textContent = p.isTutorial ? '教程学习项目' : p.index;
      const year = document.createElement('span');
      year.className = 'studio-item-date';
      year.textContent = p.year;
      top.append(badge, year);
      const title = document.createElement('strong');
      title.textContent = p.name || p.slug;
      btn.append(top, title);
      btn.addEventListener('click', () => {
        syncProjectFormToState();
        activeProjectIdx = idx;
        fillProjectForm(p);
        renderProjectList();
      });
      projListEl.appendChild(btn);
    });
  };

  qs<HTMLButtonElement>('#btn-new-project').addEventListener('click', () => {
    syncProjectFormToState();
    const nextNo = String(projects.length + 1).padStart(2, '0');
    const created: RealProject = {
      slug: `project-${nextNo}`,
      index: nextNo,
      name: `new-project-${nextNo}`,
      year: todayIsoDate().slice(0, 4),
      status: '开发中',
      type: 'Java 独立练习项目',
      isTutorial: false,
      summary: '',
      summaryTwo: '',
      background: '',
      features: [],
      myRole: '独立从零设计与编码实现。',
      stuckAt: '',
      resolution: '',
      learned: '',
      customizedOrNext: '',
      github: `https://github.com/${GITHUB_USERNAME}/`,
      demo: '',
      language: 'Java',
    };
    projects.push(created);
    activeProjectIdx = projects.length - 1;
    fillProjectForm(created);
    renderProjectList();
  });

  const projSaveBtn = qs<HTMLButtonElement>('#proj-save-btn');
  projSaveBtn.addEventListener('click', async () => {
    if (!client || busy) return;
    syncProjectFormToState();
    busy = true;
    projSaveBtn.disabled = true;
    try {
      showToast('正在发布作品复盘数据 src/data/projects.json ...');
      const res = await client.saveTextFile(
        'src/data/projects.json',
        `${JSON.stringify({ items: projects }, null, 2)}\n`,
        'docs(projects): 更新真实作品与复盘记录',
        projectsSha || undefined,
      );
      projectsSha = res.sha;
      renderProjectList();
      showToast('作品复盘已提交发布，Vercel 正在自动构建。', false, res.commitUrl);
    } catch (err) {
      showToast(formatCommitError('保存作品', err), true);
    } finally {
      busy = false;
      projSaveBtn.disabled = false;
    }
  });

  // ==================== NOW 与成长里程碑编辑区 ====================
  const nowTitleInput = qs<HTMLInputElement>('#now-title-input');
  const nowStepsInput = qs<HTMLInputElement>('#now-steps-input');
  const milestonesContainer = qs<HTMLElement>('#milestones-editor');

  const renderMilestonesEditor = () => {
    milestonesContainer.textContent = '';
    siteStatus.milestones.forEach((m, idx) => {
      const card = document.createElement('div');
      card.className = 'studio-milestone-card';

      const makeField = (labelText: string, value: string, onChange: (v: string) => void) => {
        const label = document.createElement('label');
        label.className = 'studio-field';
        const span = document.createElement('span');
        span.textContent = labelText;
        const input = document.createElement('input');
        input.type = 'text';
        input.value = value;
        input.addEventListener('input', () => onChange(input.value));
        label.append(span, input);
        return label;
      };

      const row1 = document.createElement('div');
      row1.className = 'studio-grid-2';
      row1.append(
        makeField('日期 / 阶段', m.date, v => { m.date = v; }),
        makeField('状态标签', m.status, v => { m.status = v; }),
      );

      const row2 = makeField('阶段标题', m.title, v => { m.title = v; });
      const row3 = makeField('具体目标（不写百分比）', m.goal, v => { m.goal = v; });

      const row4 = document.createElement('div');
      row4.className = 'studio-grid-2';
      row4.append(
        makeField('证据说明（选填）', m.evidenceLabel ?? '', v => { m.evidenceLabel = v; }),
        makeField('证据链接（选填，如 /projects/personalweb/）', m.evidenceHref ?? '', v => { m.evidenceHref = v; }),
      );

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'studio-btn-danger';
      delBtn.textContent = '移除此里程碑';
      delBtn.addEventListener('click', () => {
        siteStatus.milestones.splice(idx, 1);
        renderMilestonesEditor();
      });

      card.append(row1, row2, row3, row4, delBtn);
      milestonesContainer.appendChild(card);
    });
  };

  qs<HTMLButtonElement>('#btn-add-milestone').addEventListener('click', () => {
    const item: MilestoneItem = {
      date: todayIsoDate().slice(0, 7).replace('-', '.'),
      status: '进行中',
      title: '',
      goal: '',
      evidenceLabel: '',
      evidenceHref: '',
    };
    siteStatus.milestones.unshift(item);
    renderMilestonesEditor();
  });

  const statusSaveBtn = qs<HTMLButtonElement>('#status-save-btn');
  statusSaveBtn.addEventListener('click', async () => {
    if (!client || busy) return;
    siteStatus.nowTask = {
      label: 'NOW',
      title: nowTitleInput.value.trim(),
      steps: nowStepsInput.value
        .split(/[,，→]/)
        .map(s => s.trim())
        .filter(Boolean),
    };
    busy = true;
    statusSaveBtn.disabled = true;
    try {
      showToast('正在发布 NOW 与成长里程碑 src/data/site-status.json ...');
      const res = await client.saveTextFile(
        'src/data/site-status.json',
        `${JSON.stringify(siteStatus, null, 2)}\n`,
        'docs(status): 更新 NOW 状态与成长里程碑',
        statusSha || undefined,
      );
      statusSha = res.sha;
      showToast('成长记录已发布，Vercel 正在自动构建更新。', false, res.commitUrl);
    } catch (err) {
      showToast(formatCommitError('保存成长记录', err), true);
    } finally {
      busy = false;
      statusSaveBtn.disabled = false;
    }
  });

  // ==================== 加载仓库全部数据与登录流程 ====================
  const loadWorkspaceData = async () => {
    if (!client) return;
    showToast('正在从 GitHub 同步文章、作品与成长记录...');
    const [loadedArticles, projFile, statusFile] = await Promise.all([
      client.listArticles(),
      client.readTextFile('src/data/projects.json'),
      client.readTextFile('src/data/site-status.json'),
    ]);

    articles = loadedArticles;
    if (articles.length > 0 && articles[0]) {
      isNewArticle = false;
      activeArticleIdx = 0;
      fillArticleForm(articles[0]);
    } else {
      isNewArticle = true;
      activeArticleIdx = -1;
      fillArticleForm(createKnowledgeTemplate());
    }
    renderArticleList();

    const parsedProj = JSON.parse(projFile.content) as RealProject[] | { items?: RealProject[] };
    projects = Array.isArray(parsedProj) ? parsedProj : (parsedProj.items ?? []);
    projectsSha = projFile.sha;
    activeProjectIdx = 0;
    if (projects[0]) fillProjectForm(projects[0]);
    renderProjectList();

    siteStatus = JSON.parse(statusFile.content) as SiteStatusData;
    statusSha = statusFile.sha;
    nowTitleInput.value = siteStatus.nowTask.title;
    nowStepsInput.value = siteStatus.nowTask.steps.join(' → ');
    renderMilestonesEditor();

    showToast(`已连接仓库，同步 ${articles.length} 篇文章与 ${projects.length} 个作品。`);
  };

  const connectWithSession = async (session: StoredSession) => {
    authError.textContent = '';
    const nextClient = new GitHubStudioClient(session);
    const info = await nextClient.verifyAccess();
    client = nextClient;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    repoBadge.textContent = `${info.fullName} · ${session.branch}`;
    authGate.hidden = true;
    workspace.hidden = false;
    await loadWorkspaceData();
  };

  authForm.addEventListener('submit', async event => {
    event.preventDefault();
    const token = tokenInput.value.trim();
    const branch = branchInput.value.trim() || DEFAULT_BRANCH;
    if (!token) {
      authError.textContent = '请输入你的 GitHub Fine-grained Token。';
      return;
    }
    const submitBtn = authForm.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    try {
      await connectWithSession({
        owner: GITHUB_USERNAME,
        repo: DEFAULT_REPO,
        branch,
        token,
      });
    } catch (err) {
      authError.textContent = err instanceof Error ? err.message : String(err);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  qs<HTMLButtonElement>('#btn-logout').addEventListener('click', () => {
    if (!confirmLeaveDirtyArticle()) return;
    localStorage.removeItem(STORAGE_KEY);
    client = null;
    articles = [];
    projects = [];
    siteStatus = {
      nowTask: { label: 'NOW', title: '', steps: [] },
      milestones: [],
    };
    projectsSha = '';
    statusSha = '';
    activeArticleIdx = -1;
    activeProjectIdx = 0;
    isNewArticle = false;
    articleDirty = false;
    tokenInput.value = '';
    artListEl.textContent = '';
    projListEl.textContent = '';
    milestonesContainer.textContent = '';
    artPreview.textContent = '';
    for (const el of workspace.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
      if (el instanceof HTMLInputElement && el.type === 'checkbox') {
        el.checked = false;
      } else {
        el.value = '';
      }
    }
    workspace.hidden = true;
    authGate.hidden = false;
    toastEl.hidden = true;
  });

  qs<HTMLButtonElement>('#btn-refresh-all').addEventListener('click', () => {
    void loadWorkspaceData().catch(err => {
      showToast(`刷新失败：${err instanceof Error ? err.message : String(err)}`, true);
    });
  });

  // 尝试自动恢复当前浏览器本地已验证的会话
  const existing = readStoredSession();
  if (existing) {
    tokenInput.value = existing.token;
    branchInput.value = existing.branch;
    void connectWithSession(existing).catch(err => {
      localStorage.removeItem(STORAGE_KEY);
      authError.textContent = `本地会话已失效，请重新验证：${err instanceof Error ? err.message : String(err)}`;
    });
  }
}
