// 真实作品与成长里程碑单一真源：严格基于当前 GitHub 真实仓库与用户确认的现状，
// 绝不编造项目贡献、数据或未发生的经历；尚未补录的个人复盘字段诚实标明待补充。

import { GITHUB_PROFILE_URL } from '../lib/config.mjs';

export interface MilestoneItem {
  date: string;
  status: string;
  title: string;
  goal: string;
  evidenceLabel?: string;
  evidenceHref?: string;
}

export interface RealProject {
  slug: string;
  index: string;
  name: string;
  year: string;
  status: string;
  type: string;
  isTutorial: boolean;
  summary: string;
  summaryTwo: string;
  background: string;
  features: string[];
  myRole: string;
  stuckAt: string;
  resolution: string;
  learned: string;
  customizedOrNext: string;
  github: string;
  demo?: string;
  language?: string;
}

export const NOW_TASK = {
  label: 'NOW',
  title: '独立写一个 Java 小程序',
  steps: ['查资料', '自己写', '调试', '复盘'] as const,
};

export const MILESTONES: RealProject extends never ? never : MilestoneItem[] = [
  {
    date: '2026.12',
    status: '进行中',
    title: '不看教程，独立写一个 Java 小程序',
    goal: '把每天 2 到 3 小时的学习落到真实编码上：先自己拆需求写代码，行至难处再查资料，完成后复盘改动。',
    evidenceLabel: '首个独立仓库完成后补充链接',
  },
  {
    date: '2026.12',
    status: '持续迭代',
    title: '整理个人求职与知识讲解网站',
    goal: '用公开记录替代空泛自我介绍，持续输出自己真正消化过的 Java 源码拆解与项目复盘。',
    evidenceLabel: '查看 personalweb 记录',
    evidenceHref: '/projects/personalweb/',
  },
  {
    date: '下一步',
    status: '计划中',
    title: '系统补齐前端基础与前后端联调',
    goal: '在完成 Java 基础独立练习后补齐前端页面与接口协作能力，为完整全栈小项目做准备。',
  },
  {
    date: '后续阶段',
    status: '规划中',
    title: '独立完成一个完整 Java 全栈小项目',
    goal: '不依赖现成教程模板，从表结构、接口设计到前端展示独立走通，并公开复盘踩坑过程。',
  },
];

