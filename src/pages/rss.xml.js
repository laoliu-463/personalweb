import rss from '@astrojs/rss';
import { getSortedArticles } from '../lib/articles';
import { SITE_OWNER, SITE_TAGLINE } from '../lib/config.mjs';

export async function GET(context) {
  const articles = await getSortedArticles();
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const site = vercelHost ? `https://${vercelHost}` : context.site;
  return rss({
    title: `${SITE_OWNER}的知识讲解与文字`,
    description: `${SITE_OWNER} · ${SITE_TAGLINE}`,
    site,
    items: articles.map(article => ({
      title: article.data.title,
      pubDate: article.data.pubDate,
      description: article.data.description,
      link: `/articles/${article.id}/`,
      categories: article.data.tags,
    })),
  });
}
