# 什么值得买草稿默认话题与创作声明（设计）

## 目标

推送什么值得买草稿时，自动带上固定 5 个话题（AI、AI新鲜事、AI替我打工、AI工具、AI文本创作），
并按截图填好创作声明：是否存在利益相关性 = 否，作者提示含AI生成内容 = 是。两者均由配置控制。

## 非目标

- 不让其他平台复用 smzdm 的字段语义；`platformOptions` 只是按平台 id 放配置的通用容器。
- 不支持按文章动态选话题；本期每篇使用同一组配置。
- 不改变什么值得买“只存草稿”的行为。

## 约束与已核实事实

- 保存接口：`POST https://post.smzdm.com/api/editor/article/submit`，表单 urlencoded。
- 官方话题走 `topic_list`（数组，项为编辑器搜索接口返回的话题行，含 `topic_id`），不是 `custom_topics`
  （后者只存 `topic_id == -1` 的自建话题，逗号拼接）。
- 话题搜索接口：`POST https://post.smzdm.com/api/editor/topics/search`，urlencoded，
  `article_id` / `editor_from=long_article` / `keyword`，返回 `data.rows`（含 `article_title`、`topic_id`）。
- 编辑器自动保存用 qs 默认格式序列化，即 `topic_list[0][topic_id]=...` 形式。
- 创作声明：`create_state_type` = 是否存在利益相关性，`ai_state_type` = 作者提示含AI生成内容；
  取值 1=是、2=否、3=暂不表态。
- 5 个话题的官方 topic_id：AI=632704、AI新鲜事=2210776、AI替我打工=509014、AI工具=660570、
  AI文本创作=2209682。
- 平台上限 5 个话题；编辑器列表页保存 `platforms.default` 时会整块替换项目配置里的 `platforms` 对象。

## 方案

### 配置

新增项目级白名单键 `platformOptions`：

```json
"platformOptions": {
  "smzdm": {
    "topics": ["AI", "AI新鲜事", "AI替我打工", "AI工具", "AI文本创作"],
    "interestRelated": false,
    "aiGenerated": true
  }
}
```

- 缺省 / 不配：不加话题，两项声明维持 `3`（暂不表态），与现状一致。
- `interestRelated`：`false → 2`（否），`true → 1`（是），缺省 → `3`。
- `aiGenerated`：`true → 1`（是），`false → 2`（否），缺省 → `3`。
- 话题按名字匹配，最多取 5 个；空串/非字符串丢弃。

### 发布链路

- `syncArticle` 从 `readConfig().platformOptions?.[platformId]` 取该平台配置，经 `PublishOptions.platformOptions` 传给适配器。
- `SmzdmAdapter`：
  - 用配置的话题名逐个请求话题搜索接口，取 `article_title` 精确匹配的行作为 `topic_list` 项。
  - 找不到的名字记 warning 并跳过，不阻断草稿保存；结果里带 `message` 提示缺失话题。
  - 把 `topic_list` 按 qs 默认嵌套格式写进保存表单（`topic_list[0][topic_id]` 等）。
  - 按配置填 `create_state_type` / `ai_state_type`。
- 项目配置 `wechat-auto` 写入上述实际值，推一篇草稿验证话题与声明生效。

## 考虑过的其他方案

- 配置直接写 topic_id：省搜索请求，但可读性差、话题重建即失效，未采用。
- 把配置放进 `platforms.smzdm`：与设置页保存 `platforms.default` 的整块覆盖冲突，未采用。
