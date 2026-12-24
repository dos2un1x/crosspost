# SMZDM Default Topics & Creation Statement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let 什么值得买 draft pushes carry configured default topics and the configured creation statements (利益相关性=否、含AI生成内容=是), driven by project config.

**Architecture:** Add `PublishOptions.platformOptions` so `syncArticle` passes `config.platformOptions[platformId]` to adapters. `SmzdmAdapter` reads `topics`, `interestRelated`, `aiGenerated`, resolves topic names through the editor's topic-search API, serializes `topic_list` in the editor's qs-style form encoding, and maps booleans to `create_state_type` / `ai_state_type`.

**Tech Stack:** TypeScript (core adapter, vitest), Node ESM runtime (node:test).

**Spec:** `docs/superpowers/specs/2026-12-23-smzdm-default-topics-design.md`

## Global Constraints

- `platformOptions` is a project-level config key (add to `PROJECT_KEYS` and docs).
- Missing config = current behavior: no topics, `create_state_type='3'`, `ai_state_type='3'`.
- Statement mapping: `true → '1'`, `false → '2'`, `undefined → '3'` for both `interestRelated` and `aiGenerated`.
- Topics are matched by exact `article_title` against `/api/editor/topics/search`; max 5 applied; missing names warn and skip, never fail the draft save.
- Do not commit. Leave changes in the working tree; unrelated modified files stay untouched.

## Review Focus

- Non-object / non-array / empty / duplicate / >5 topic config must not crash; only first 5 valid unique names applied.
- Missing or errored topic search rows must not block draft save; result `message` reports skipped names.
- Chinese topic names must be URL-encoded correctly in the search request.
- `undefined` booleans must keep `'3'`; explicit `false`/`true` map to `'2'`/`'1'`.
- No `platformOptions` must keep the exact existing submit form behavior apart from explicit `'3'`/`'3'`.

---

### Task 1: SmzdmAdapter topics and statement options

**Files:**

- Modify: `crosspost-runtime/core/src/adapters/types.ts` (`PublishOptions`)
- Modify: `crosspost-runtime/core/src/adapters/platforms/private/smzdm.ts`
- Test: `crosspost-runtime/core/src/adapters/__tests__/smzdm-create-draft.test.ts` (or new `smzdm-publish-options.test.ts`)

**Interfaces:**

- Consumes: `PublishOptions`; existing `fetchWithRetry`, `buildSubmitForm`, `this.articleId`.
- Produces: `PublishOptions.platformOptions?: Record<string, unknown>`; Smzdm adapter honors `{ topics?, interestRelated?, aiGenerated? }`.

- [ ] **Step 1: Write failing tests** for:
  - configured topics resolve via mocked `POST https://post.smzdm.com/api/editor/topics/search` and submit body contains `topic_list[0][topic_id]=632704` + `article_title=AI` (urlencoded brackets acceptable), plus `create_state_type=2&ai_state_type=1`.
  - no options keeps `create_state_type=3`, `ai_state_type=3`, no `topic_list`.
  - unknown topic name still saves successfully and result `message` mentions it.
  - malformed config (`topics: 'AI'`, non-object options) does not throw; empty/duplicate names dropped; >5 names only first 5 requested.
- [ ] **Step 2: Run `npm -C crosspost-runtime/core run test:run -- smzdm` and confirm failure.**
- [ ] **Step 3: Implement** `platformOptions` type, option normalization, topic search resolver (urlencoded `article_id`, `editor_from=long_article`, `keyword`), nested form serialization (`topic_list[<i>][<field>]`), declaration mapping, warning accumulation into `SyncResult.message`.
- [ ] **Step 4: Run core tests and typecheck** (`npm -C crosspost-runtime/core run test:run`, `npm -C crosspost-runtime/core run typecheck`).
- [ ] **Step 5: Build core dist** (`npm -C crosspost-runtime/core run build`) so runtime sees changes.

### Task 2: Runtime config key and publish plumbing

**Files:**

- Modify: `crosspost-runtime/src/config-layers.mjs` (`PROJECT_KEYS`)
- Modify: `crosspost-runtime/src/commands/setup.mjs` (`defaultConfig` add `platformOptions: {}`)
- Modify: `crosspost-runtime/src/commands/publish.mjs` (`syncArticle` read `cfg.platformOptions?.[id]` and pass as `options.platformOptions`)
- Test: `crosspost-runtime/tests/config-project-layers.test.mjs`, new `crosspost-runtime/tests/platform-options.test.mjs`
- Docs: `docs/configuration.md` (project keys count 10→11, add `platformOptions` row with shape/example)

**Interfaces:**

- Consumes: `PublishOptions.platformOptions`.
- Produces: `syncArticle` passes project-overridden `platformOptions[platformId]` to `adapter.publish`.

- [ ] **Step 1: Write failing tests:**
  - `classifyKey('platformOptions') === 'project'` and project overlay merges it.
  - `syncArticle` with a stubbed `ADAPTER_CLASSES.__probe__` receives `options.platformOptions` from sandbox config and `draftOnly: true`.
- [ ] **Step 2: Run the two runtime tests and confirm failure.**
- [ ] **Step 3: Implement** config key, default, plumbing, docs row.
- [ ] **Step 4: Run runtime tests** (`npm -C crosspost-runtime run test -- --test-name-pattern ...` scoped first, then full `test:runtime` or targeted suites).

### Task 3: Apply real config and live verification

**Files:**

- Modify (runtime data, not git): `.local/project-state/wechat-auto/config.json` add

  ```json
  "platformOptions": {
    "smzdm": {
      "topics": ["AI", "AI新鲜事", "AI替我打工", "AI工具", "AI文本创作"],
      "interestRelated": false,
      "aiGenerated": true
    }
  }
  ```

- [ ] **Step 1: Add the config block** preserving the rest of the file.
- [ ] **Step 2: Live verify** through the running Docker bridge with a test draft: confirm submit `error_code === 0`, then inspect the saved draft/preview for the 5 `topic_list` entries and `create_state_type=2`, `ai_state_type=1`. Report the created draft URL so the user can delete the test draft.
- [ ] **Step 3: Run project check** (`npm run check` or affected suites + typecheck/lint/format) and summarize.
