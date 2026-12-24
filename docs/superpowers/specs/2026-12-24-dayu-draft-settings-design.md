# 大鱼号草稿默认设置（设计）

## 目标

大鱼号推送保存草稿时，自动带上截图红框中的设置：

- 原创声明：已声明（`is_original=1`，账号已开启默认自动声明原创，编辑页会勾选「默认自动声明原创」）
- 作者名称：`深频率`（并勾选「设为默认作者」）
- 横版封面：单封面
- 信息来源：`AI生成`

设置由项目级 `platformOptions.dayu` 控制。

## 非目标

- 不改大鱼号正文渲染、图片上传、首图作为封面的逻辑。
- 不接管发表/提交（仍然只保存草稿）。
- 不做三封面（`covers` 数组）；单封面沿用现有首图 `coverImg`。
- 不改浏览器扩展、Console 或其它平台。

## 已核实事实

- 大鱼号保存草稿接口 `POST https://mp.dayu.com/dashboard/save-draft`
  （表单，`utoken` 同时放表单与请求头）直接接受这些字段：
  - `is_original=1`（配合 `open_award=0`、`open_reproduce=0`）→ `getDraftInfo` 返回
    `is_original: 1`；编辑页显示「当前已声明」「取消声明」，且账号
    `isDefaultOriginal=true`，编辑页「默认自动声明原创」显示已勾选。
  - `source_remark_detail[type]=AI生成` → `getDraftInfo` 返回
    `source_remark_detail: { type: 'AI生成' }`；编辑页「信息来源」选中 AI生成。
  - `author=深频率` → `getDraftInfo` 返回 `author: '深频率'`（现有适配器已发送账号名）。
  - `defaultAuthor=true` → 接口正常接受（对应「设为默认作者」；该复选框是编辑器本地状态，
    `getDraftInfo` 不回传，重新打开编辑页不会显示勾选，但账号默认作者已是深频率）。
  - `use_multi_cover=false` 且 `covers` 为空 → 编辑页横版封面选中「单封面」。
- 当前 `DayuAdapter.publish` 已向 `save-draft` 发送 `title`、`content`、`author`（账号名）、
  `coverImg`（首张上传图）、`article_type: '1'`、`utoken`、`cover_from: 'auto'`。

## 方案

### 配置

项目级 `platformOptions` 下新增 `dayu`：

```json
"platformOptions": {
  "dayu": {
    "original": true,
    "author": "深频率",
    "defaultAuthor": true,
    "singleCover": true,
    "sourceRemark": "AI生成"
  }
}
```

- 未配置 `platformOptions.dayu`（或畸形）：不追加新字段，保持现有行为。
- `original`：布尔，true 时发送 `is_original=1`、`open_award=0`、`open_reproduce=0`。
- `author`：字符串（去首尾空白）；非空时覆盖账号名作为 `author`，否则仍用账号名。
- `defaultAuthor`：布尔，true 时发送 `defaultAuthor=true`。
- `singleCover`：布尔，true 时发送 `use_multi_cover=false`。
- `sourceRemark`：字符串（去首尾空白）；非空时发送 `source_remark_detail[type]`。

### 适配器

在 `DayuAdapter.publish` 里读取 `options.platformOptions`，规范化后构造 `save-draft` 表单字段；
其余正文、图片上传、封面首图、草稿链接与错误处理不变。新逻辑放独立的纯函数/小 helper，
便于单测覆盖。

### 验证

- 适配器单测覆盖：完整配置写入所有字段、缺省/畸形配置保持旧行为、`original=false` 不声明、
  空白字符串不覆盖 author/sourceRemark。
- 真实草稿验证：用配置创建测试草稿 → `getDraftInfo` 与编辑页确认四项设置 → 删除测试草稿。
- 更新 `docs/configuration.md` 的 `platformOptions` 说明与示例。
