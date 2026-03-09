'use client';

import { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle2, FileCode, ChevronDown, ChevronUp, Brain } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { PRCard } from '@/components/pr-card';
import * as texts from '@/lib/constants/texts';

// Import types from centralized location
import type {
  InterruptData,
  ExecutionPlan,
  PlanStep,
} from '@/lib/types/messages';

// Re-export types for backward compatibility
export type { InterruptData, ExecutionPlan, PlanStep } from '@/lib/types/messages';

interface InterruptPromptProps {
  interrupt: InterruptData;
  onRespond: (response: string) => void;
  onCancel: () => void;
}

export function InterruptPrompt({ interrupt, onRespond, onCancel }: InterruptPromptProps) {
  const [input, setInput] = useState('');
  const [expandedSteps, setExpandedSteps] = useState<Set<number>>(new Set());
  const [showFeedbackInput, setShowFeedbackInput] = useState(false);

  // Reset state when a new interrupt arrives (different ID)
  useEffect(() => {
    setInput('');
    setShowFeedbackInput(false);
    setExpandedSteps(new Set());
  }, [interrupt.id]);

  const toggleStep = (index: number) => {
    setExpandedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const handleSubmit = () => {
    if (input.trim()) {
      onRespond(input.trim());
      setInput('');
      setShowFeedbackInput(false);
    }
  };

  const handleOptionClick = (option: string) => {
    const isFeedback = option.toLowerCase() === 'feedback';
    if (isFeedback) {
      setShowFeedbackInput(true);
    } else {
      onRespond(option);
    }
  };

  return (
    <Card className="border-yellow-500/50 bg-yellow-50 dark:bg-yellow-950/20">
      <div className="p-4">
        <div className="flex items-start gap-3">
          <div className="mt-1">
            <AlertCircle className="h-5 w-5 text-yellow-600 dark:text-yellow-500" />
          </div>
          <div className="flex-1 space-y-4">
            <div>
              <h3 className="font-semibold text-yellow-900 dark:text-yellow-100">
                {texts.INTERRUPT_HEADING}
              </h3>
              {(interrupt.data.query || interrupt.data.originalQuery) && (
                <p className="mt-1 text-sm font-medium text-yellow-900 dark:text-yellow-100">
                  {texts.INTERRUPT_REQUEST_LABEL}{interrupt.data.originalQuery || interrupt.data.query}
                </p>
              )}
              {interrupt.data.originalQuery && (
                <p className="mt-1 text-sm font-medium text-yellow-900 dark:text-yellow-100">
                  Original query: {interrupt.data.originalQuery}
                </p>
              )}
              <p className="mt-1 text-sm text-yellow-800 dark:text-yellow-200">
                {interrupt.instruction}
              </p>
              {/* Display clarification questions if present */}
              {interrupt.data.questions && Array.isArray(interrupt.data.questions) && interrupt.data.questions.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm text-yellow-800 dark:text-yellow-200">
                  {interrupt.data.questions.map((question: string, index: number) => (
                    <li key={index} className="flex items-start gap-2">
                      <span className="font-semibold">{index + 1}.</span>
                      <span>{question}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Plan Display */}
            {interrupt.data.plan && (
              <PlanDisplay
                plan={interrupt.data.plan}
                expandedSteps={expandedSteps}
                onToggleStep={toggleStep}
              />
            )}

            {/* Memory Storage Display */}
            {interrupt.data.memoryType && (
              <MemoryDisplay data={interrupt.data} />
            )}

            {/* PR Display - Show PRCard if we have PR data */}
            {interrupt.data.prTitle && interrupt.data.prUrl && (
              <PRCard
                title={interrupt.data.prTitle}
                url={interrupt.data.prUrl}
                description={undefined}
                status="success"
                message={undefined}
              />
            )}

            {/* Response Options */}
            {interrupt.options && interrupt.options.length > 0 && !showFeedbackInput ? (
              <div className="flex gap-2">
                {interrupt.options.map((option) => {
                  const isApprove = option.toLowerCase() === 'approve';
                  return (
                    <Button
                      key={option}
                      onClick={() => handleOptionClick(option)}
                      size="sm"
                      className={cn(
                        'font-medium text-white',
                        isApprove
                          ? 'bg-green-600 hover:bg-green-700 dark:bg-green-600 dark:hover:bg-green-700'
                          : 'bg-gray-700 hover:bg-gray-800 dark:bg-gray-600 dark:hover:bg-gray-700'
                      )}
                    >
                      {option}
                    </Button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                {showFeedbackInput && (
                  <p className="text-sm text-muted-foreground">
                    {texts.INTERRUPT_FEEDBACK_INSTRUCTION}
                  </p>
                )}
                <Input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={showFeedbackInput ? texts.INTERRUPT_FEEDBACK_PLACEHOLDER : texts.INTERRUPT_RESPONSE_PLACEHOLDER}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && input.trim()) {
                      handleSubmit();
                    }
                  }}
                  className="bg-white dark:bg-gray-900"
                  autoFocus
                />
                <div className="flex gap-2">
                  <Button onClick={handleSubmit} disabled={!input.trim()} size="sm">
                    {texts.INTERRUPT_SUBMIT_BUTTON}
                  </Button>
                  {showFeedbackInput && (
                    <Button
                      onClick={() => {
                        setShowFeedbackInput(false);
                        setInput('');
                      }}
                      variant="outline"
                      size="sm"
                    >
                      {texts.INTERRUPT_BACK_BUTTON}
                    </Button>
                  )}
                  <Button onClick={onCancel} variant="outline" size="sm">
                    {texts.INTERRUPT_CANCEL_BUTTON}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

interface PlanDisplayProps {
  plan: ExecutionPlan;
  expandedSteps: Set<number>;
  onToggleStep: (index: number) => void;
}

function PlanDisplay({ plan, expandedSteps, onToggleStep }: PlanDisplayProps) {
  return (
    <div className="space-y-3 rounded-lg bg-white p-3 dark:bg-gray-900">
      <div className="flex items-center gap-2 border-b pb-2">
        <FileCode className="h-4 w-4 text-blue-600" />
        <h4 className="text-sm font-semibold">{texts.INTERRUPT_PLAN_HEADING}</h4>
        <span className="ml-auto text-xs text-muted-foreground">
          {plan.steps.length} {plan.steps.length === 1 ? texts.INTERRUPT_PLAN_STEP_SINGULAR : texts.INTERRUPT_PLAN_STEP_PLURAL}
        </span>
      </div>

      <div className="space-y-2">
        {plan.steps.map((step, index) => (
          <StepCard
            key={index}
            step={step}
            index={index}
            isExpanded={expandedSteps.has(index)}
            isCurrent={plan.currentStepIndex === index}
            onToggle={() => onToggleStep(index)}
          />
        ))}
      </div>
    </div>
  );
}

interface StepCardProps {
  step: PlanStep;
  index: number;
  isExpanded: boolean;
  isCurrent: boolean;
  onToggle: () => void;
}

function StepCard({ step, index, isExpanded, isCurrent, onToggle }: StepCardProps) {
  return (
    <div
      className={cn(
        'rounded-md border p-3 transition-colors',
        isCurrent && 'border-blue-500 bg-blue-50 dark:bg-blue-950/20'
      )}
    >
      <button
        onClick={onToggle}
        className="flex w-full items-start gap-2 text-left"
      >
        <div className="mt-0.5">
          {isExpanded ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {texts.INTERRUPT_PLAN_STEP_PREFIX}{index + 1}
            </span>
            {isCurrent && (
              <span className="rounded-full bg-blue-500 px-2 py-0.5 text-xs text-white">
                {texts.INTERRUPT_PLAN_CURRENT_BADGE}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm font-medium">{step.objective}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {step.description}
          </p>
        </div>
      </button>

      {isExpanded && (
        <div className="mt-3 space-y-3 border-t pt-3">
          {/* Files to Modify */}
          {step.filesToModify && step.filesToModify.length > 0 && (
            <div>
              <h5 className="mb-1 text-xs font-semibold text-muted-foreground">
                {texts.INTERRUPT_FILES_HEADING}
              </h5>
              <ul className="space-y-1">
                {step.filesToModify.map((file, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2 text-xs text-muted-foreground"
                  >
                    <FileCode className="h-3 w-3 text-yellow-600" />
                    <code className="rounded bg-gray-100 px-1 dark:bg-gray-800">
                      {file}
                    </code>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Files to Add */}
          {step.filesToAdd && step.filesToAdd.length > 0 && (
            <div>
              <h5 className="mb-1 text-xs font-semibold text-muted-foreground">
                {texts.INTERRUPT_FILES_CREATE_HEADING}
              </h5>
              <ul className="space-y-1">
                {step.filesToAdd.map((file, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2 text-xs text-muted-foreground"
                  >
                    <FileCode className="h-3 w-3 text-green-600" />
                    <code className="rounded bg-gray-100 px-1 dark:bg-gray-800">
                      {file}
                    </code>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Files to Delete */}
          {step.filesToDelete && step.filesToDelete.length > 0 && (
            <div>
              <h5 className="mb-1 text-xs font-semibold text-muted-foreground">
                {texts.INTERRUPT_FILES_DELETE_HEADING}
              </h5>
              <ul className="space-y-1">
                {step.filesToDelete.map((file, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2 text-xs text-muted-foreground"
                  >
                    <FileCode className="h-3 w-3 text-red-600" />
                    <code className="rounded bg-gray-100 px-1 dark:bg-gray-800">
                      {file}
                    </code>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Success Criteria */}
          {step.successCriteria && step.successCriteria.length > 0 && (
            <div>
              <h5 className="mb-1 text-xs font-semibold text-muted-foreground">
                {texts.INTERRUPT_SUCCESS_HEADING}
              </h5>
              <ul className="space-y-1">
                {step.successCriteria.map((criteria, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2 text-xs text-muted-foreground"
                  >
                    <CheckCircle2 className="h-3 w-3 text-green-600" />
                    {criteria}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Implementation Details */}
          {step.constraints?.implementationDetails && (
            <div>
              <h5 className="mb-1 text-xs font-semibold text-muted-foreground">
                {texts.INTERRUPT_DETAILS_HEADING}
              </h5>
              <pre className="whitespace-pre-wrap rounded bg-gray-100 p-2 text-xs dark:bg-gray-800">
                {step.constraints.implementationDetails}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface MemoryDisplayProps {
  data: InterruptData['data'];
}

function MemoryDisplay({ data }: MemoryDisplayProps) {
  const isQA = data.memoryType === 'qa';

  return (
    <div className="space-y-3 rounded-lg bg-white p-3 dark:bg-gray-900">
      <div className="flex items-center gap-2 border-b pb-2">
        <Brain className="h-4 w-4 text-purple-600" />
        <h4 className="text-sm font-semibold">
          {isQA ? texts.QA_MEMORY_APPROVAL_HEADING : texts.MEMORY_APPROVAL_HEADING}
        </h4>
      </div>

      <div className="space-y-2">
        <div className="text-sm text-muted-foreground">
          {isQA ? texts.QA_MEMORY_APPROVAL_INSTRUCTION : texts.MEMORY_APPROVAL_INSTRUCTION}
        </div>

        <div className="space-y-1 text-xs">
          {data.query && (
            <div>
              <span className="font-medium text-muted-foreground">{texts.MEMORY_APPROVAL_QUERY_LABEL}</span>
              <span className="text-foreground">{data.query}</span>
            </div>
          )}

          {/* QA-specific fields */}
          {isQA && data.answer && (
            <div>
              <span className="font-medium text-muted-foreground">{texts.QA_MEMORY_APPROVAL_ANSWER_LABEL}</span>
              <span className="text-foreground">{String(data.answer).slice(0, 200)}{String(data.answer).length > 200 ? '...' : ''}</span>
            </div>
          )}

          {isQA && typeof data.confidence === 'number' && (
            <div>
              <span className="font-medium text-muted-foreground">{texts.QA_MEMORY_APPROVAL_CONFIDENCE_LABEL}</span>
              <span className="text-foreground">{(data.confidence * 100).toFixed(0)}%</span>
            </div>
          )}

          {isQA && Array.isArray(data.sources) && data.sources.length > 0 && (
            <div>
              <span className="font-medium text-muted-foreground">{texts.QA_MEMORY_APPROVAL_SOURCES_LABEL}</span>
              <span className="text-foreground">{data.sources.join(', ')}</span>
            </div>
          )}

          {/* Coding-specific fields */}
          {!isQA && data.scope && (
            <div>
              <span className="font-medium text-muted-foreground">{texts.MEMORY_APPROVAL_SCOPE_LABEL}</span>
              <span className="text-foreground">{data.scope}</span>
            </div>
          )}

          {!isQA && typeof data.filesChanged === 'number' && (
            <div>
              <span className="font-medium text-muted-foreground">{texts.MEMORY_APPROVAL_FILES_LABEL}</span>
              <span className="text-foreground">{data.filesChanged}</span>
            </div>
          )}
        </div>

        <div className="mt-3 rounded-md bg-purple-50 p-2 dark:bg-purple-950/20">
          <div className="flex items-center gap-2 text-xs text-purple-800 dark:text-purple-200">
            <Brain className="h-3 w-3" />
            <span>{isQA ? texts.QA_MEMORY_APPROVAL_HINT : texts.MEMORY_APPROVAL_HINT}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
