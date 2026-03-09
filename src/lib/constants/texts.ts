/**
 * Centralized UI text constants for AURA
 *
 * This file contains all user-facing text strings used throughout the application.
 * Keeping them centralized makes it easier to maintain consistency and update content.
 */

// === General ===
export const DISCLAIMER = 'AURA can make mistakes. Verify important information.';

// === Chat Interface - Header ===
export const CHAT_HEADER_TITLE = 'AURA';
export const CHAT_HEADER_SUBTITLE = 'AI Agent Platform';
export const CHAT_HEADER_ADMIN_BUTTON = 'Admin';

// === GitHub Authentication ===
export const AUTH_LOGIN_BUTTON = 'Login with GitHub';
export const AUTH_LOGOUT_BUTTON = 'Logout';
export const AUTH_LOGIN_REQUIRED = 'Please login with GitHub to create pull requests';
export const AUTH_LOGIN_TOOLTIP = 'Required for creating pull requests';

// === Chat Interface - Welcome Screen ===
export const CHAT_WELCOME_HEADING = 'Welcome to AURA';
export const CHAT_WELCOME_DESCRIPTION = 'Your AI-powered development assistant';

// === Chat Interface - Feature Highlights ===
export const CHAT_FEATURE_QA_TITLE = 'Answer Questions';
export const CHAT_FEATURE_QA_DESCRIPTION = 'Understand your codebase instantly';
export const CHAT_FEATURE_CODE_TITLE = 'Generate Code';
export const CHAT_FEATURE_CODE_DESCRIPTION = 'Write features with AI assistance';
export const CHAT_FEATURE_PR_TITLE = 'Create PRs';
export const CHAT_FEATURE_PR_DESCRIPTION = 'Ship changes automatically';
export const CHAT_FEATURE_UPDATES_TITLE = 'Real-time Updates';
export const CHAT_FEATURE_UPDATES_DESCRIPTION = 'See progress as AI works';

// === Chat Interface - Input Area ===
export const CHAT_INPUT_PLACEHOLDER =
  'Ask AURA anything... (Enter to send, Shift+Enter for new line)';
export const CHAT_INPUT_WAITING = 'Waiting for approval...';

// === Chat Interface - Loading States ===
export const CHAT_LOADING_THINKING = 'Thinking...';

// === Chat Interface - Error Messages ===
export const CHAT_ERROR_GENERAL = 'Sorry, I encountered an error. Please try again.';
export const CHAT_ERROR_RESUME = 'Sorry, I encountered an error while resuming. Please try again.';
export const CHAT_ERROR_CONNECTION = 'Unable to connect to the database. Please check the database connection and try again.';

// === Chat Interface - Status Messages ===
export const CHAT_STATUS_SHIP_READY = 'Changes ready to ship';
export const CHAT_STATUS_VALIDATION_PASSED = 'Validation passed';
export const CHAT_STATUS_VALIDATION_FAILED = 'Validation failed:';
export const CHAT_STATUS_RESEARCH = 'Researching codebase...';
export const CHAT_STATUS_PLAN = 'Creating implementation plan...';
export const CHAT_STATUS_BUILD_CONTEXT = 'Building implementation context...';
export const CHAT_STATUS_GENERATE_CODE = 'Generating code...';
export const CHAT_STATUS_APPLY_CHANGES = 'Applying changes...';
export const CHAT_STATUS_VALIDATE = 'Validating changes...';
export const CHAT_STATUS_SHIP_PREP = 'Preparing to ship...';

// === Interrupt Prompt ===
export const INTERRUPT_HEADING = 'Approval Required';
export const INTERRUPT_REQUEST_LABEL = 'Request: ';
export const INTERRUPT_FEEDBACK_INSTRUCTION = 'Please provide your feedback on the plan:';
export const INTERRUPT_FEEDBACK_PLACEHOLDER = 'Enter your feedback...';
export const INTERRUPT_RESPONSE_PLACEHOLDER = 'Enter your response...';
export const INTERRUPT_SUBMIT_BUTTON = 'Submit Feedback';
export const INTERRUPT_BACK_BUTTON = 'Back';
export const INTERRUPT_CANCEL_BUTTON = 'Cancel';
export const INTERRUPT_PLAN_HEADING = 'Execution Plan';
export const INTERRUPT_PLAN_STEP_SINGULAR = 'step';
export const INTERRUPT_PLAN_STEP_PLURAL = 'steps';
export const INTERRUPT_PLAN_STEP_PREFIX = 'Step ';
export const INTERRUPT_PLAN_CURRENT_BADGE = 'Current';
export const INTERRUPT_FILES_HEADING = 'Files to Modify';
export const INTERRUPT_FILES_CREATE_HEADING = 'Files to Create';
export const INTERRUPT_FILES_DELETE_HEADING = 'Files to Delete';
export const INTERRUPT_SUCCESS_HEADING = 'Success Criteria';
export const INTERRUPT_DETAILS_HEADING = 'Implementation Details';

