# Error Guidance for Code Generation (Iteration {{iteration}})

## Previous Validation Results
- **Score:** {{validationScore}}%
- **Status:** Failed

## Critical Issues to Address First
{{criticalErrorsText}}

## Additional Warnings  
{{warningsText}}

## Recommendations
{{recommendations}}

## Validation Report
{{validationReport}}

---

**Priority Instructions:** 
1. **Resolve critical issues first** - address all high-severity errors to prevent build failures
2. **Analyze root causes** - understand why each error occurred, don't just patch symptoms  
3. **Address warnings systematically** - prevent potential runtime issues and code quality problems
4. **Verify your solution** - ensure the generated code compiles, runs, and meets requirements
5. **Learn from validation feedback** - use the specific error messages to guide your corrections

Focus on producing clean, functional code that directly addresses the identified issues.
