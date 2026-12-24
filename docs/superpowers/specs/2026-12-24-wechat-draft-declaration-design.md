# 公众号推送草稿字段补设（设计）

## 目标

公众号推送创建草稿后，自动把草稿设置为截图所示状态：

- 摘要保持为空（0/120，不自动抓正文开头）
- 原创：文字原创 · 作者: dos2unix · 已开启快捷转载
- 创作来源：含AI生成内容

设置由项目级 `platformOptions.weixin` 控制。

## 非目标

- 不改公众号官方 API 通道的正文渲染、图片上传、封面生成流程。
- 不接管发表/群发（仍然恒草稿）。
- 不改变浏览器网页通道 `weixin` 适配器。

## 已核实事实

- 公众号推送走官方 API `draft/add`（`WeixinOfficialAdapter.createDraft`），官方接口不支持
  原创声明/创作来源字段；且 `digest` 为空/null 时平台会自动取正文开头填摘要。
- 浏览器已登录 mp.weixin.qq.com 时，官方 API 建好草稿后，用网页保存接口
  `POST /cgi-bin/operate_appmsg?t=ajax-response&sub=update&type=77&token=...` 补设字段可行：
  - `copyright_type0=1`、`is_cartoon_copyright0=0` → 文字原创
  - `author0=dos2unix` → 作者
  - `allow_fast_reprint0=1` → 已开启快捷转载
  - `claim_source_type0=1`、`is_user_no_claim_source0=0` → 创作来源「含AI生成内容」
  - `digest0=''`、`auto_gen_digest0=0` → 摘要保持为空
  - 表单必须带上原草稿封面字段（`fileid0`、`cdn_url0`、`cdn_235_1_url0`、
    `cdn_1_1_url0`、`cdn_url_back0`、`crop_list0`）与 `content0`，否则封面/正文会被清掉。
- 网页草稿列表接口
  `GET /cgi-bin/appmsg?begin=0&count=10&type=77&action=list_card&token=...&f=json&ajax=1`
  返回 `app_msg_info.item[]`：`app_id`、`data_seq`、`multi_item[0].title/author/digest/...`
  及上述封面字段；按标题（最新创建时间）匹配刚由官方 API 创建的草稿。
- 网页草稿数据里 `claim_source` 会显示为 `{claim_source:'含AI生成内容',claim_source_type:1}`，
  编辑器可见文本为「文字原创 · 作者: dos2unix · 已开启快捷转载」「创作来源：含AI生成内容」。

## 方案

### 配置

在项目级 `platformOptions` 下新增 `weixin` 项（写入 `wechat-auto` 项目配置）：

```json
"platformOptions": {
  "weixin": {
    "author": "dos2unix",
    "original": true,
    "fastReprint": true,
    "claimSource": "ai"
  }
}
```

- 未配置 `platformOptions.weixin`：不执行补设，保持现有行为。
- `original` / `fastReprint`：布尔，分别控制原创声明（文字原创）与快捷转载。
- `claimSource`：`"ai"` → 创作来源「含AI生成内容」；缺省/其他值不声明。
- `author`：作者名（同时用于原创作者显示）。
- `digest` 固定留空（补设接口传 `digest0=''`、`auto_gen_digest0=0`）。

### 运行时补设

新增运行时模块（不在核心适配器子模块内）：

- 通过 `runtime.fetch`（浏览器代理扩展，带 mp.weixin.qq.com cookie）：
  1. GET `https://mp.weixin.qq.com/` 取会话 `token`（与网页适配器同款正则）。
  2. GET 网页草稿列表，按标题精确匹配取最新一项，得到 `app_id`、`data_seq`、封面字段。
  3. POST `operate_appmsg?sub=update&type=77&token=...`：带上原草稿的 `title0`、
     `content0`、封面字段、评论设置，以及配置驱动的原创/作者/快捷转载/创作来源/空摘要字段。
  4. 校验回包 `ret`/`base_resp.ret` 为 0；失败抛出可读错误。
- 调用点：
  - `runWechatChannel`（自动推送 / Console 重推）：官方 API `createDraft` 成功后补设；
    补设失败时草稿仍算成功，把 warning 带在 `summary.wechat.warning` 并在 Console 详情显示。
  - `wechatDraft`（CLI/MCP）：同样补设；失败时返回草稿成功 + warning 字段。
- 官方 API 与补设的草稿内容使用同一份 `title`/`html`；补设完成后草稿内容/封面保持一致。

## 考虑过的其他方案

- 只用官方 API：不支持原创/创作来源，且摘要会被自动生成，不可行。
- 改用网页通道 `WeixinAdapter` 整篇建草稿：需重做封面素材上传与正文渲染，且失去官方 API 可靠性，
  未采用；改为官方 API 建稿后网页补设字段。
