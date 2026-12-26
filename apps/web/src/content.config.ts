// Lessons are Markdown files in /content/lessons/<id>/index.md (ADR-0004).
// Front matter is validated here; a bad lesson fails the build with a clear message.
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { lessonSchema, translationSchema } from './lessons/schema';
import { cyberSchema, cyberTranslationSchema } from './cyber/schema';
import { aiTopicSchema, aiTopicTranslationSchema } from './aitopics/schema';
import { electronicsSchema, electronicsTranslationSchema } from './electronics/schema';
import { machineSchema, machineTranslationSchema } from './machines/schema';
import { moduleSchema } from './courses/schema';
import { openDesignSchema } from './opendesigns/schema';

const lessons = defineCollection({
  loader: glob({
    base: '../../content/lessons',
    // English source; translations (index.<lang>.md) are their own collection below.
    pattern: '*/index.md',
    generateId: ({ entry }) => entry.split('/')[0] ?? entry
  }),
  schema: lessonSchema
});

// Open designs (open designs OD-1 to OD-3): outside designs adapted as lessons in their own
// folder, each with a source block; a missing source or a licence we can't use fails the build.
const openDesigns = defineCollection({
  loader: glob({
    base: '../../content/open-designs',
    pattern: '*/index.md',
    generateId: ({ entry }) => entry.split('/')[0] ?? entry
  }),
  schema: openDesignSchema
});

// Teacher course modules (teacher PD spec §6): content/courses/modules/<id>/index.md, each written
// once and used by every course that lists it.
const courseModules = defineCollection({
  loader: glob({
    base: '../../content/courses/modules',
    pattern: '*/index.md',
    generateId: ({ entry }) => entry.split('/')[0] ?? entry
  }),
  schema: moduleSchema
});

// Lesson translations, e.g. content/lessons/p1-crank-01/index.zu.md (more content spec §2.7).
// Id "<lesson>.<lang>", e.g. "p1-crank-01.zu".
const translations = defineCollection({
  loader: glob({
    base: '../../content/lessons',
    pattern: '*/index.*.md',
    generateId: ({ entry }) => {
      const [lesson = entry, file = ''] = entry.split('/');
      return `${lesson}.${file.replace(/^index\./, '').replace(/\.md$/, '')}`;
    }
  }),
  schema: translationSchema
});

// Machines topics (machines spec §6): content/machines/<id>/index.md, English source.
const machines = defineCollection({
  loader: glob({
    base: '../../content/machines',
    pattern: '*/index.md',
    generateId: ({ entry }) => entry.split('/')[0] ?? entry
  }),
  schema: machineSchema
});

// Topic translations, e.g. content/machines/bushing/index.zu.md (machines spec FR-10).
// Id "<topic>.<lang>", e.g. "bushing.zu".
const machineTranslations = defineCollection({
  loader: glob({
    base: '../../content/machines',
    pattern: '*/index.*.md',
    generateId: ({ entry }) => {
      const [topic = entry, file = ''] = entry.split('/');
      return `${topic}.${file.replace(/^index\./, '').replace(/\.md$/, '')}`;
    }
  }),
  schema: machineTranslationSchema
});

// Electronics topics (electronics spec §6): content/electronics/<id>/index.md, on the same engine.
// The maps live in content/electronics/maps/ and are not topics.
const electronics = defineCollection({
  loader: glob({
    base: '../../content/electronics',
    pattern: ['*/index.md', '!maps/**'],
    generateId: ({ entry }) => entry.split('/')[0] ?? entry
  }),
  schema: electronicsSchema
});

// Electronics topic translations, e.g. content/electronics/led/index.zu.md (EL-13).
const electronicsTranslations = defineCollection({
  loader: glob({
    base: '../../content/electronics',
    pattern: ['*/index.*.md', '!maps/**'],
    generateId: ({ entry }) => {
      const [topic = entry, file = ''] = entry.split('/');
      return `${topic}.${file.replace(/^index\./, '').replace(/\.md$/, '')}`;
    }
  }),
  schema: electronicsTranslationSchema
});

// Cyber topics (cyber spec CY-1): content/cyber/<id>/index.md, on the same engine.
const cyber = defineCollection({
  loader: glob({
    base: '../../content/cyber',
    pattern: '*/index.md',
    generateId: ({ entry }) => entry.split('/')[0] ?? entry
  }),
  schema: cyberSchema
});

// Cyber topic translations, e.g. content/cyber/one-time-codes/index.zu.md.
const cyberTranslations = defineCollection({
  loader: glob({
    base: '../../content/cyber',
    pattern: '*/index.*.md',
    generateId: ({ entry }) => {
      const [topic = entry, file = ''] = entry.split('/');
      return `${topic}.${file.replace(/^index\./, '').replace(/\.md$/, '')}`;
    }
  }),
  schema: cyberTranslationSchema
});

// Understand AI topics (AI Lab spec AI-19): content/ai/<id>/index.md, on the same engine.
const ai = defineCollection({
  loader: glob({
    base: '../../content/ai',
    pattern: '*/index.md',
    generateId: ({ entry }) => entry.split('/')[0] ?? entry
  }),
  schema: aiTopicSchema
});

// Understand AI topic translations, e.g. content/ai/what-ai-is/index.zu.md.
const aiTranslations = defineCollection({
  loader: glob({
    base: '../../content/ai',
    pattern: '*/index.*.md',
    generateId: ({ entry }) => {
      const [topic = entry, file = ''] = entry.split('/');
      return `${topic}.${file.replace(/^index\./, '').replace(/\.md$/, '')}`;
    }
  }),
  schema: aiTopicTranslationSchema
});

export const collections = {
  lessons,
  openDesigns,
  translations,
  machines,
  machineTranslations,
  electronics,
  electronicsTranslations,
  cyber,
  cyberTranslations,
  ai,
  aiTranslations,
  courseModules
};
