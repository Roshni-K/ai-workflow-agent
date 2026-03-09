# Coding Subgraph

Handles code change requests where users want to modify/create code.

## Flow (from Mermaid Diagram)

```
research → plan → [human review] → buildContext → generateCode →
applyPatch → validate → [passed?] → updateTodo → [more steps?] → END
                                ↓ (failed)
                            [retry < 3?] → updateContextWithErrors → generateCode
                                ↓ (retry >= 3)
                              HITL → [human decision]
```

## Nodes (11 total)

1. **research** - Analyze codebase, write research.md
2. **plan** - Create step-by-step plan, write plan.md
3. **buildImplementationContext** - Build context for current step
4. **generateCode** - LLM generates code changes
5. **applyPatch** - Write files to sandbox
6. **validate** - Run lint + tsc + tests
7. **updateTodoAfterSuccess** - Mark step done, move to next
8. **updateContextWithErrors** - Analyze errors, update context
9. **hitl** - Human-in-the-loop for manual intervention
10. **incorporateHumanGuidance** - Parse human feedback
11. **ship** - Create PR artifacts

## Decision Points

- **Human Review** (after plan): approve / revise / reject
- **Validation Check**: passed / failed
- **Retry Check**: retry count < 3
- **More Steps**: check if plan has more steps
- **Human Decision**: retry / approve / reject

## Implementation Status

- [ ] State definition
- [ ] All 11 node implementations
- [ ] Graph definition with interrupts
- [ ] Utility functions (parsePatch, analyzeAST)

## References

- Mermaid diagram: `docs/architecture.md`
- Context Manager: `src/services/context-manager/`
- LLM Service: `src/services/llm/`
- Memory Service: `src/services/memory/`
- Validation Service: `src/services/validation/`
- HITL Service: `src/services/hitl/`
