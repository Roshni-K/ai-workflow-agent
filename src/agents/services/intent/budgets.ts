/**
 * Budget calculation utilities for intent analysis
 */

import type { BreadthType, IntentType } from './types';
import { BASE_BUDGETS, BUDGET_THRESHOLDS } from './constants';

export const calculateBudgets = (
  intentType: IntentType,
  breadth: BreadthType,
  scopeAreas: readonly string[],
  confidence: number
) => {
  const baseBudget = BASE_BUDGETS[intentType];
  const scopeMultiplier = (breadth === 'broad' || scopeAreas.length >= BUDGET_THRESHOLDS.BROAD_SCOPE_AREAS) 
    ? BUDGET_THRESHOLDS.BROAD_MULTIPLIER 
    : BUDGET_THRESHOLDS.NARROW_MULTIPLIER;
  
  const confidenceMultiplier = confidence < BUDGET_THRESHOLDS.LOW_CONFIDENCE_THRESHOLD 
    ? BUDGET_THRESHOLDS.LOW_CONFIDENCE_MULTIPLIER 
    : (confidence > BUDGET_THRESHOLDS.HIGH_CONFIDENCE_THRESHOLD 
        ? BUDGET_THRESHOLDS.HIGH_CONFIDENCE_MULTIPLIER 
        : BUDGET_THRESHOLDS.NORMAL_CONFIDENCE_MULTIPLIER);
  const finalMultiplier = scopeMultiplier * confidenceMultiplier;
  
  return {
    tokens: Math.round(baseBudget.tokens * finalMultiplier),
    latency_ms: Math.round(baseBudget.latency_ms * finalMultiplier)
  };
};