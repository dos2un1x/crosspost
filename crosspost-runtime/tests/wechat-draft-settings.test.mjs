// 公众号草稿字段补设（web update）单元测试
// dos2un1x / CrossPost · https://github.com/dos2un1x/crosspost
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  normalizeWechatDraftSettings,
  applyWechatDraftSettings,
} from '../src/wechat-draft-settings.mjs'

const HOME = 'https://mp.weixin.qq.com/'
const LIST = 'https://mp.weixin.qq.com/cgi-bin/appmsg'
const UPDATE = 'https://mp.weixin.qq.com/cgi-bin/operate_appmsg'

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-wechat-draft-'))
let configSeq = 0
after(() => fs.rmSync(TMP, { recursive: true, force: true }))

function writeConfig(data) {
  configSeq += 1
  const file = path.join(TMP, `config-${configSeq}.json`)
  fs.writeFileSync(file, JSON.stringify(data))
  process.env.CROSSPOST_CONFIG = file
}

writeConfig({ platformOptions: {} })
process.env.WECHAT_APP_ID = 'test-app-id'
process.env.WECHAT_APP_SECRET = 'test-secret'
const { wechatDraft } = await import('../src/commands/wechat.mjs')
const { runtime } = await import('../src/commands/platforms.mjs')
const { WeixinOfficialAdapter } = await import('@crosspost/core/adapters')

function draftItem(overrides = {}) {
  const mi = {
    title: '测试文章',
    file_id: 100002970,
    cdn_url: 'https://cdn.test/cover.jpg',
    cdn_235_1_url: 'https://cdn.test/235.jpg',
    cdn_1_1_url: 'https://cdn.test/11.jpg',
    cdn_url_back: 'https://cdn.test/back.jpg',
    crop_list: '{"crop_list":[],"crop_list_percent":[]}',
    show_cover_pic: 0,
    ...(overrides.multi || {}),
  }
  return {
    app_id: overrides.app_id ?? 100002973,
    data_seq: overrides.data_seq ?? '4839373791438848006',
    create_time: overrides.create_time ?? '1798041256',
    multi_item: [mi],
  }
}

function makeRuntime({
  token = 'tok-1',
  items = [draftItem()],
  updateReply = { ret: '0', base_resp: { ret: 0 } },
  withHeaderRules = true,
} = {}) {
  const calls = []
  const events = []
  const rules = []
  let ruleSeq = 0
  const runtime = {
    fetch: async (url, init = {}) => {
      const u = String(url)
      calls.push({ url: u, init })
      events.push(`fetch:${u}`)
      if (u === HOME) {
        return new Response(
          token
            ? `<script>window.cgiData = { data: { t: "${token}" } }</script>`
            : '<html>请登录</html>',
          { status: 200 },
        )
      }
      if (u.startsWith(LIST)) {
        return new Response(JSON.stringify({ app_msg_info: { item: items } }), { status: 200 })
      }
      if (u.startsWith(UPDATE)) {
        return new Response(JSON.stringify(updateReply), { status: 200 })
      }
      throw new Error(`unexpected fetch: ${u}`)
    },
  }
  if (withHeaderRules) {
    runtime.headerRules = {
      async add(rule) {
        ruleSeq += 1
        const id = `rule-${ruleSeq}`
        rules.push({ id, rule, removed: false })
        events.push('headerRules.add')
        return id
      },
      async remove(id) {
        const entry = rules.find((r) => r.id === id)
        if (entry) entry.removed = true
        events.push(`headerRules.remove:${id}`)
      },
    }
  }
  return { runtime, calls, events, rules }
}

function updateForm(calls) {
  const call = calls.find((c) => c.url.startsWith(UPDATE))
  assert.ok(call, '应调用 operate_appmsg 更新')
  return { call, params: new URLSearchParams(String(call.init.body)) }
}

