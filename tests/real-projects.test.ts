import { describe, expect, it } from 'vitest';
import {
  getAdjacentProjects,
  getRealProjectBySlug,
  MILESTONES,
  NOW_TASK,
  REAL_PROJECTS,
} from '../src/data/real-projects';
import { estimateReadingMinutes, formatIsoDate } from '../src/lib/format';
import { SITE_IDENTITY, SITE_OWNER } from '../src/lib/config.mjs';

describe('真实项目与成长记录数据契约', () => {
  it('统一署名为落寞的温柔且包含 2028 届 Java 全栈定位', () => {
    expect(SITE_OWNER).toBe('落寞的温柔');
    expect(SITE_IDENTITY).toContain('2028 届');
    expect(SITE_IDENTITY).toContain('Java 全栈');
  });

  it('仅包含 3 个真实项目且教程项目诚实标注', () => {
    expect(REAL_PROJECTS.map(p => p.slug)).toEqual([
      'my-first-project',
      'personalweb',
      'saas',
    ]);
    const first = getRealProjectBySlug('my-first-project');
    expect(first?.isTutorial).toBe(true);
    expect(first?.type).toContain('黑马苍穹外卖');
  });

  it('相邻作品导航首尾边界正确', () => {
    const firstNav = getAdjacentProjects('my-first-project');
    expect(firstNav.prev).toBeNull();
    expect(firstNav.next?.slug).toBe('personalweb');

    const lastNav = getAdjacentProjects('saas');
    expect(lastNav.prev?.slug).toBe('personalweb');
    expect(lastNav.next).toBeNull();
  });

  it('NOW 任务与成长里程碑不包含百分比进度', () => {
    expect(NOW_TASK.steps).toEqual(['查资料', '自己写', '调试', '复盘']);
    for (const m of MILESTONES) {
      expect(m.title + m.goal + m.status).not.toMatch(/\d+%/);
    }
  });

  it('阅读时长估算与日期格式化输出稳定', () => {
    expect(formatIsoDate(new Date('2026-09-08T00:00:00Z'))).toBe('2026.09.08');
    expect(estimateReadingMinutes('')).toBe(1);
    expect(estimateReadingMinutes('这是一段用于测试中文阅读时长估算的文本。'.repeat(30))).toBeGreaterThanOrEqual(2);
  });
});
