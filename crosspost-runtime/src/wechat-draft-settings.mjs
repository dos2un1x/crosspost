/**
 * 公众号草稿字段补设（网页后台通道）
 *
 * 官方 API `draft/add` 不支持原创声明/创作来源，且摘要为空时平台会自动抓正文开头，
 * 也没有文中广告/关键词广告/留言区广告的设置。这里在官方 API 建好草稿后，用已登录的
 * mp.weixin.qq.com 网页会话补一次保存：按标题找到刚建的草稿（网页草稿列表接口给
 * app_id/data_seq/封面字段），再 POST `/cgi-bin/operate_appmsg?sub=update&type=77`，
 * 写入原创、快捷转载、作者、创作来源、空摘要与广告设置。
 *
 * 补设必须带上原草稿的正文与封面字段，否则网页保存会把封面/正文清掉。
 */
// dos2un1x / CrossPost · https://github.com/dos2un1x/crosspost

const MP_ORIGIN = 'https://mp.weixin.qq.com'
const HOME_URL = `${MP_ORIGIN}/`
const LIST_URL = `${MP_ORIGIN}/cgi-bin/appmsg`
const UPDATE_URL = `${MP_ORIGIN}/cgi-bin/operate_appmsg`

/** 首页脚本里 cgiData 的 token（与网页适配器同款正则） */
const TOKEN_IN_PAGE = /data:\s*\{[\s\S]*?t:\s*["']([^"']+)["']/

const CLAIM_SOURCE_TYPES = { ai: 1 }

/**
 * 规范化 `platformOptions.weixin`：缺省/畸形返回 null；否则返回统一形状。
 * 广告字段缺省时保持平台现状（不开启智能插入/关键词广告，展示留言区广告）。
 * @param {unknown} raw
 * @returns {{author:string, original:boolean, fastReprint:boolean, claimSource:string,
 *   adAutoInsert:boolean, adKeyword:boolean, adComment:boolean} | null}
 */
export function normalizeWechatDraftSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw
  const author =
    typeof record.author === 'string' && record.author.trim() ? record.author.trim() : ''
  const original = record.original === true
  const fastReprint = record.fastReprint === true
  const claimSource =
    typeof record.claimSource === 'string' &&
    Object.prototype.hasOwnProperty.call(CLAIM_SOURCE_TYPES, record.claimSource.trim())
      ? record.claimSource.trim()
      : ''
  const adAutoInsert = record.adAutoInsert === true
  const adKeyword = record.adKeyword === true
  const adComment = record.adComment !== false
  return { author, original, fastReprint, claimSource, adAutoInsert, adKeyword, adComment }
}

function describeError(error) {
  return error instanceof Error ? error.message : String(error)
}

async function fetchText(runtime, url, init, context) {
  const response = await runtime.fetch(url, init)
  if (!response.ok) {
    throw new Error(`${context}失败：HTTP ${response.status}`)
  }
  return response.text()
}

async function fetchJson(runtime, url, init, context) {
  const text = await fetchText(runtime, url, init, context)
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`${context}失败：接口没有返回 JSON（${text.slice(0, 120)}）`)
  }
}

/** 取已登录公众号后台的 token；取不到说明浏览器未登录或页面结构变化 */
async function getWechatWebToken(runtime) {
  const html = await fetchText(
    runtime,
    HOME_URL,
    { method: 'GET', credentials: 'include' },
    '读取公众号后台首页',
  )
  const matched = TOKEN_IN_PAGE.exec(html)
  const token = matched ? matched[1] : ''
  if (!token) {
    throw new Error('没有从公众号后台页面解析到 token（浏览器可能未登录公众号后台）')
  }
  return token
}

/** 在网页草稿列表里按标题找最新创建的草稿 */
async function findDraftByTitle(runtime, token, title) {
  const query = new URLSearchParams({
    begin: '0',
    count: '10',
    type: '77',
    action: 'list_card',
    token,
    lang: 'zh_CN',
    f: 'json',
    ajax: '1',
  })
  const payload = await fetchJson(
    runtime,
    `${LIST_URL}?${query.toString()}`,
    { method: 'GET', credentials: 'include' },
    '读取公众号草稿列表',
  )
  const items = Array.isArray(payload?.app_msg_info?.item) ? payload.app_msg_info.item : []
  let matched = null
  let matchedTime = -Infinity
  for (const item of items) {
    const multi = Array.isArray(item?.multi_item) ? item.multi_item : []
    const article = multi[0]
    if (!article || article.title !== title) continue
    const created = Number(item.create_time ?? 0) || 0
    if (!matched || created > matchedTime) {
      matched = { item, article }
      matchedTime = created
    }
  }
  if (!matched) {
    throw new Error(`未找到刚创建的公众号草稿：${title}`)
  }
  return matched
}