test('normalizeWechatDraftSettings：缺省/畸形返回 null，合法配置规范化', () => {
  assert.equal(normalizeWechatDraftSettings(undefined), null)
  assert.equal(normalizeWechatDraftSettings(null), null)
  assert.equal(normalizeWechatDraftSettings([]), null)
  assert.equal(normalizeWechatDraftSettings('ai'), null)
  assert.deepEqual(
    normalizeWechatDraftSettings({
      author: '  dos2unix ',
      original: true,
      fastReprint: true,
      claimSource: 'ai',
      adAutoInsert: true,
      adKeyword: true,
      adComment: true,
    }),
    {
      author: 'dos2unix',
      original: true,
      fastReprint: true,
      claimSource: 'ai',
      adAutoInsert: true,
      adKeyword: true,
      adComment: true,
    },
  )
  assert.deepEqual(normalizeWechatDraftSettings({ original: false, claimSource: 'other' }), {
    author: '',
    original: false,
    fastReprint: false,
    claimSource: '',
    adAutoInsert: false,
    adKeyword: false,
    adComment: true,
  })
  assert.deepEqual(
    normalizeWechatDraftSettings({ adAutoInsert: 'yes', adKeyword: 1, adComment: false }),
    {
      author: '',
      original: false,
      fastReprint: false,
      claimSource: '',
      adAutoInsert: false,
      adKeyword: false,
      adComment: false,
    },
  )
})

test('applyWechatDraftSettings：按标题取最新草稿并写入声明/空摘要/封面字段', async () => {
  const old = draftItem({ app_id: 111, create_time: '100', multi: { file_id: 11 } })
  const fresh = draftItem({ app_id: 222, create_time: '200', multi: { file_id: 22 } })
  const h = makeRuntime({ items: [old, fresh] })

  const out = await applyWechatDraftSettings(h.runtime, {
    title: '测试文章',
    html: '<p>正文</p>',
    author: 'dos2unix',
    original: true,
    fastReprint: true,
    claimSource: 'ai',
  })

  assert.deepEqual(out, { appId: '222', dataSeq: '4839373791438848006' })
  assert.equal(h.calls[0].url, HOME)
  const { call, params } = updateForm(h.calls)
  assert.ok(call.url.includes('/cgi-bin/operate_appmsg?'))
  assert.ok(call.url.includes('sub=update'))
  assert.ok(call.url.includes('type=77'))
  assert.ok(call.url.includes('token=tok-1'))
  assert.equal(params.get('AppMsgId'), '222')
  assert.equal(params.get('data_seq'), '4839373791438848006')
  assert.equal(params.get('title0'), '测试文章')
  assert.equal(params.get('content0'), '<p>正文</p>')
  assert.equal(params.get('author0'), 'dos2unix')
  assert.equal(params.get('digest0'), '')
  assert.equal(params.get('auto_gen_digest0'), '0')
  assert.equal(params.get('copyright_type0'), '1')
  assert.equal(params.get('is_original0'), '1')
  assert.equal(params.get('applyori0'), '1')
  assert.equal(params.get('is_cartoon_copyright0'), '0')
  assert.equal(params.get('allow_fast_reprint0'), '1')
  assert.equal(params.get('allow_reprint0'), '0')
  assert.equal(params.get('allow_reprint_modify0'), '0')
  assert.equal(params.get('claim_source_type0'), '1')
  assert.equal(params.get('is_user_no_claim_source0'), '0')
  assert.equal(params.get('fileid0'), '22')
  assert.equal(params.get('cdn_url0'), 'https://cdn.test/cover.jpg')
  assert.equal(params.get('cdn_235_1_url0'), 'https://cdn.test/235.jpg')
  assert.equal(params.get('cdn_1_1_url0'), 'https://cdn.test/11.jpg')
  assert.equal(params.get('cdn_url_back0'), 'https://cdn.test/back.jpg')
  assert.equal(params.get('crop_list0'), '{"crop_list":[],"crop_list_percent":[]}')
  assert.equal(params.get('need_open_comment0'), '1')
  assert.equal(params.get('only_fans_can_comment0'), '0')
})

test('applyWechatDraftSettings：写入广告设置（智能插入/关键词/留言区）', async () => {
  const h = makeRuntime()
  await applyWechatDraftSettings(h.runtime, {
    title: '测试文章',
    html: '<p>正文</p>',
    author: 'dos2unix',
    original: true,
    fastReprint: true,
    claimSource: 'ai',
    adAutoInsert: true,
    adKeyword: true,
    adComment: true,
  })
  const { params } = updateForm(h.calls)
  assert.equal(params.get('insert_ad_mode0'), '2')
  assert.equal(params.get('open_keyword_ad0'), '1')
  assert.equal(params.get('open_comment_ad0'), '1')
})

