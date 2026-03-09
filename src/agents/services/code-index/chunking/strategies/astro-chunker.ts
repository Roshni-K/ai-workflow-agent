/**
 * Astro AST Chunker
 *
 * Parses Astro components into semantic chunks using @astrojs/compiler:
 * - Frontmatter (TypeScript/JavaScript at top)
 * - Template (HTML/JSX content)
 * - Styles (optional CSS)
 *
 * Maintains parent-child relationships between sections
 */

import { parse } from '@astrojs/compiler';
import type { CodeChunk } from '../types';
import { generateChunkId } from '@/agents/utils/chunk-id';

/**
 * Types for Astro AST nodes
 */
interface AstroPosition {
  start?: {
    offset?: number;
  };
  end?: {
    offset?: number;
  };
}

interface AstroNode {
  type?: string;
  name?: string;
  value?: string;
  position?: AstroPosition;
}

export async function chunkAstroWithAST(
  content: string,
  filePath: string,
): Promise<CodeChunk[]> {
  const chunks: CodeChunk[] = [];
  const componentName = extractComponentName(filePath);

  try {
    // Parse Astro component using @astrojs/compiler
    const sections = await parseAstroSections(content);

    // Create chunk for frontmatter
    if (sections.frontmatter) {
      const frontmatterChunk = createFrontmatterChunk(
        sections.frontmatter,
        filePath,
        componentName
      );
      chunks.push(frontmatterChunk);
    }

    // Create chunk for template
    if (sections.template) {
      const templateChunk = createTemplateChunk(
        sections.template,
        filePath,
        componentName,
        sections.frontmatter?.exports || []
      );
      chunks.push(templateChunk);
    }

    // Create chunk for styles
    if (sections.styles) {
      const styleChunk = createStyleChunk(
        sections.styles,
        filePath,
        componentName
      );
      chunks.push(styleChunk);
    }

    // Fallback if no chunks created
    if (chunks.length === 0) {
      chunks.push(createFallbackChunk(content, filePath));
    }
  } catch (error) {
    console.warn(`Astro parsing failed for ${filePath}, creating fallback chunk:`, error);
    chunks.push(createFallbackChunk(content, filePath));
  }

  return chunks;
}

interface AstroSections {
  frontmatter?: {
    content: string;
    start: number;
    end: number;
    exports: string[];
  };
  template?: {
    content: string;
    start: number;
    end: number;
  };
  styles?: {
    content: string;
    start: number;
    end: number;
  };
}

/**
 * Parse Astro component into sections using @astrojs/compiler
 */
async function parseAstroSections(content: string): Promise<AstroSections> {
  const sections: AstroSections = {};

  // Parse with @astrojs/compiler
  const result = await parse(content, { position: true });

  // Extract frontmatter from AST
  if (result.ast.children && result.ast.children.length > 0) {
    const frontmatterNode = result.ast.children.find(
      (node: AstroNode) => node.type === 'frontmatter'
    ) as AstroNode | undefined;

    if (frontmatterNode && frontmatterNode.value) {
      const frontmatterContent = frontmatterNode.value;
      const start = frontmatterNode.position?.start?.offset || 0;
      const end = frontmatterNode.position?.end?.offset || 0;

      // Extract exports from frontmatter
      const exports = extractExports(frontmatterContent);

      sections.frontmatter = {
        content: frontmatterContent,
        start,
        end,
        exports,
      };
    }

    // Extract template (everything that's not frontmatter or style)
    const templateNodes = result.ast.children.filter(
      (node: AstroNode) => node.type !== 'frontmatter' && node.name !== 'style'
    );

    if (templateNodes.length > 0) {
      const firstNode = templateNodes[0] as AstroNode;
      const lastNode = templateNodes[templateNodes.length - 1] as AstroNode;
      const start = firstNode.position?.start?.offset || 0;
      const end = lastNode.position?.end?.offset || content.length;

      sections.template = {
        content: content.substring(start, end).trim(),
        start,
        end,
      };
    }

    // Extract styles
    const styleNode = result.ast.children.find(
      (node: AstroNode) => node.name === 'style'
    ) as AstroNode | undefined;

    if (styleNode) {
      const start = styleNode.position?.start?.offset || 0;
      const end = styleNode.position?.end?.offset || 0;
      const styleContent = content.substring(start, end);

      // Extract content between <style> tags
      const innerContent = styleContent.replace(/<\/?style[^>]*>/g, '').trim();

      sections.styles = {
        content: innerContent,
        start,
        end,
      };
    }
  }

  return sections;
}

/**
 * Extract export names from frontmatter
 */
function extractExports(frontmatterContent: string): string[] {
  const exports: string[] = [];
  const exportRegex = /export\s+(?:const|let|var|function|class)\s+(\w+)/g;
  let match: RegExpExecArray | null;

  while ((match = exportRegex.exec(frontmatterContent)) !== null) {
    exports.push(match[1]);
  }

  return exports;
}

/**
 * Create frontmatter chunk
 */
function createFrontmatterChunk(
  frontmatter: NonNullable<AstroSections['frontmatter']>,
  filePath: string,
  componentName: string
): CodeChunk {
  const lines = frontmatter.content.split('\n');

  return {
    id: generateChunkId(filePath, frontmatter.start, frontmatter.end),
    content: frontmatter.content,
    file_path: filePath,
    start_line: 1,
    end_line: lines.length,
    type: 'constant',
    chunkingMethod: 'AST',
    semantic_info: {
      component_name: componentName,
      tags: ['astro', 'frontmatter', 'parent'],
      exports: frontmatter.exports,
    },
  };
}

/**
 * Create template chunk
 */
function createTemplateChunk(
  template: NonNullable<AstroSections['template']>,
  filePath: string,
  componentName: string,
  frontmatterExports: string[]
): CodeChunk {
  const lines = template.content.split('\n');

  // Extract references to frontmatter exports
  const references = frontmatterExports.filter((exp) =>
    template.content.includes(exp)
  );

  return {
    id: generateChunkId(filePath, template.start, template.end),
    content: template.content,
    file_path: filePath,
    start_line: lines.length > 0 ? 1 : 0,
    end_line: lines.length,
    type: 'constant',
    chunkingMethod: 'AST',
    semantic_info: {
      component_name: componentName,
      tags: ['astro', 'template', 'child'],
      references,
    },
  };
}

/**
 * Create style chunk
 */
function createStyleChunk(
  styles: NonNullable<AstroSections['styles']>,
  filePath: string,
  componentName: string
): CodeChunk {
  const lines = styles.content.split('\n');

  return {
    id: generateChunkId(filePath, styles.start, styles.end),
    content: styles.content,
    file_path: filePath,
    start_line: 1,
    end_line: lines.length,
    type: 'constant',
    chunkingMethod: 'AST',
    semantic_info: {
      component_name: componentName,
      tags: ['astro', 'css', 'styles'],
    },
  };
}

/**
 * Extract component name from file path
 */
function extractComponentName(filePath: string): string {
  const match = filePath.match(/([^/]+)\.astro$/);
  return match ? match[1] : 'Unknown';
}

/**
 * Create fallback chunk
 */
function createFallbackChunk(content: string, filePath: string): CodeChunk {
  return {
    id: generateChunkId(filePath, 0, content.length),
    content,
    file_path: filePath,
    start_line: 1,
    end_line: content.split('\n').length,
    type: 'constant',
    chunkingMethod: 'line-based',
    semantic_info: {
      tags: ['astro', 'fallback'],
    },
  };
}

