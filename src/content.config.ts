import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const articles = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/articles' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    category: z.string().default('Java 集合'),
    tags: z.array(z.string()).default([]),
    cover: z.string().optional(),
    mood: z.string().optional(),
    draft: z.boolean().default(false),
    references: z.array(z.string()).default([]),
  }),
});

export const collections = { articles };
