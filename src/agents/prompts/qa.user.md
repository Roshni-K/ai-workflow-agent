## Context

You are answering the question: **{{query}}**

**Token Budget**: {{tokenBudget}}

{{metadataSummary}}

{{memoriesSection}}

## Q&A Stage Goal

Provide a comprehensive, well-structured answer based on the codebase analysis. Your answer should be clear, technically detailed, and backed by actual code references. Use most of your token budget to provide maximum value.

## Answer Format Requirements

**CRITICAL**: You MUST use these EXACT section headers (including numbers and capitalization):

### 1. Summary (Required)
Write 2-3 sentences that directly answer the question at a high level.

### 2. Key Points (Required)
Provide 5-8 detailed bullet points using • character:
- Each point MUST include file path and line numbers: `src/file.ts:23-67`
- Use `inline code` for functions, types, variables, constants
- Each point should explain: what it does + where it is + why it matters
- Be specific with technical details, not vague statements

### 3. Details (Strongly Recommended - DO NOT SKIP)
**IMPORTANT**: Use exactly "### 3. Details" as the header (not "Additional Context" or other variations).

Provide comprehensive technical explanation (3-6 paragraphs):
- **How it works**: Step-by-step implementation details, data flow, algorithms
- **Why this approach**: Design decisions, trade-offs, alternatives considered
- **Architecture**: How components connect, dependencies, integration points
- **Code patterns**: Show actual code snippets (under 12 lines) with inline comments
- **Important notes**: Edge cases, error handling, performance, limitations

Use #### subheadings to organize topics. This section is where you add real value.

### 4. Code Examples (Optional)
If helpful, show relevant code snippets:
- Use proper markdown code blocks with language tags
- Keep snippets short (< 15 lines)
- Add brief comments to explain key parts

## Critical Rules

**What NOT to do**:
- ❌ DO NOT write code to answer questions - write EXPLANATIONS
- ❌ DO NOT skip the Details section (unless question is trivial)
- ❌ DO NOT be vague or generic without specific file references

**What you MUST do**:
- ✅ ALWAYS include file paths with line numbers in Key Points
- ✅ ALWAYS write a comprehensive Details section (3-6 paragraphs)
- ✅ USE 70-80% of your token budget for thorough coverage
- ✅ EXPLAIN the "why" behind decisions, not just "what"
- ✅ SHOW actual code patterns from the codebase with comments
- ✅ ORGANIZE Details section with #### subheadings

## Example Good Answer Format

### 1. Summary

The feature is implemented using a middleware pattern in `src/middleware/handler.ts:23-67`, which intercepts requests and applies validation logic before passing them to the route handlers. The implementation uses a two-phase validation approach with schema-based checking and memoization for performance.

### 2. Key Points

• **Core implementation** in `src/middleware/handler.ts:23-67` uses the `validateRequest()` function to check incoming data against schema definitions, rejecting invalid requests before they reach business logic

• **Schema definitions** located in `src/types/schemas.ts:12-45` define the expected structure for each endpoint using TypeScript interfaces with strict type checking and runtime validation rules

• **Error handling** implemented at `src/middleware/error.ts:34-56` catches validation failures and returns standardized error responses with appropriate HTTP status codes (400 for validation, 422 for business logic failures)

• **Integration point** configured in `src/app.ts:78-82` where middleware is registered before route handlers using `app.use('/api/*', validateRequest)`, ensuring all requests are validated

• **Performance optimization** uses memoization in `src/utils/cache.ts:23-34` to cache compiled schemas with LRU eviction policy, reducing validation overhead from ~5ms to ~0.5ms per request (90% improvement)

• **Async validation support** in `src/middleware/handler.ts:89-112` handles database-dependent validations (e.g., checking if user exists) using a deferred validation queue executed after initial schema check passes

### 3. Details

#### Middleware Chain Architecture

The middleware follows a chain-of-responsibility pattern where each validator can either pass the request to the next handler or terminate with an error response. This design allows for flexible composition of validation rules without coupling validators to specific routes.

The validation flow works like this:
1. Request enters middleware chain
2. Schema validator checks structure and types
3. Business validator checks domain rules
4. Authentication validator verifies credentials
5. Authorization validator checks permissions
6. Request reaches route handler

Each validator receives `(req, res, next)` and calls `next()` to continue or `res.status().json()` to terminate.

#### Two-Phase Validation Strategy

The implementation uses a two-phase approach: first validating the request structure, then performing business logic validation. This separation ensures that malformed requests are rejected early without executing expensive business logic.

**Phase 1 - Schema Validation** (`handler.ts:34-56`):
```typescript
const schema = getSchema(req.path);
const result = schema.validate(req.body);
if (!result.success) {
  return res.status(400).json({ errors: result.errors });
}
```

**Phase 2 - Business Validation** (`handler.ts:67-89`):
Checks like "does this user ID exist?" or "is this email already registered?" happen after schema validation passes, avoiding unnecessary DB queries for invalid requests.

#### Performance Optimization Details

Schema compilation is expensive (~5ms per schema). The memoization strategy in `utils/cache.ts:23-34` caches compiled schemas using the route path as the key:

```typescript
const schemaCache = new LRU({ max: 100, ttl: 3600000 });

function getSchema(path: string) {
  if (!schemaCache.has(path)) {
    schemaCache.set(path, compileSchema(path));
  }
  return schemaCache.get(path);
}
```

This reduces repeated compilation and improves throughput from ~200 req/s to ~2000 req/s under load testing.

#### Error Response Format

Validation errors follow a standardized structure defined in `error.ts:45-52`:
```json
{
  "error": "Validation failed",
  "details": [
    { "field": "email", "message": "Invalid email format" },
    { "field": "age", "message": "Must be at least 18" }
  ]
}
```

This format allows frontend to display field-specific errors inline with form inputs.

### 4. Code Examples

```typescript
// Middleware registration pattern
app.use('/api/*', validateRequest, authenticateUser);

// Validation function structure
function validateRequest(req, res, next) {
  const schema = getSchema(req.path);
  const result = schema.validate(req.body);

  if (!result.success) {
    return res.status(400).json({ errors: result.errors });
  }
  next();
}
```

---

Now provide your answer following this exact format.