test('applyWechatDraftSettings：广告设置缺省保持现状，显式关闭写入对应取值', async () => {
  const defaults = makeRuntime()
  await applyWechatDraftSettings(defaults.runtime, {
    title: '测试文章',
    html: '<p>正文</p>',
    author: 'dos2unix',
    original: true,
    fastReprint: true,
    claimSource: 'ai',
  })
  const defaultParams = updateForm(defaults.calls).params
  assert.equal(defaultParams.get('insert_ad_mode0'), '0')
  assert.equal(defaultParams.get('open_keyword_ad0'), '0')
  assert.equal(defaultParams.get('open_comment_ad0'), '1')

  const off = makeRuntime()
  await applyWechatDraftSettings(off.runtime, {
    title: '测试文章',
    html: '<p>正文</p>',
    author: 'dos2unix',
    original: true,
    fastReprint: true,
    claimSource: 'ai',
    adAutoInsert: false,
    adKeyword: false,
    adComment: false,
  })
  const offParams = updateForm(off.calls).params
  assert.equal(offParams.get('insert_ad_mode0'), '0')
  assert.equal(offParams.get('open_keyword_ad0'), '0')
  assert.equal(offParams.get('open_comment_ad0'), '2')
})

test('applyWechatDraftSettings：original=false 不声明原创，fastReprint 不生效', async () => {
  const h = makeRuntime()
  await applyWechatDraftSettings(h.runtime, {
    title: '测试文章',
    html: '<p>正文</p>',
    author: 'dos2unix',
    original: false,
    fastReprint: true,
    claimSource: '',
  })
  const { params } = updateForm(h.calls)
  assert.equal(params.get('copyright_type0'), '0')
  assert.equal(params.get('is_original0'), '0')
  assert.equal(params.get('applyori0'), '0')
  assert.equal(params.get('allow_fast_reprint0'), '0')
  assert.equal(params.get('claim_source_type0'), '0')
})

test('applyWechatDraftSettings：未登录（无 token）给出可读错误', async () => {
  const h = makeRuntime({ token: '' })
  await assert.rejects(
    applyWechatDraftSettings(h.runtime, {
      title: '测试文章',
      html: '<p>正文</p>',
      author: 'dos2unix',
      original: true,
      fastReprint: true,
      claimSource: 'ai',
    }),
    /未解析到 token|未登录/,
  )
})

test('applyWechatDraftSettings：找不到刚创建的草稿时报错', async () => {
  const h = makeRuntime({ items: [draftItem({ multi: { title: '别的文章' } })] })
  await assert.rejects(
    applyWechatDraftSettings(h.runtime, {
      title: '测试文章',
      html: '<p>正文</p>',
      author: 'dos2unix',
      original: true,
      fastReprint: true,
      claimSource: 'ai',
    }),
    /未找到刚创建的公众号草稿/,
  )
})

test('applyWechatDraftSettings：更新接口 ret 非 0 时报错并带 msg', async () => {
  const h = makeRuntime({ updateReply: { ret: '-1', msg: '保存失败测试' } })
  await assert.rejects(
    applyWechatDraftSettings(h.runtime, {
      title: '测试文章',
      html: '<p>正文</p>',
      author: 'dos2unix',
      original: true,
      fastReprint: true,
      claimSource: 'ai',
    }),
    /保存失败测试/,
  )
})

test('applyWechatDraftSettings：通过 headerRules 注入 Referer/Origin，结束后移除规则', async () => {
  const h = makeRuntime()
  await applyWechatDraftSettings(h.runtime, {
    title: '测试文章',
    html: '<p>正文</p>',
    author: 'dos2unix',
    original: true,
    fastReprint: true,
    claimSource: 'ai',
  })
  assert.equal(h.rules.length, 1)
  assert.deepEqual(h.rules[0].rule, {
    urlFilter: '*://mp.weixin.qq.com/*',
    headers: { Referer: 'https://mp.weixin.qq.com/', Origin: 'https://mp.weixin.qq.com' },
    resourceTypes: ['xmlhttprequest'],
  })
  assert.equal(h.rules[0].removed, true)
  assert.equal(h.events[0], 'headerRules.add')
  assert.equal(h.events.at(-1), 'headerRules.remove:rule-1')
  assert.ok(h.events.indexOf('headerRules.add') < h.events.indexOf(`fetch:${HOME}`))
})

