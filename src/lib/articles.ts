import { getCollection, type CollectionEntry } from 'astro:content';
import { filterPublishedArticles } from './studio-client';

export type ArticleEntry = CollectionEntry<'articles'>;
export { filterPublishedArticles };

export async function getSortedArticles(): Promise<ArticleEntry[]> {
  const articles = filterPublishedArticles(await getCollection('articles'));
  return articles.sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf() || a.id.localeCompare(b.id),
  );
}

export async function getKnowledgeArticles(): Promise<ArticleEntry[]> {
  const all = await getSortedArticles();
  return all.filter(article => article.data.category !== '随笔');
}

export async function getArticleNeighbors(id: string): Promise<{
  prev: ArticleEntry | null;
  next: ArticleEntry | null;
}> {
  const all = await getSortedArticles();
  const idx = all.findIndex(article => article.id === id);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? (all[idx - 1] ?? null) : null,
    next: idx < all.length - 1 ? (all[idx + 1] ?? null) : null,
  };
}
