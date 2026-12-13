// 全站统一身份与公开配置真源（严禁写入真名或未经确认的联系方式）。
// 若后续在 GitHub 更换用户名，只需修改下方 GITHUB_USERNAME 一处即可全站同步。

export const SITE_OWNER = '落寞的温柔';
export const SITE_OWNER_EN = 'LONELY TENDERNESS';
export const SITE_IDENTITY = '2028 届 · Java 全栈开发方向 · 寻找实习机会';
export const SITE_TAGLINE = '在代码与文字之间，慢慢长大。';

export const GITHUB_USERNAME = 'lonely-tenderness';
export const GITHUB_PROFILE_URL = `https://github.com/${GITHUB_USERNAME}`;

// 尚未确认的公开联系方式保持为 null，页面渲染诚实的待确认占位，绝不编造。
export const CONTACT_EMAIL = null;
export const RESUME_URL = null;

export function buildReposUrl(username = GITHUB_USERNAME) {
  return `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated`;
}
