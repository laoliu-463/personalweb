// 真实作品与成长里程碑读取入口：底层真源为 src/data/projects.json 与 src/data/site-status.json，
// 既供 Astro 静态页面渲染，也供 /studio/ 与 .pages.yml 可视化编辑后直接提交更新。

import projectsRaw from './projects.json';
import siteStatusRaw from './site-status.json';

export interface MilestoneItem {
  date: string;
  status: string;
  title: string;
  goal: string;
  evidenceLabel?: string | undefined;
  evidenceHref?: string | undefined;
}

export interface NowTask {
  label: string;
  title: string;
  steps: string[];
}

export interface SiteStatusData {
  nowTask: NowTask;
  milestones: MilestoneItem[];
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
  demo?: string | undefined;
  language?: string | undefined;
}

const siteStatus = siteStatusRaw as SiteStatusData;

export const NOW_TASK: NowTask = siteStatus.nowTask;

export const MILESTONES: MilestoneItem[] = siteStatus.milestones.map(item => ({
  ...item,
  evidenceLabel: item.evidenceLabel?.trim() || undefined,
  evidenceHref: item.evidenceHref?.trim() || undefined,
}));

const rawProjectList: RealProject[] = Array.isArray(projectsRaw)
  ? (projectsRaw as RealProject[])
  : ((projectsRaw as { items?: RealProject[] }).items ?? []);

export const REAL_PROJECTS: RealProject[] = rawProjectList.map(project => ({
  ...project,
  demo: project.demo?.trim() || undefined,
  language: project.language?.trim() || undefined,
}));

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
