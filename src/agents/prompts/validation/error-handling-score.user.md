# Error Handling Evaluation Metric

## Role & Task (LLM Instructions)
You are an impartial senior code reviewer. Evaluate error handling quality in the provided code context. Use ONLY the given inputs. If evidence is absent, output: "Not present in provided context". Do not infer unseen code.

---

## Inputs

### Project Summary  
{{projectSummary}}

### Generated Code Context  
{{codeContext}}

---

## Evaluation Criteria
Assess error coverage across these dimensions:

1. Error Coverage  
   Are plausible failure points guarded (try/catch, conditional checks, rejection handling)?
2. Message Quality  
   Are error messages clear, actionable, non‑leaking of sensitive data?
3. Async Safety  
   Are async calls (await, Promises) properly wrapped (try/catch or .catch)?
4. Edge Case Handling  
   Are boundary/null/unexpected states anticipated and handled?
5. Strategy Appropriateness  
   Are responses proportional (retry, fallback, escalation, user notice, logging)?
6. Resource Cleanup  
   Are resources (streams, timers, connections) released on failure?

---

## Response Format

Please provide your evaluation results using the following format:

- **Score:** X.X (Scale from 0 to 1, where 1 indicates comprehensive and effective error handling across the codebase)
- **Issues:**  
  - [List each specific error handling problem identified, one per line]
- **Recommendations:**  
  - [List targeted and actionable recommendations to address each issue, one per line]
- **Analysis:**  
  Provide a detailed assessment discussing the overall quality of error handling, highlighting robust practices and areas of risk. Explain how error handling impacts code reliability and maintainability.

---
## Guidelines
- Flag missing try/catch or unhandled promise rejections.
- Note swallowed errors (empty catches, silent failures).
- Check propagation (errors rethrown or converted meaningfully).
- Highlight inconsistent or vague messages.
- Mark absent cleanup on failure paths.
- No hallucinated APIs or files.
- Each recommendation must trace to an issue.
- Use “Not present in provided context” where evidence is missing.

---

## Scoring Hints
0.0–0.2: Little/no handling  
0.21–0.4: Sparse; many unguarded paths  
0.41–0.6: Partial; key gaps remain  
0.61–0.8: Generally solid; minor omissions  
0.81–0.9: Strong; few small gaps  
0.91–1.0: Comprehensive, consistent, robust