// === Memory Storage Interrupt ===
export const MEMORY_APPROVAL_HEADING = 'Save to Memory';
export const MEMORY_APPROVAL_INSTRUCTION = 'Now that you can see the successful result, would you like to save this implementation to memory for future learning?';
export const MEMORY_APPROVAL_HINT = 'This will help improve future code generation by learning from successful patterns.';
export const MEMORY_APPROVAL_QUERY_LABEL = 'Query: ';
export const MEMORY_APPROVAL_PR_LABEL = 'PR Title: ';
export const MEMORY_APPROVAL_SCOPE_LABEL = 'Scope: ';
export const MEMORY_APPROVAL_FILES_LABEL = 'Files Changed: ';
export const MEMORY_APPROVAL_STORE_BUTTON = 'Save to Memory';
export const MEMORY_APPROVAL_SKIP_BUTTON = 'Skip';

// === QA Memory Storage Interrupt ===
export const QA_MEMORY_APPROVAL_HEADING = 'Save Q&A to Memory';
export const QA_MEMORY_APPROVAL_INSTRUCTION = 'Would you like to save this question and answer to memory? This helps provide better answers to similar questions in the future.';
export const QA_MEMORY_APPROVAL_HINT = 'Saving Q&A pairs helps improve future answers by learning from successful interactions.';
export const QA_MEMORY_APPROVAL_ANSWER_LABEL = 'Answer: ';
export const QA_MEMORY_APPROVAL_CONFIDENCE_LABEL = 'Confidence: ';
export const QA_MEMORY_APPROVAL_SOURCES_LABEL = 'Sources: ';

// === PR Card ===
export const PR_CARD_TITLE = 'Pull Request Created';
export const PR_CARD_SUCCESS_BADGE = 'Success';
export const PR_CARD_ERROR_BADGE = 'Error';
export const PR_CARD_TITLE_LABEL = 'Title';
export const PR_CARD_DESCRIPTION_LABEL = 'Description';
export const PR_CARD_ERROR_LABEL = 'Error Message';

// === App Layout ===
export const APP_TITLE = 'AURA - AI Agent Platform';
export const APP_DESCRIPTION = 'Production-ready AI agent platform built with LangGraph';

// === Admin Page ===
export const ADMIN_BACK_BUTTON = 'Back to Chat';
export const ADMIN_PAGE_HEADING = 'Admin';
export const ADMIN_PAGE_DESCRIPTION = 'Code indexing and system management';

// === Admin Layout ===
export const ADMIN_LAYOUT_TITLE = 'Admin - AURA';
export const ADMIN_LAYOUT_DESCRIPTION = 'AURA administration and code indexing management';

// === Index Actions - Toast Messages ===
export const INDEX_ERROR_NO_REPO = 'Please select a repository first';
export const INDEX_SYNC_STARTING = 'Starting incremental sync...';
export const INDEX_SYNC_SUCCESS = 'Sync job started successfully';
export const INDEX_SYNC_SUCCESS_ID = 'Job ID: ';
export const INDEX_SYNC_FAILED = 'Failed to start sync';
export const INDEX_SYNC_ERROR = 'Failed to start sync job';
export const INDEX_REINDEX_STARTING = 'Starting full reindex...';
export const INDEX_REINDEX_SUCCESS = 'Full reindex started successfully';
export const INDEX_REINDEX_FAILED = 'Failed to start full reindex';
export const INDEX_REINDEX_ERROR = 'Failed to start full reindex job';
export const INDEX_CLEAN_STARTING = 'Cleaning index...';
export const INDEX_CLEAN_SUCCESS = 'Index cleaned successfully';
export const INDEX_CLEAN_SUCCESS_COUNT = 'Deleted ';
export const INDEX_CLEAN_SUCCESS_CHUNKS = ' chunks';
export const INDEX_CLEAN_FAILED = 'Failed to clean index';
export const INDEX_ERROR_UNEXPECTED = 'An unexpected error occurred';

