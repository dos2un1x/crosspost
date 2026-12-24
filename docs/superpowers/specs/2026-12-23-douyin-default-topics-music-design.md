# 抖音图文草稿默认话题与收藏音乐（设计）

## 目标

抖音图文推送草稿时，自动带上配置的话题（默认 `#AI`），并使用收藏列表里的指定音乐
（默认「自带流量的音乐」）。两者都由 `platformOptions.douyin` 配置控制。

## 非目标

- 不改抖音适配器现有的草稿/图片上传主流程。
- 不自动从正文提取话题；本期每篇使用同一组配置话题。
- 不改变 `platformOptions` 的通用配置容器设计（上期已加入项目级白名单）。

## 已核实事实

- 抖音图文草稿接口：`POST https://creator.douyin.com/web/api/media/aweme/draft`（当前适配器用
  `?aid=1128`），请求体 `{ item: { common: { draft: {...} }, cover: {} } }`。
- 话题写入 `common.draft.text_extra`：JSON 字符串数组，每项字段
  `hashtag_id`、`hashtag_name`、`type: 1`、`start`、`end`、`caption_start`、`caption_end`。
  编辑器按 `c$(topics, title.trim(), true)` 计算偏移：标题按 code point 长度 `L`，首个话题
  `start=L+1`、`end=L+1+len+1`，后续顺延；`caption_start/caption_end` 从 0 起累加 `len+1`。
  最多 5 个话题。
- 话题搜索接口：`GET https://creator.douyin.com/aweme/v1/search/challengesug/?source=challenge_create&aid=2906&keyword=<名字>`，
  回包 `sug_list`，每项含 `cid`（hashtag_id）、`cha_name`（hashtag_name）；#AI 的 `cid` 为
  `1582049556616206`。
- 收藏音乐列表接口：`GET https://creator.douyin.com/web/api/media/music/list?cursor=0&category_id=1&type=fav&count=20`，
  回包 `songs`（`music_id`、`music_name`、`music_author`、`duration`、`cover_url`、`play_url`）及
  `cursor`、`has_more`；当前收藏里「自带流量的音乐」（作者 🌈越努力，越幸运，27 秒，
  `music_id=7655518923810474790`）。
- 草稿音乐字段写在 `common.draft`：`music_id`、`music_end_time`（= 1000 × duration）、
  `music_author`、`music_name`、`cover_url`、`play_url`，以及相同内容的 `music_info` 对象。
- 这两个接口都可经现有页面通道 `executeInDouyinTab`（页面上下文 GET）调用。

## 方案

### 配置

扩展 `platformOptions` 的 `douyin` 项：

```json
"platformOptions": {
  "douyin": {
    "topics": ["AI"],
    "music": "自带流量的音乐"
  }
}
```

- `topics`：话题名数组，trim、去空、去重、最多取 5 个；缺省/畸形按空处理。
- `music`：收藏音乐名，非空字符串；缺省/畸形则不设置音乐。
- 实际值写进 `wechat-auto` 项目配置。

### 适配器行为

- 发布草稿前解析配置：
  - 话题：逐个取精确匹配 `cha_name === 名字` 的 `sug_list` 项，构造 `text_extra` 数组；
    找不到记 warning 跳过。
  - 音乐：分页查询收藏列表直到 `music_name === 名字`；找不到记 warning 跳过。
  - 两种解析失败都绝不阻断草稿保存，提示并入 `SyncResult.message`。
- 把解析结果写入现有草稿 body：
  - `draft.text_extra` 从 `'[]'` 改为序列化后的话题数组（无话题仍为 `'[]'`）。
  - 有音乐时写入上述 6 个字段 + `music_info`；无音乐时不带这些字段（保持现状）。
- 无 `platformOptions.douyin` 时行为与现在完全一致。

## 考虑过的其他方案

- 直接写死 #AI 与音乐 id：不能通过配置调整，未采用。
- 配置写 topic_id / music_id：更少请求，但可读性差且平台重建 id 即失效；采用按名字解析。
- 音乐取收藏第一首：收藏新增后默认选择会漂移；采用按名字精确匹配。
