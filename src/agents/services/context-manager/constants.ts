/**
 * Constants for Context Manager Service
 *
 * This file contains configuration values and thresholds used throughout
 * the context management system.
 */

/**
 * Confidence Thresholds
 *
 * These values determine how confident the system is about the quality
 * and completeness of the context provided to the LLM.
 */

/** Minimum confidence threshold for context quality */
export const LOW_CONFIDENCE_THRESHOLD = 0.6;

/** Base confidence level for planning context */
export const PLANNING_BASE_CONFIDENCE = 0.8;

/** High confidence level when incorporating human feedback */
export const HUMAN_FEEDBACK_CONFIDENCE = 0.9;

/** Default confidence for error context updates */
export const ERROR_CONTEXT_CONFIDENCE = 0.85;

/** Default confidence for implementation context */
export const IMPLEMENTATION_BASE_CONFIDENCE = 0.9;

/**
 * Ranking and Scoring Constants
 *
 * These values affect how code snippets are scored and ranked
 * during the retrieval process.
 */

/** Boost factor applied to symbol-based matches (30% increase) */
export const SYMBOL_MATCH_BOOST = 1.3;

/** Divisor used to calculate coverage score from snippet count */
export const COVERAGE_CALCULATION_DIVISOR = 10;

/**
 * Semantic Search Scoring Constants
 *
 * Base relevance scores applied when converting semantic search results
 * to ranked snippets. Higher values indicate stronger initial relevance.
 */

/** Base score for Q&A semantic search results in full mode (expanded search) */
export const QA_FULL_MODE_BASE_SCORE = 0.75;

/** Base score for Q&A semantic search results in normal mode */
export const QA_NORMAL_MODE_BASE_SCORE = 0.7;

/** Base score for research semantic search results */
export const RESEARCH_BASE_SCORE = 0.7;

/**
 * Search Result Limits
 *
 * Maximum number of results to retrieve from semantic search operations.
 * Different limits apply based on the search mode and context type.
 */

/** Maximum results for Q&A searches in full mode (expanded search) */
export const QA_SEARCH_LIMIT_FULL = 30;

/** Maximum results for Q&A searches in normal mode */
export const QA_SEARCH_LIMIT_NORMAL = 15;

/** Maximum results for research phase semantic searches */
export const RESEARCH_SEARCH_LIMIT = 20;