export const REAL_PROJECTS: RealProject[] = [
  {
    slug: 'my-first-project',
    index: '01',
    name: 'my-first-project',
    year: '2025',
    status: '教程复现完成 · 计划二次改造',
    type: '黑马苍穹外卖 · Java 后端',
    isTutorial: true,
    summary: '跟着黑马苍穹外卖教程完成的第一个 Java 后端业务项目，用来建立对完整项目分层与业务流程的直观认知。',
    summaryTwo: '明确标注为教程学习项目，不包装成独立原创，当前重点是回看核心模块并规划自己的独立改动。',
    background: '刚开始接触 Java 后端工程时，缺少对真实业务项目目录结构、接口规范和数据库协作的整体概念，因此通过跟着黑马苍穹外卖教程完整走通一遍流程。',
    features: [
      '覆盖常见外卖业务的管理端与用户端基础模块（具体实现以仓库代码为准）。',
      '通过分层架构串联 Controller、Service 与数据访问层的请求链路。',
    ],
    myRole: '作为学习者完整跟随教程搭建并跑通仓库代码；属于教程跟随实现，非独立从零设计。',
    stuckAt: '待补充真实记录：后续复盘时补录具体踩过的环境配置、接口联调或 SQL 排查节点。',
    resolution: '待补充真实记录：按「先自己排查日志与断点，行至难处再查资料验证」的过程逐条补录。',
    learned: '建立了对 Java 后端分层结构、接口流转与常见业务模块组织的整体认识，也明确了自己离“不看教程独立写代码”的差距所在。',
    customizedOrNext: '下一步计划：挑选其中一个业务模块，脱离教程视频重新手写并加入自己的改动，完成后补充对比复盘。',
    github: `${GITHUB_PROFILE_URL}/my-first-project`,
    language: 'Java',
  },
  {
    slug: 'personalweb',
    index: '02',
    name: 'personalweb',
    year: '2026',
    status: '持续迭代中',
    type: '个人求职与知识讲解网站 · Astro',
    isTutorial: false,
    summary: '基于 Astro 搭建的公开个人成长网站，把求职信息、真实项目证据与 Java 知识讲解统一到同一处长期维护。',
    summaryTwo: '用于向招聘方清晰展示当前阶段与学习节奏，同时作为自己补齐前端基础与公开输出讲解的真实试验田。',
    background: '不希望只用一份静态简历介绍自己，而是做一个可以长期更新、公开可查的成长档案：学懂一个原理就写一篇别人也能看懂的讲解，改完一个项目就留一份真实记录。',
    features: [
      '首页单页滚动叙事：紫藤花棚首屏动态主视觉、当前学习状态（NOW）、成长里程碑、作品与知识讲解索引。',
      '独立作品详情页与支持主题筛选、代码复制、阅读进度条的知识讲解阅读系统。',
      '基于 Astro 静态输出部署到 Vercel，支持移动端响应式浏览与无脚本降级阅读。',
    ],
    myRole: '全站定位规划、内容整理、Java 技术文章撰写与持续重构维护。',
    stuckAt: '在视觉表达与信息克制之间反复取舍：既想保留个人记忆点，又必须确保招聘方 30 秒内看清核心求职信息，且不把网站做成堆满标签的知识仓库。',
    resolution: '将首屏高辨识度的紫藤花棚动效与清晰的结构化叙事分层融合，下线全部虚构占位项目，把每个模块收束到有真实证据的内容。',
    learned: '体会到工程设计与写作一样重在减法：先定义清晰的设计令牌与数据结构，再扩展页面，比堆砌装饰组件更耐看、更好维护。',
    customizedOrNext: '已重构首页求职叙事、独立作品详情页与知识讲解阅读体验；下一步持续补齐独立 Java 小项目记录与更多源码拆解文章。',
    github: `${GITHUB_PROFILE_URL}/personalweb`,
    language: 'Astro / TypeScript',
  },
  {
    slug: 'saas',
    index: '03',
    name: 'saas',
    year: '2026',
    status: '仓库整理中',
    type: 'Java 项目仓库',
    isTutorial: false,
    summary: 'GitHub 公开记录中的 Java 仓库（saas），目前仓库尚无详细文字说明，此处严格基于已有事实展示，不编造任何未确认的模块贡献。',
    summaryTwo: '后续完成代码整理与复盘后，将在本页逐项补充背景、个人负责部分、卡点与独立改动。',
    background: '当前仅确认该仓库存在于公开 GitHub 账号下、主语言为 Java；具体业务背景待作者本人复盘后补充。',
    features: [
      '以 GitHub 仓库当前提交记录为准，待梳理完成后补充核心功能清单。',
    ],
    myRole: '待补充真实记录：仅写明本人真实编写与调试过的部分，不夸大或代写贡献。',
    stuckAt: '待补充真实记录：梳理代码后补充开发与调试中真实遇到的停顿点。',
    resolution: '待补充真实记录：记录排查过程与最终验证方式。',
    learned: '待补充真实记录：整理从该 Java 仓库中沉淀出的可复用经验。',
    customizedOrNext: '下一步计划：补充仓库 README 说明，并在此详情页完善真实开发复盘。',
    github: `${GITHUB_PROFILE_URL}/saas`,
    language: 'Java',
  },
];

export function getRealProjectBySlug(slug: string): RealProject | undefined {
  return REAL_PROJECTS.find(project => project.slug === slug);
}

export function getAdjacentProjects(slug: string): {
  prev: RealProject | null;
  next: RealProject | null;
} {
  const idx = REAL_PROJECTS.findIndex(project => project.slug === slug);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? (REAL_PROJECTS[idx - 1] ?? null) : null,
    next: idx < REAL_PROJECTS.length - 1 ? (REAL_PROJECTS[idx + 1] ?? null) : null,
  };
}
