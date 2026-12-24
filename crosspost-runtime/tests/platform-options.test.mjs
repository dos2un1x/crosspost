// platformOptions 从配置到适配器的传递契约：syncArticle 按平台 id 转发 config.platformOptions[id]
// dos2un1x / CrossPost · https://github.com/dos2un1x/crosspost
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-platform-options-'))
process.env.CROSSPOST_CONFIG = path.join(TMP, 'config.json')
process.env.CROSSPOST_ARTICLES_DIR = path.join(TMP, 'articles')
process.env.CROSSPOST_DRAFTS_DIR = path.join(TMP, 'drafts')
const SMZDM_OPTIONS = { topics: ['AI'], interestRelated: false, aiGenerated: true }
fs.writeFileSync(
  process.env.CROSSPOST_CONFIG,
  JSON.stringify({
    platforms: { default: [] },
    platformOptions: { __probe__: SMZDM_OPTIONS },
  }),
)

const { syncArticle, runPublishArticle } = await import('../src/commands/publish.mjs')
const { ADAPTER_CLASSES } = await import('../src/commands/platforms.mjs')

test('syncArticle 把 platformOptions[平台 id] 传给适配器 publish，并带 draftOnly', async () => {
  const seen = []
  ADAPTER_CLASSES.__probe__ = class {
    async init() {}
    async publish(article, options) {
      seen.push({ article, options })
      return { platform: '__probe__', success: true, postId: 'p-1', timestamp: Date.now() }
    }
  }
  try {
    const r = await syncArticle({
      platforms: ['__probe__'],
      article: { title: '标题', markdown: '', html: '<p>正文</p>' },
    })
    assert.equal(r[0].success, true)
    assert.equal(seen.length, 1)
    assert.equal(seen[0].options.draftOnly, true)
    assert.deepEqual(seen[0].options.platformOptions, SMZDM_OPTIONS)
  } finally {
    delete ADAPTER_CLASSES.__probe__
    fs.rmSync(TMP, { recursive: true, force: true })
  }
})

test('主推送链路把平台 message（如话题被跳过）写进记录 summary', async () => {
  const MESSAGE = '未找到话题：AI工具'
  ADAPTER_CLASSES.__probe__ = class {
    meta = { id: '__probe__', name: 'Probe', icon: '', homepage: '', capabilities: [] }
    async init() {}
    async checkAuth() {
      return { isAuthenticated: true, username: 'probe' }
    }
    async publish() {
      return {
        platform: '__probe__',
        success: true,
        postId: 'p-2',
        postUrl: 'https://example.test/p-2',
        message: MESSAGE,
        timestamp: Date.now(),
      }
    }
  }
  try {
    const draftDir = process.env.CROSSPOST_DRAFTS_DIR
    fs.mkdirSync(draftDir, { recursive: true })
    const file = path.join(draftDir, '2026-12-23-probe-message.md')
    fs.writeFileSync(file, '---\ntitle: 测试标题\nscore: 90\n---\n\n正文内容\n\n第二段。\n')
    const r = await runPublishArticle({
      file,
      dryRun: false,
      wechat: false,
      platforms: ['__probe__'],
      allowDouyin: true,
      manual: true,
      notify: false,
    })
    assert.equal(r.error, undefined, JSON.stringify(r.error))
    assert.equal(r.platforms.__probe__.status, 'ok')
    assert.equal(r.platforms.__probe__.message, MESSAGE)
  } finally {
    delete ADAPTER_CLASSES.__probe__
  }
})
