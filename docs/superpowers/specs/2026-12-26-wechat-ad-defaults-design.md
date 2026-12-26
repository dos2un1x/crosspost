# 公众号推送默认广告设置（设计）

## 目标

公众号推送创建草稿并补设字段时，把草稿的广告设置从平台默认状态
（不开启文中广告；不展示关键词广告；展示留言区广告）调整为：

- 文中广告：智能插入（最多可插入条数由平台按文章长度计算，通常为 2 条）
- 关键词广告：展示
- 留言区广告：展示

设置由项目级 `platformOptions.weixin` 控制，与作者/原创/快捷转载/创作来源同一套补设通道。

## 非目标

- 不接管发表/群发。
- 不改公众号官方 API 通道或浏览器网页通道 `weixin` 适配器。

## 已核实事实

- 公众号网页草稿保存接口 `operate_appmsg?sub=update&type=77` 的广告字段：
  - `insert_ad_mode0`：`0` 不开启文中广告，`1` 手动插入，`2` 智能插入
  - `open_keyword_ad0`：`0` 不展示关键词广告，`1` 展示
  - `open_comment_ad0`：`1` 展示留言区广告，`2` 不展示（`0`/缺省在编辑器里也按展示显示）
- 「智能插入，最多可插入2条广告」的条数不是独立字段，由编辑器按文章长度与段落结构
  计算可插入位数量；写入 `insert_ad_mode0=2` 即开启智能插入。
- 实测补设上述三个字段后，草稿网页数据为 `insert_ad_mode=2`、`open_keyword_ad=1`、
  `open_comment_ad=1`，`operate_appmsg` 返回 `ret=0`。

## 方案

### 配置

`platformOptions.weixin` 新增三个布尔项：

```json
"weixin": {
  "author": "dos2unix",
  "original": true,
  "fastReprint": true,
  "claimSource": "ai",
  "adAutoInsert": true,
  "adKeyword": true,
  "adComment": true
}
```

- `adAutoInsert`：`true` = 智能插入文中广告；缺省/其他 = 不开启。
- `adKeyword`：`true` = 展示关键词广告；缺省/其他 = 不展示。
- `adComment`：缺省/其他 = 展示留言区广告；仅显式 `false` = 不展示。
- 缺省取值与改造前平台默认显示一致，未配置广告字段的旧配置行为不变。

### 运行时补设

`wechat-draft-settings.mjs` 的 `applyWechatDraftSettings` 在原有表单上追加：

- `insert_ad_mode0` ← `adAutoInsert === true ? '2' : '0'`
- `open_keyword_ad0` ← `adKeyword === true ? '1' : '0'`
- `open_comment_ad0` ← `adComment === false ? '2' : '1'`

`commands/wechat.mjs`（CLI/MCP `wechatDraft`）与 `commands/publish.mjs`（自动推送
`runWechatChannel`）把规范化后的广告字段一并传给 `applyWechatDraftSettings`。