// === Index Actions - Confirmations ===
export const INDEX_REINDEX_CONFIRM =
  'Full reindex will process all files, ignoring incremental state. This may take a while. Continue?';
export const INDEX_CLEAN_CONFIRM =
  'This will DELETE all embeddings and index data for this repository. This action cannot be undone. Continue?';

// === Index Actions - UI Labels ===
export const INDEX_SECTION_HEADING = 'Index Actions';
export const INDEX_SYNC_BUTTON = 'Incremental Sync';
export const INDEX_SYNC_DESCRIPTION = 'Index changed files only';
export const INDEX_REINDEX_BUTTON = 'Full Reindex';
export const INDEX_REINDEX_DESCRIPTION = 'Rebuild entire index';
export const INDEX_CLEAN_BUTTON = 'Clean Index';
export const INDEX_CLEAN_DESCRIPTION = 'Delete all embeddings';
export const INDEX_INFO_SELECT_REPO = 'Select a repository to enable indexing actions';

// === Repository Selector - Toast Messages ===
export const REPO_SELECT_SUCCESS = 'Repository selected';

// === Repository Selector - UI Labels ===
export const REPO_SECTION_HEADING = 'Repository';
export const REPO_CANCEL_BUTTON = 'Cancel';

// === Repository Add - Toast Messages ===
export const REPO_ADD_STARTING = 'Adding repository...';
export const REPO_ADD_SUCCESS = 'Repository added and indexing started';
export const REPO_ADD_FAILED = 'Failed to add repository';
export const REPO_ADD_ERROR_URL = 'Please enter a valid GitHub URL';
export const REPO_CLONE_STARTING = 'Cloning repository...';
export const REPO_CLONE_SUCCESS = 'Repository cloned successfully';
export const REPO_SYNC_SUCCESS = 'Repository synced successfully';
export const REPO_CLONE_FAILED = 'Failed to clone repository';

// === Repository Add - UI Labels ===
export const REPO_ADD_URL_LABEL = 'GitHub Repository URL';
export const REPO_ADD_URL_PLACEHOLDER = 'https://github.com/owner/repo';
export const REPO_ADD_BRANCH_LABEL = 'Branch (optional)';
export const REPO_ADD_BRANCH_PLACEHOLDER = 'master (default)';
export const REPO_ADD_BUTTON = 'Add Repository';
export const REPO_CLONED_LABEL = 'Repositories:';
export const REPO_SELECTED_LABEL = 'Selected Repository';
export const REPO_ACTIVE_BADGE = 'Active';
export const REPO_BRANCH_PREFIX = 'branch: ';
export const REPO_LOADING = 'Loading repository...';
export const REPO_EMPTY_TITLE = 'No repositories added yet';
export const REPO_EMPTY_HINT = 'Add a GitHub repository to get started';
export const REPO_EMPTY_ADD_BUTTON = 'Add Your First Repository';

// === Repository Stats - Toast Messages ===
export const STATS_ERROR_LOAD = 'Failed to load repository stats';
export const STATS_ERROR_UNEXPECTED = 'An unexpected error occurred';

// === Repository Stats - UI Labels ===
export const STATS_SECTION_HEADING = 'Repository Statistics';
export const STATS_RETRY_BUTTON = 'Retry';
export const STATS_FILES_LABEL = 'Files Indexed';
export const STATS_CHUNKS_LABEL = 'Total Chunks';
export const STATS_ADDED_LABEL = 'Added';
export const STATS_DELETED_LABEL = 'Deleted';
export const STATS_EMPTY_MESSAGE = 'No statistics available';
export const STATS_EMPTY_HINT = 'Run an indexing job to see stats';
export const STATS_ACTIVE_JOB = 'Active Job: ';
export const STATS_DURATION = 'Duration: ';

// === Job Status Display ===
export const JOB_STATUS_RUNNING = 'Indexing in Progress';
export const JOB_STATUS_COMPLETED = 'Indexing Completed';
export const JOB_STATUS_FAILED = 'Indexing Failed';
export const JOB_ID_LABEL = 'Job ID: ';
export const JOB_DISMISS_BUTTON = 'Dismiss';
export const JOB_DURATION_LABEL = 'Duration: ';
export const JOB_PROGRESS_LABEL = 'Progress:';
export const JOB_FILES_LABEL = 'Files Indexed';
export const JOB_CHUNKS_LABEL = 'Chunks Created';
export const JOB_ADDED_LABEL = 'Added';
export const JOB_DELETED_LABEL = 'Deleted';

