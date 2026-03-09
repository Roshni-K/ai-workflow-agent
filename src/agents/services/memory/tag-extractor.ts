/**
 * Auto-extract tags from content using keyword matching.
 */

const KEYWORD_TAGS: Record<string, string[]> = {
  api: ['api', 'endpoint', 'rest', 'graphql'],
  database: ['database', 'db', 'sql', 'postgres', 'sqlite', 'mongo'],
  auth: ['auth', 'authentication', 'token', 'oauth', 'jwt', 'session'],
  deploy: ['deploy', 'deployment', 'ci', 'cd', 'pipeline'],
  test: ['test', 'testing', 'jest', 'vitest', 'spec'],
  docker: ['docker', 'container', 'dockerfile'],
  aws: ['aws', 'amazon', 's3', 'lambda', 'ec2'],
  react: ['react', 'jsx', 'tsx', 'component', 'hook'],
  typescript: ['typescript', 'ts', 'type', 'interface'],
  tailwind: ['tailwind', 'tw'],
  config: ['config', 'configuration', 'settings', 'env'],
  build: ['build', 'webpack', 'vite', 'bundler', 'compile'],
  git: ['git', 'branch', 'merge', 'commit', 'pr'],
  error: ['error', 'bug', 'fix', 'crash', 'exception'],
  performance: ['performance', 'optimize', 'cache', 'latency'],
  security: ['security', 'vulnerability', 'xss', 'injection', 'csrf'],
};

export function extractTags(
  content: string,
  additionalTags?: string[],
): string[] {
  const lower = content.toLowerCase();
  const tags = new Set<string>(additionalTags?.map((t) => t.toLowerCase()) ?? []);

  for (const [tag, keywords] of Object.entries(KEYWORD_TAGS)) {
    if (keywords.some((kw) => lower.includes(kw))) {
      tags.add(tag);
    }
  }

  return [...tags];
}