test('applyWechatDraftSettings：失败路径也会移除 header 规则', async () => {
  const h = makeRuntime({ token: '' })
  await assert.rejects(
    applyWechatDraftSettings(h.runtime, {
      title: '测试文章',
      html: '<p>正文</p>',
      author: 'dos2unix',
      original: true,
      fastReprint: true,
      claimSource: 'ai',
    }),
    /token|未登录/,
  )
  assert.equal(h.rules.length, 1)
  assert.equal(h.rules[0].removed, true)
  assert.equal(h.events[0], 'headerRules.add')
  assert.equal(h.events.at(-1), 'headerRules.remove:rule-1')
})

test('applyWechatDraftSettings：运行时没有 headerRules 时也能完成补设', async () => {
  const h = makeRuntime({ withHeaderRules: false })
  const out = await applyWechatDraftSettings(h.runtime, {
    title: '测试文章',
    html: '<p>正文</p>',
    author: 'dos2unix',
    original: true,
    fastReprint: true,
    claimSource: 'ai',
  })
  assert.deepEqual(out, { appId: '100002973', dataSeq: '4839373791438848006' })
  const { params } = updateForm(h.calls)
  assert.equal(params.get('claim_source_type0'), '1')
})

async function withWechatDraftStubs(fn) {
  const proto = WeixinOfficialAdapter.prototype
  const originals = {
    init: proto.init,
    uploadImage: proto.uploadImage,
    uploadThumb: proto.uploadThumb,
    createDraft: proto.createDraft,
  }
  const created = []
  proto.init = async () => {}
  proto.uploadImage = async () => 'img-1'
  proto.uploadThumb = async () => 'thumb-1'
  proto.createDraft = async function (input) {
    created.push(input)
    return { media_id: 'media-1' }
  }
  try {
    return await fn(created)
  } finally {
    Object.assign(proto, originals)
  }
}

async function runWechatDraftWithFetch(article, fakeRuntime, settings) {
  writeConfig({ platformOptions: settings ? { weixin: settings } : {} })
  const originalFetch = runtime.fetch
  runtime.fetch = fakeRuntime.fetch
  try {
    return await withWechatDraftStubs(async (created) => {
      const result = await wechatDraft({ article })
      return { result, created }
    })
  } finally {
    runtime.fetch = originalFetch
  }
}

test('wechatDraft：请求 author 优先并同时传给官方建稿与网页补设', async () => {
  const settingsList = [
    { original: true, fastReprint: true, claimSource: 'ai' },
    { author: 'dos2unix', original: true, fastReprint: true, claimSource: 'ai' },
  ]
  for (const settings of settingsList) {
    const fake = makeRuntime()
    const { result, created } = await runWechatDraftWithFetch(
      {
        title: '测试文章',
        markdown: '正文',
        thumb: '/tmp/cover.png',
        author: 'RequestAuthor',
      },
      fake.runtime,
      settings,
    )
    assert.equal(result.ok, true, JSON.stringify(result))
    assert.equal(result.warning, undefined)
    assert.equal(created.length, 1)
    assert.equal(created[0].author, 'RequestAuthor')
    const { params } = updateForm(fake.calls)
    assert.equal(params.get('author0'), 'RequestAuthor')
  }
})

test('wechatDraft：把平台配置里的广告设置传给网页补设', async () => {
  const fake = makeRuntime()
  const { result } = await runWechatDraftWithFetch(
    { title: '测试文章', markdown: '正文', thumb: '/tmp/cover.png' },
    fake.runtime,
    {
      author: 'dos2unix',
      original: true,
      fastReprint: true,
      claimSource: 'ai',
      adAutoInsert: true,
      adKeyword: true,
      adComment: true,
    },
  )
  assert.equal(result.ok, true, JSON.stringify(result))
  const { params } = updateForm(fake.calls)
  assert.equal(params.get('insert_ad_mode0'), '2')
  assert.equal(params.get('open_keyword_ad0'), '1')
  assert.equal(params.get('open_comment_ad0'), '1')
})

test('wechatDraft：补设失败时草稿仍成功并返回 warning', async () => {
  const fake = makeRuntime({ updateReply: { ret: '-1', msg: '保存失败测试' } })
  const { result, created } = await runWechatDraftWithFetch(
    { title: '测试文章', markdown: '正文', thumb: '/tmp/cover.png' },
    fake.runtime,
    { author: 'dos2unix', original: true, fastReprint: true, claimSource: 'ai' },
  )
  assert.equal(result.ok, true)
  assert.equal(result.mediaId, 'media-1')
  assert.match(result.warning, /保存失败测试/)
  assert.equal(created.length, 1)
})