/** 公众号网页接口校验 Referer/Origin；经由运行时 headerRules 注入（纯代理下由扩展 DNR 处理） */
async function withMpHeaders(runtime, fn) {
  const injector = runtime.headerRules
  if (!injector) return fn()
  const id = await injector.add({
    urlFilter: '*://mp.weixin.qq.com/*',
    headers: { Referer: 'https://mp.weixin.qq.com/', Origin: 'https://mp.weixin.qq.com' },
    resourceTypes: ['xmlhttprequest'],
  })
  try {
    return await fn()
  } finally {
    try {
      await injector.remove(id)
    } catch {
      /* 撤销失败不影响结果 */
    }
  }
}

function coverField(value) {
  if (value === undefined || value === null) return ''
  return typeof value === 'string' ? value : JSON.stringify(value)
}

/**
 * 用网页会话补设刚创建的公众号草稿。
 *
 * @param {{ fetch: (url: string, init?: RequestInit) => Promise<Response> }} runtime
 * @param {{ title: string, html: string, author?: string, digest?: string,
 *   contentSourceUrl?: string, original?: boolean, fastReprint?: boolean, claimSource?: string,
 *   adAutoInsert?: boolean, adKeyword?: boolean, adComment?: boolean }} options
 * @returns {Promise<{appId: string, dataSeq: string}>}
 */
export async function applyWechatDraftSettings(runtime, options) {
  return withMpHeaders(runtime, async () => {
    const title = String(options.title ?? '')
    const html = String(options.html ?? '')
    const token = await getWechatWebToken(runtime)
    const { item, article } = await findDraftByTitle(runtime, token, title)

    const original = options.original === true
    const fastReprint = original && options.fastReprint === true
    const claimSourceType = CLAIM_SOURCE_TYPES[options.claimSource] || 0
    const digest = typeof options.digest === 'string' ? options.digest : ''

    const form = new URLSearchParams()
    const set = (key, value) =>
      form.set(key, value === undefined || value === null ? '' : String(value))
    set('token', token)
    set('lang', 'zh_CN')
    set('f', 'json')
    set('ajax', '1')
    set('random', String(Math.random()))
    set('AppMsgId', item.app_id)
    set('count', '1')
    set('data_seq', item.data_seq)
    set('operate_from', 'Chrome')
    set('isnew', '0')

    set('title0', article.title ?? title)
    set('digest0', digest)
    set('auto_gen_digest0', digest ? '1' : '0')
    set('author0', options.author ?? '')
    set('content0', html)
    set('sourceurl0', options.contentSourceUrl ?? '')
    set('need_open_comment0', '1')
    set('only_fans_can_comment0', '0')
    set('show_cover_pic0', article.show_cover_pic ?? 0)

    // 广告设置：insert_ad_mode 0=不开启 1=手动插入 2=智能插入（最多条数由平台按文章长度计算）；
    // open_keyword_ad 0/1；open_comment_ad 1=展示 2=不展示（0/缺省在编辑器里也按展示显示）
    set('insert_ad_mode0', options.adAutoInsert === true ? '2' : '0')
    set('open_keyword_ad0', options.adKeyword === true ? '1' : '0')
    set('open_comment_ad0', options.adComment === false ? '2' : '1')

    set('copyright_type0', original ? '1' : '0')
    set('is_original0', original ? '1' : '0')
    set('applyori0', original ? '1' : '0')
    set('is_cartoon_copyright0', '0')
    set('allow_fast_reprint0', fastReprint ? '1' : '0')
    set('allow_reprint0', '0')
    set('allow_reprint_modify0', '0')
    set('original_article_type0', '')
    set('ori_white_list0', '')
    set('platform0', '')
    set('reprint_confirm0', '1')

    set('claim_source_type0', claimSourceType)
    set('is_user_no_claim_source0', '0')

    set('fileid0', article.file_id ?? '')
    set('cdn_url0', article.cdn_url ?? '')
    set('cdn_235_1_url0', article.cdn_235_1_url ?? '')
    set('cdn_1_1_url0', article.cdn_1_1_url ?? '')
    set('cdn_url_back0', article.cdn_url_back ?? '')
    set('crop_list0', coverField(article.crop_list))

    const updateQuery = new URLSearchParams({
      t: 'ajax-response',
      sub: 'update',
      type: '77',
      token,
      lang: 'zh_CN',
    })
    let payload
    try {
      const text = await fetchText(
        runtime,
        `${UPDATE_URL}?${updateQuery.toString()}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          body: form.toString(),
        },
        '补设公众号草稿字段',
      )
      payload = JSON.parse(text)
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error(`补设公众号草稿字段失败：接口没有返回 JSON`)
      }
      throw new Error(describeError(error))
    }

    const topRet = Number(payload?.ret ?? NaN)
    const baseRet = Number(payload?.base_resp?.ret ?? 0)
    if (!(topRet === 0 && baseRet === 0)) {
      const reason =
        payload?.msg || payload?.base_resp?.err_msg || JSON.stringify(payload).slice(0, 200)
      throw new Error(`补设公众号草稿字段失败：${reason}`)
    }

    return { appId: String(item.app_id ?? ''), dataSeq: String(item.data_seq ?? '') }
  })
}
