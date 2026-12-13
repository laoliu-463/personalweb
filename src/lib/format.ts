export function formatDate(input: Date | string): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return `${year}年${month}月${day}日`;
}

export function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10).replaceAll('-', '.');
}

export function estimateReadingMinutes(body: string | undefined): number {
  if (!body) return 1;
  const stripped = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/[#>*_\-[\]()]/g, ' ')
    .trim();
  const cjkCount = (stripped.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const latinWords = stripped
    .replace(/[\u4e00-\u9fff]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  const minutes = Math.ceil((cjkCount + latinWords) / 320);
  return Math.max(1, minutes);
}
