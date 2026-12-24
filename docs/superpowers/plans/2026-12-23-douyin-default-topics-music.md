# Douyin Default Topic & Favorite Music Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Douyin article draft pushes automatically carry configured topics (default `#AI`) and a configured favorite music by name (default「自带流量的音乐」).

**Architecture:** Reuse the existing project-level `platformOptions` plumbing (already passed through `syncArticle` to `adapter.publish`). Extend `DouyinAdapter` to resolve topic names via `/aweme/v1/search/challengesug/` and favorite music via `/web/api/media/music/list` through its existing `executeInDouyinTab` page channel, then write `text_extra` and music fields into the existing draft body. Resolution failures warn and skip, never block the draft save.

**Tech Stack:** TypeScript (core adapter submodule, vitest), Node ESM runtime tests, existing bridge pageOp channel.

**Spec:** `docs/superpowers/specs/2026-12-23-douyin-default-topics-music-design.md`

## Global Constraints

- Config shape: `platformOptions.douyin = { topics?: string[], music?: string }`; project-level (`platformOptions` already in `PROJECT_KEYS`).
- Topic exact match on `cha_name`; max 5 applied; trim/empty/dedupe/type-filter before slice; offset math mirrors editor `c$(topics, title.trim(), true)` using code-point lengths: `titleLen = Array.from(title.trim()).length`, first topic `start = titleLen + 1`, `end = start + nameLen + 1`, next cursor `end + 1`; `caption_start` starts 0 and `caption_end = caption_start + nameLen + 1`, next caption cursor `caption_end + 1`. Each item: `{ hashtag_id, hashtag_name, type: 1, start, end, caption_start, caption_end }`, JSON-stringified into `item.common.draft.text_extra`.
- Music exact match on `music_name` across favorite pages (`category_id=1&type=fav&count=20`, `cursor` starts `0`, follow `has_more`/`cursor`, cap pages); favorite API is only `收藏` list, not search/other tabs.
- Draft music fields when found: `music_id`, `music_end_time` (= `1000 * duration`), `music_author`, `music_name`, `cover_url`, `play_url`, and `music_info` with the same six fields.
- Missing topics/music or API errors warn via `SyncResult.message` and never fail the draft save; no `platformOptions.douyin` keeps exact current behavior (`text_extra: '[]'`, no music fields).
- Do not commit; leave changes in working tree, preserve the previous feature's uncommitted changes.

## Review Focus

- Malformed `platformOptions.douyin` (non-object/array, non-array topics, non-string entries/music) must not crash.
- Duplicate/empty topic names dropped before 5-cap; >5 warns and only first 5 searched.
- Topic search/music list API errors or pageOp throws must warn and still save draft.
- Favorite list pagination must continue when first page has no match and `has_more` true.
- `undefined`/empty options keep legacy draft payload; emoji/CJK title offsets use code-point length.

---

### Task 1: DouyinAdapter topics and favorite music options

**Files:**

- Modify (`adapters` submodule): `crosspost-runtime/core/src/adapters/platforms/private/douyin.ts`
- Test (`adapters` submodule): create `crosspost-runtime/core/src/adapters/__tests__/douyin-publish-options.test.ts`

**Interfaces:**

- Consumes: `PublishOptions.platformOptions?: Record<string, unknown>` (already exists), `executeInDouyinTab<T>(url, method, body?)`, existing draft body builder in `publish`.
- Produces: `DouyinAdapter.publish` honors `{ topics?, music? }`, writes `text_extra` + music fields, combines warnings/truncation into `message`.

- [ ] **Step 1: Write failing tests** with a fake runtime recording `pageOp('douyinPublish')` calls:
  - configured topic `AI` resolves `sug_list[{cid:'1582049556616206',cha_name:'AI'}]`, draft `text_extra` parses to expected offsets for title `标题` (`start:3,end:6,caption_start:0,caption_end:3`), and music `自带流量的音乐` resolves favorite song and sets all 6 fields + `music_info` (`music_end_time: 27000`).
  - emoji title `测试😀` gives code-point-based `start:4`.
  - no options: `text_extra === '[]'`, no `music_id`/`music_info` keys, no search/music-list calls.
  - unknown topic/music and API error/pageOp throw: success true, `message` mentions names, draft still saved with no topic/music.
  - malformed options + duplicate/empty + >5 topics: only first 5 searched, message mentions 5.
  - music pagination: first page `has_more:true,cursor:'next'` no match, second page match; both pages requested.
- [ ] **Step 2: Run `npm -C crosspost-runtime/core run test:run -- douyin` and confirm failure.**
- [ ] **Step 3: Implement** normalization helpers, topic resolver, text_extra builder, favorite music pagination resolver, draft field injection, warning merge into `message`.
- [ ] **Step 4: Run core tests + typecheck + build dist** (`npm -C crosspost-runtime/core run test:run`, `typecheck`, `build`).

### Task 2: Docs, real config, live verification

**Files:**

- Modify: `docs/configuration.md` (`platformOptions` row description adds douyin example)
- Modify (runtime data, not git): `.local/project-state/wechat-auto/config.json` add
  ```json
  "douyin": {
    "topics": ["AI"],
    "music": "自带流量的音乐"
  }
  ```
  inside existing `platformOptions` alongside `smzdm`.
- Live verify via running bridge with a test Douyin draft; report created draft URL for user deletion.

- [ ] **Step 1: Update docs + project config.**
- [ ] **Step 2: Live verify** with `syncArticle` under project `wechat-auto`: success, then inspect draft editor for `#AI` topic chip and「自带流量的音乐」music; report draft URL.
- [ ] **Step 3: Run `npm run check`** and summarize.