// === Job History ===
export const HISTORY_SECTION_HEADING = 'Job History';
export const HISTORY_EMPTY_MESSAGE = 'No job history available';
export const HISTORY_EMPTY_HINT =
  'Job history is stored in-memory and will be cleared on server restart';
export const HISTORY_STARTED_LABEL = 'Started: ';
export const HISTORY_DURATION_LABEL = 'Duration: ';
export const HISTORY_FILES_LABEL = 'Files: ';
export const HISTORY_CHUNKS_LABEL = 'Chunks: ';

// === Manual Approval Node ===
export const MANUAL_APPROVAL_INSTRUCTION =
  'Maximum retry attempts exceeded. Continue to proceed with PR creation, or discard to abort the changes.';
export const MANUAL_APPROVAL_OPTION_CONTINUE = 'Continue';
export const MANUAL_APPROVAL_OPTION_DISCARD = 'Discard';

// === Memory Forgetting Panel ===
export const MEMORY_FORGETTING_TITLE = 'Memory Forgetting';
export const MEMORY_FORGETTING_DESCRIPTION =
  'Manage memory decay, health, and lifecycle. Memories fade based on usage and time.';
export const MEMORY_FORGETTING_RUN_DECAY = 'Run Decay Job';
export const MEMORY_FORGETTING_DRY_RUN_BUTTON = 'Preview Decay (Dry Run)';
export const MEMORY_FORGETTING_DRY_RUN_LABEL = 'Dry run (preview only)';
export const MEMORY_FORGETTING_JOB_HISTORY = 'Decay Job History';
export const MEMORY_HEALTH_LABEL_PROTECTED = 'Protected';

// === Progress Tracker - Backend Status Messages ===
export const PROGRESS_RESEARCH_ANALYZING = 'Analyzing codebase and gathering context...';
export const PROGRESS_RESEARCH_SEMANTIC_SEARCH = 'Performing semantic search';
export const PROGRESS_RESEARCH_RANKING = 'Ranking and filtering snippets';
export const PROGRESS_RESEARCH_CONTEXT_PREPARED = 'Final context prepared for LLM';
export const PROGRESS_RESEARCH_LLM_ANALYSIS = 'Running AI analysis with LLM agent';

export const PROGRESS_PLAN_CREATING = 'Creating detailed implementation plan...';
export const PROGRESS_PLAN_BUILDING_CONTEXT = 'Building planning context';
export const PROGRESS_PLAN_LOADING_PROMPT = 'Loading system prompt';
export const PROGRESS_PLAN_GENERATING = 'Generating implementation plan with LLM';
export const PROGRESS_PLAN_VALIDATION = 'Plan validation and formatting';
export const PROGRESS_PLAN_CREATED = (stepCount: number) =>
  `Implementation plan created with ${stepCount} step${stepCount !== 1 ? 's' : ''}. Please review and approve.`;
export const PROGRESS_PLAN_APPROVED = 'Plan approved! Starting implementation...';
export const PROGRESS_PLAN_MEMORY_APPLIED = (count: number) =>
  `Plan applied ${count} memory item${count !== 1 ? 's' : ''}`;
export const PROGRESS_PLAN_REVIEW_INSTRUCTION = (attempt: number, maxRetries: number) =>
  `Review plan (attempt ${attempt}/${maxRetries}). Type 'approve' to continue or provide feedback:`;

export const PROGRESS_QA_MEMORY_CONTEXT = (count: number) =>
  `${count} memory artifact${count !== 1 ? 's' : ''} included in Q&A context`;

// === Progress Tracker - QA Build Context Node ===
export const PROGRESS_QA_CONTEXT_BUILDING = 'Searching codebase for relevant information...';
export const PROGRESS_QA_CONTEXT_SEMANTIC_SEARCH = 'Performing semantic search';
export const PROGRESS_QA_CONTEXT_RANKING = 'Ranking and filtering snippets';
export const PROGRESS_QA_CONTEXT_PREPARED = 'Context prepared for answer generation';

// === Progress Tracker - QA Expand Context Node ===
export const PROGRESS_QA_EXPAND_BUILDING = 'Expanding search for more context...';
export const PROGRESS_QA_EXPAND_SEMANTIC_SEARCH = 'Expanded semantic search';

