# Dayu Draft Default Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply project-configured 大鱼号 draft settings (原创声明、作者名称、单封面、信息来源 AI生成) when `DayuAdapter.publish` saves a draft.

**Architecture:** Extend the existing `save-draft` form post in `DayuAdapter.publish` with fields driven by `options.platformOptions`. A small `normalizeDayuPublishOptions` helper validates/normalizes config; absent/malformed config keeps legacy behavior. No web patch or new request is needed.

**Tech Stack:** TypeScript adapter in `crosspost-runtime/core` (vitest, tsup build), project-level `platformOptions` config, Node runtime docs.

**Spec:** `docs/superpowers/specs/2026-12-24-dayu-draft-settings-design.md`

## Global Constraints

- Config shape: `platformOptions.dayu = { original?: boolean, author?: string, defaultAuthor?: boolean, singleCover?: boolean, sourceRemark?: string }`.
- Absent or malformed `platformOptions.dayu` (non-object/array/string) → no new form fields; legacy behavior.
- `original: true` → form `is_original='1'`, `open_award='0'`, `open_reproduce='0'`; `false` → omit.
- `author`: trimmed; non-empty overrides account title; empty/absent falls back to `account.title`.
- `defaultAuthor: true` → `defaultAuthor='true'`; `singleCover: true` → `use_multi_cover='false'`.
- `sourceRemark`: trimmed; non-empty → form key `source_remark_detail[type]` with that value.
- Keep existing fields `title`, `content`, `author`, `coverImg`, `article_type='1'`, `utoken`, `cover_from='auto'` unchanged.
- Do not commit; preserve all prior uncommitted changes.

## Review Focus

- Malformed/absent `platformOptions.dayu` (array, string, `{}`) must not alter legacy draft fields.
- Whitespace-only `author` or `sourceRemark` must not overwrite account author or write an empty source label.
- `original:false` / `defaultAuthor:false` / `singleCover:false` must not emit their declaration form fields.
- `source_remark_detail[type]` must be sent as one bracketed urlencoded key (not a JSON/nested object).
- Existing content/cover/author fields must stay intact when all new options are enabled.

---

### Task 1: Dayu adapter publish options + unit tests

**Files:**

- Modify: `crosspost-runtime/core/src/adapters/platforms/private/dayu.ts`
- Create: `crosspost-runtime/core/src/adapters/__tests__/dayu-publish-options.test.ts`

**Interfaces:**

- Consumes: `PublishOptions.platformOptions?: Record<string, unknown>` already forwarded by runtime `syncArticle`; `DayuAdapter.publish(article, options)`.
- Produces: `normalizeDayuPublishOptions(raw: unknown): DayuPublishOptions | null` (internal) with `{ original: boolean; author: string; defaultAuthor: boolean; singleCover: boolean; sourceRemark: string }`; `save-draft` form fields per Global Constraints.

- [ ] **Step 1: Write failing tests** in `dayu-publish-options.test.ts` with a fake runtime whose `fetch` returns login HTML `var globalConfig = {"utoken":"tok-1","nsImageUploadSign":"sign-1","wmid":"uid-1","weMediaName":"深频率","wmAvator":"//image.uc.cn/a.png"}; var G = {};` for `https://mp.dayu.com/dashboard/index` and `{ data: { _id: 'dayu-draft-1' } }` for `https://mp.dayu.com/dashboard/save-draft`. Capture the save-draft `URLSearchParams` body.
  - Full options `{ original: true, author: '深频率', defaultAuthor: true, singleCover: true, sourceRemark: 'AI生成' }`: `success === true`, `postId === 'dayu-draft-1'`, form has `is_original='1'`, `open_award='0'`, `open_reproduce='0'`, `defaultAuthor='true'`, `use_multi_cover='false'`, `source_remark_detail[type]='AI生成'`, `author='深频率'`, plus existing `title`/`content`/`article_type='1'`/`cover_from='auto'`/`utoken='tok-1'`.
  - Absent/malformed options (no options, `{}`, array/string passed as `platformOptions`): `success === true`, `author='深频率'`, and no `is_original`/`open_award`/`open_reproduce`/`defaultAuthor`/`use_multi_cover`/`source_remark_detail[type]` keys.
  - Partial/blank options `{ original: false, author: '  ', defaultAuthor: false, singleCover: false, sourceRemark: '  ' }`: author falls back to `深频率`, none of the new optional keys appear; separate case `{ author: ' 作者甲 ', sourceRemark: ' AI生成 ' }` sends trimmed `author='作者甲'` and `source_remark_detail[type]='AI生成'`.
- [ ] **Step 2: Run `npm -C crosspost-runtime/core run test:run -- dayu-publish-options`** and verify the new tests FAIL (fields missing).
- [ ] **Step 3: Implement `normalizeDayuPublishOptions` and wire fields** in `DayuAdapter.publish` before `postForm(DRAFT_ENDPOINT, ...)`:
  - Normalize only non-null, non-array object; booleans only when `=== true`; strings trimmed.
  - Build form with existing fields plus configured optional fields exactly per Global Constraints.
  - Keep `author: publishOptions?.author || account.title`.
- [ ] **Step 4: Run adapter tests** `npm -C crosspost-runtime/core run test:run -- dayu-publish-options` and `npm -C crosspost-runtime/core run test:run -- platforms-contract`; expected PASS.

### Task 2: Project config, docs, live verification, full check

**Files:**

- Modify: `.local/project-state/wechat-auto/config.json` (runtime project config, not tracked)
- Modify: `docs/configuration.md` (`platformOptions` description + example)

**Interfaces:**

- Consumes: `platformOptions.dayu` fields from Task 1; existing `DayuAdapter.publish` through runtime proxy.

- [ ] **Step 1: Add `dayu` block** under project config `platformOptions`:
  ```json
  "dayu": { "original": true, "author": "深频率", "defaultAuthor": true, "singleCover": true, "sourceRemark": "AI生成" }
  ```
  Update `docs/configuration.md` `platformOptions` row/example with the same keys and values.
- [ ] **Step 2: Build core** `npm -C crosspost-runtime/core run build`.
- [ ] **Step 3: Live verify** a temporary draft through the real browser proxy using `DayuAdapter` + runtime with the config options; inspect `getDraftInfo` and the draft edit page for:
  - `is_original === 1` and editor shows 「当前已声明」 + 「默认自动声明原创」 checked
  - author displays `深频率`
  - 横版封面 shows 「单封面」 selected
  - 信息来源 shows 「AI生成」 selected
    Then delete the temporary draft and close any temporary browser tab.
- [ ] **Step 4: Run full check** `npm run check`; expected EXIT 0 (core 427+ tests and runtime 828+ tests pass). Do not commit.
