## Context

You are creating an execution plan for: **{{query}}**

**Intent Type**: {{intentType}}
**Scope Areas**: {{scopeAreas}}
**Breadth**: {{breadth}}
**Token Budget**: {{tokenBudget}}
**Latency Budget**: {{latencyBudget}}ms

{{metadataSummary}}

{{memoriesSection}}

## Research Findings

{{researchContext}}

Use the research above to create a concrete, actionable implementation plan. Reference specific examples and line numbers from the research.

{{previousPlanSection}}

{{planFeedbackSection}}

## Planning Stage Goal

Create a 3-7 step implementation plan. Each step must be specific enough that a code generator can execute it mechanically.

## Output Format

For each step provide:
- **description**: Clear, actionable objective (one sentence)
- **objective**: What this achieves for the user
- **query**: Keywords for retrieving relevant code
- **filesToModify**: Exact paths of EXISTING files to change
- **filesToAdd**: Exact paths of NEW files to create
- **filesToDelete**: Exact paths of files to remove
- **successCriteria**: Specific, testable conditions
- **implementationDetails**: Step-by-step instructions referencing research examples

## Planning Requirements

**File-Level**: What specific files need to change? What are the exact paths?

**Pattern-Level**: What existing patterns should be followed? Reference research examples.

**Dependency-Level**: What types/interfaces/imports are needed?

**Verification-Level**: What tests or commands verify success?

## Quality Standards

- Each step should modify ONE file (group all changes to a file in one step)
- Reference concrete examples from research (cite Example N, lines X-Y)
- Include both what to do AND what not to break
- No vague criteria — "works correctly" is not a success criterion
- Prefer modifying existing code over creating new files
