# WeChat Draft Declaration Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After CrossPost creates a WeChat official-account draft via the official API, apply project-configured 原创 (文字原创/作者 dos2unix/快捷转载), 创作来源 (含AI生成内容), and keep 摘要 empty via the logged-in web backend.

**Architecture:** Add a runtime helper that uses `runtime.fetch` (browser proxy) to get the MP web token, find the just-created draft in the web draft list by title, and POST `operate_appmsg?sub=update&type=77` with the complete existing content/cover fields plus declaration fields. Call it from both `runWechatChannel` and `wechatDraft` after official `createDraft`; failures become warnings while the draft remains created.

**Tech Stack:** Node ESM runtime (node:test), existing `platformOptions` config, browser proxy `runtime.fetch`.

**Spec:** `docs/superpowers/specs/2026-12-24-wechat-draft-declaration-design.md`

## Global Constraints

- Config: `platformOptions.weixin = { author?: string, original?: boolean, fastReprint?: boolean, claimSource?: 'ai' }`; absent config = no web patch (legacy behavior).
- Web update form must include original draft's `title0`, `content0`, `sourceurl0`, `need_open_comment0`, `only_fans_can_comment0`, `show_cover_pic0`, and cover fields `fileid0`/`cdn_url0`/`cdn_235_1_url0`/`cdn_1_1_url0`/`cdn_url_back0`/`crop_list0` from the list item's `multi_item[0]`.
- Declaration fields: `copyright_type0='1'`, `is_original0='1'`, `applyori0='1'`, `is_cartoon_copyright0='0'`, `allow_fast_reprint0` = fastReprint ? `'1'` : `'0'`, `author0` = author, `original_article_type0=''`, `ori_white_list0=''`, `platform0=''`, `reprint_confirm0='1'`, `allow_reprint0='0'`, `allow_reprint_modify0='0'`.
- `claimSource: 'ai'` → `claim_source_type0='1'`, `is_user_no_claim_source0='0'`; otherwise omit/zero.
- Digest stays empty: `digest0=''`, `auto_gen_digest0='0'`.
- Web patch failure never fails the draft push; return/record warning. Success requires response `ret == 0` (or base_resp.ret == 0).
- Do not commit; preserve all prior uncommitted changes.

## Review Focus

- Matching the created draft by exact title picks the newest matching item; missing draft/not logged in/non-zero `ret` produces a readable error.
- Web patch always sends cover + content fields so update does not wipe the cover or body.
- Malformed `platformOptions.weixin` does not crash; absent config skips patch entirely.
- `wechatDraft` and `runWechatChannel` both call the patch with the same rendered html/title and surface warnings without failing the draft.
- Declaration flags `original:false` do not declare original; `fastReprint` honored only with original.

---

### Task 1: WeChat draft web-settings helper

**Files:**

- Create: `crosspost-runtime/src/wechat-draft-settings.mjs`
- Test: `crosspost-runtime/tests/wechat-draft-settings.test.mjs`

**Interfaces:**

- Consumes: `runtime.fetch(url, init)`.
- Produces: `normalizeWechatDraftSettings(raw)` → `null` or `{ author, original, fastReprint, claimSource }`; `applyWechatDraftSettings(runtime, { title, html, author, digest?, contentSourceUrl?, original, fastReprint, claimSource })` → `Promise<{ appId: string; dataSeq: string }>`.

- [ ] **Step 1: Write failing tests** with fake runtime fetch responding to home page (token regex), draft list JSON, and update POST:
  - Posts `operate_appmsg?...sub=update&type=77&token=...` with all required fields above, `AppMsgId`/`data_seq` from matching item, cover fields copied, `content0` preserved, `claim_source_type0=1`, `digest0=''`, `auto_gen_digest0='0'`.
  - Chooses newest exact-title draft when multiple items.
  - Throws readable error when no token / matching draft missing / response `ret` non-zero.
  - `normalizeWechatDraftSettings`: absent/malformed/array → null; valid object normalized; `original:false` leaves copyright fields 0.
- [ ] **Step 2: Run `node --test crosspost-runtime/tests/wechat-draft-settings.test.mjs` and confirm failure.**
- [ ] **Step 3: Implement** helper: token from `https://mp.weixin.qq.com/`, GET web draft list, pick newest exact-title `multi_item[0]`, build URLSearchParams form, POST update, validate response.
- [ ] **Step 4: Run helper test to green.**

### Task 2: Wire into WeChat push + config + verification

**Files:**

- Modify: `crosspost-runtime/src/commands/wechat.mjs` (`wechatDraft` reads `readConfig().platformOptions?.weixin`, calls helper after `createDraft`, returns `warning` on failure)
- Modify: `crosspost-runtime/src/commands/publish.mjs` (`runWechatChannel` receives weixin settings from `cfgAll.platformOptions?.weixin`, calls helper after `createDraft`, stores `warning` on `summary.wechat`; Console detail displays warning)
- Modify: `bridge/console/modules/views-detail.mjs` (show wechat warning if present)
- Docs/config: `docs/configuration.md` platformOptions description add `weixin`; `.local/project-state/wechat-auto/config.json` add `weixin: { author:'dos2unix', original:true, fastReprint:true, claimSource:'ai' }`
- Test: extend/new runtime test for `normalizeWechatDraftSettings` config parsing + wiring warning behavior if feasible via exported helper.
- Live verify: create a test draft via real runtime flow, inspect editor visible text equals screenshot (`摘要 0/120`, `文字原创 · 作者: dos2unix · 已开启快捷转载`, `创作来源 含AI生成内容`), then delete test draft; run `npm run check`.

- [ ] **Step 1: Wire call sites + config/docs + warning display.**
- [ ] **Step 2: Run targeted runtime tests, then live verification.**
- [ ] **Step 3: Run `npm run check` and summarize.**