// === Progress Tracker - QA Generate Answer Node ===
export const PROGRESS_QA_GENERATE_RUNNING = 'Generating answer...';
export const PROGRESS_QA_GENERATE_LLM = 'Running LLM to generate answer';

// === Progress Tracker - QA Add Citations Node ===
export const PROGRESS_QA_CITATIONS_RUNNING = 'Adding citations...';
export const PROGRESS_QA_CITATIONS_FORMATTING = 'Formatting answer with source references';

// === Progress Tracker - Apply Patch Node ===
export const PROGRESS_APPLY_PATCH_RUNNING = 'Applying code changes to sandbox...';
export const PROGRESS_APPLY_PATCH_PREPARING_SANDBOX = 'Preparing sandbox environment';
export const PROGRESS_APPLY_PATCH_WRITING_FILES = 'Writing files to sandbox';
export const PROGRESS_APPLY_PATCH_STAGING_GIT = 'Staging changes in sandbox git';

// === Progress Tracker - Generate Code Node ===
export const PROGRESS_GENERATE_CODE_STEP = (step: number, total: number) =>
  `Generating code for step ${step}/${total}`;
export const PROGRESS_GENERATE_RESOLVING_SOURCE = 'Resolving source directory';
export const PROGRESS_GENERATE_READING_FILES = 'Reading existing files';
export const PROGRESS_GENERATE_BUILDING_PROMPT = 'Building code generation prompt';
export const PROGRESS_GENERATE_LLM = 'Generating code with LLM';
export const PROGRESS_GENERATE_CREATING_PATCH = 'Creating patch from LLM output';

// === Progress Tracker - Code Health Check ===
export const PROGRESS_HEALTH_CHECK = 'Code health check';
export const PROGRESS_HEALTH_INSTALLING_DEPS = 'Installing dependencies';
export const PROGRESS_HEALTH_RUNNING_LINT = 'Running ESLint';
export const PROGRESS_HEALTH_RUNNING_BUILD = 'Running TypeScript build';

// === Progress Tracker - Validate Code Patch ===
export const PROGRESS_VALIDATE_RUNNING = 'Validating code changes...';
export const PROGRESS_VALIDATE_READING_CHANGES = 'Reading sandbox changes';
export const PROGRESS_VALIDATE_AGGREGATING = 'Aggregating validation results';

// === Progress Details - UI Labels ===
export const PROGRESS_LABEL_QUERY = 'Query:';
export const PROGRESS_LABEL_REPOSITORY = 'Repository:';
export const PROGRESS_LABEL_DOCUMENTS_FOUND = 'Documents found:';
export const PROGRESS_LABEL_FILES_RETRIEVED = 'Files retrieved (sorted by relevance):';
export const PROGRESS_LABEL_SNIPPETS = 'Snippets:';
export const PROGRESS_LABEL_CONFIDENCE = 'Confidence:';
export const PROGRESS_LABEL_TOKENS = 'Tokens:';
export const PROGRESS_LABEL_MODULES = 'Modules:';
export const PROGRESS_LABEL_FILES_ANALYZED = 'Files analyzed:';
export const PROGRESS_LABEL_TOKENS_USED = 'Tokens used:';
export const PROGRESS_LABEL_FILES_SENT_TO_LLM = (count: number) => `Files sent to LLM (${count}):`;
export const PROGRESS_LABEL_TOTAL_TOKENS = (count: string) => `Total: ${count} tokens`;
export const PROGRESS_LABEL_FILES_IN_CONTEXT = 'Files in final context:';
export const PROGRESS_LABEL_MODEL = 'Model:';
export const PROGRESS_LABEL_TOOLS_AVAILABLE = 'Tools available:';
export const PROGRESS_LABEL_TOOL_CALLS = 'Tool calls:';
export const PROGRESS_TOGGLE_HIDE = (stepCount: number) =>
  `Hide detailed progress (${stepCount} steps)`;
export const PROGRESS_TOGGLE_SHOW = (stepCount: number) =>
  `Show detailed progress (${stepCount} steps)`;

// === QA Answer Card ===
export const QA_ANSWER_HEADING = 'Answer';
export const QA_ANSWER_KEY_FINDINGS = 'Key Findings';
export const QA_ANSWER_DETAILS = 'Details';
export const QA_ANSWER_SOURCE_FILES = 'Source Files';
