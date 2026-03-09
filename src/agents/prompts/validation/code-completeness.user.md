# Code Completeness Evaluation Metric

## Role & Task (LLM Instructions)

You are an impartial senior code reviewer. Evaluate whether the generated code fully satisfies the described plan. Use ONLY the provided Plan, Project Context, and Generated Code Context. If evidence for an item is missing, output: "Not present in provided context". Do not infer unshown implementations.

---

## Inputs

### Plan Summary
{{planSummary}}

### Project Summary 
{{projectSummary}}

### Generated Code Context 
{{codeContext}}

---

## Evaluation Criteria
Assess completeness across four dimensions:

1. Implementation Coverage  
   Are all planned functions, methods, endpoints present and implemented?

2. Structural Completeness  
   Are all specified classes, modules, components created as described?

3. Functional Alignment  
   Does each implemented element match its intended behavior/requirements?

4. Cross-File Integration  
   Are imports, calls, data flow, and dependencies correctly wired across files?

---

## Response Format

**IMPORTANT: Respond ONLY with valid JSON in the following format:**

```json
{
  "score": 0.75,
  "issues": [
    "List specific missing or incomplete functions, classes, modules, or integration points, one per line"
  ],
  "recommendations": [
    "Provide targeted, actionable suggestions to address each identified issue, one per line"
  ],
  "analysis": "Offer a detailed narrative explaining your evaluation rationale. Discuss the overall fit of the generated code with the plan and requirements, highlighting strengths, gaps, and risks caused by missing or incorrectly integrated elements."
}
```

---

## Guidelines

- List each missing or partial function/class/module explicitly.
- Match names to those in the plan; do not invent new ones.
- Note incomplete logic (stubbed bodies, absent edge handling).
- Flag broken or absent integration (unused imports, missing calls).
- Separate absence vs. misalignment (present but wrong behavior).
- No hallucinated files, APIs, or plan elements.
- Each recommendation must map to a listed issue.
- If there are no issues or recommendations, use empty arrays: `[]`
- Ignore changes to dependency artifacts (package.json, package-lock.json, yarn.lock, pnpm-lock.yaml, node_modules) unless the plan explicitly requires dependency updates.
- If success criteria require external runtime checks, data, or broader context not provided, ignore those criteria. Evaluate using static code evidence only. Do not infer behavior or fail due to unverifiable requirements.

## Scoring Hints

0.0–0.2: Major plan elements absent  
0.21–0.4: Many gaps; partial structure  
0.41–0.6: Core implemented; notable omissions  
0.61–0.8: Mostly complete; minor missing pieces  
0.81–0.9: Strong coverage; few small gaps  
0.91–1.0: Fully aligned; all elements present & integrated
