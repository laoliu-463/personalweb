import fallbackRaw from '../data/repos-fallback.json';
import { fetchRepos, transformRepos, type RepoApiItem, type RepoInfo } from './github';
import { GITHUB_USERNAME } from './config.mjs';

export { GITHUB_USERNAME };

const fallbackItems = fallbackRaw as RepoApiItem[];

/** 从 GitHub 或本地回退数据读取公开仓库信息（仅供脚本与测试兼容） */
export async function getProjects(): Promise<RepoInfo[]> {
  const live = await fetchRepos(GITHUB_USERNAME);
  return live ?? transformRepos(fallbackItems);
}
