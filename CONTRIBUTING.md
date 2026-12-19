# 贡献指南（CONTRIBUTING）

感谢你为 **改个照（GaiGeZhao）** 补充和校对考试/政务证件照规则与实用指南！在提交 Pull Request 前，请先阅读以下规范。

---

## 一、新增或更新考试规则（`rules/data/<id>.json`）

每条规则对应一个独立的 JSON 文件，放置在 `rules/data/` 下，严格受 `rules/schema.json` 约束。新增或调整规则无需修改处理引擎代码。

### 1. 核查与溯源铁律

- **必须附带官方原文 URL**：`sources` 数组中至少包含一条来自主办/招考/政务机构官网的公告链接（`url`），并如实填写：
  - `published`：官方原文发布日期（`YYYY-MM-DD`，未知可为 `null`）；
  - `checked`：贡献者本次核查日期（`YYYY-MM-DD`）；
  - `credibility`：全国性官方文件填 `"official"`，省级/市级官方公告填 `"official_regional"`。
- **严禁虚构或跨区域套用**：禁止凭记忆猜测像素、字节或 DPI 要求；**绝不可将某省/某市的考区公告直接写为 `"national"`（全国通用）**。如各地要求不一致，应在 `scope.region`（如 `CN-SH`、`CN-HL`、`CN-GD-SZ`）与 `scope.region_label`（如 `上海市`）中如实限定适用年份和地区。
- **未确认项如实标注**：官方公告未明确提及的参数不要瞎填；需要提醒考生二次核实的内容可写入 `unverified` 数组。

### 2. 关键字段说明

- `id`：唯一 kebab-case 标识（如 `cpa-2026-national`），**必须与文件名 `<id>.json` 完全一致**，同时作为专题页路径 `/exams/<id>/`。
- `scene`：`exam`（考试报名） / `civil`（政务办事） / `general`（通用证件照）。
- `scope`：包含 `year`、`region`、`region_label`，以及可选 `batch`、`applies_to`。
- `flow`：提交流程类型，务必区分准确：
  - `direct_upload`：报名系统直接上传照片；
  - `official_tool`：必须先下载官方审核/处理工具（常见为 Windows `.exe`）生成加密或校验后照片再上传；
  - `official_app`：需通过指定官方 App/小程序采集；
  - `onsite` / `receipt`：现场采集或需相馆出具照片回执。
- `status`：`verified` / `unverified` / `expired` / `superseded`。
- `requirements`：按四级检查体系配置：
  - `H`（硬性规格）：`pixels`、`bytes`（官方写区间时建议同时给出 `raw`、`min`、`max`，按 `1024` 进制取下限、`1000` 进制取上限）、`format`、`dpi`、`alpha`、`filename`；
  - `V`（视觉/结构要求）：`background`（`white`/`blue`/`red`/`transparent`）、`composition`；
  - `A`（需本人确认）：`recency`、`no_retouch`；
  - `P`（官方流程提示）：`official_tool`、`process_notes`。

---

## 二、新增指南文章（`src/content/guides/*.md`）

指南文章存放在 `src/content/guides/` 目录，文件名使用英文 kebab-case（如 `id-photo-background-tips.md`）。

文章头部必须包含以下 YAML Frontmatter（由 `src/content.config.ts` 校验）：

```markdown
---
title: "文章中文标题"
description: "一句话摘要，用于列表展示与搜索引擎描述"
publishedAt: 2026-12-19
category: "实操指南"
tags: ["标签1", "标签2"]
---
```

写作约定：
- 保持客观、简洁、可操作，聚焦具体报错原因与解决路径；
- 文内涉及具体考试规格时，可直接使用站内相对链接（如 `[CPA 专题页](/exams/cpa-2026-national/)` 或 `[工作台](/tool)`）；
- 严禁在文章内嵌外域图片、外域脚本或跟踪链接（严格 CSP 会拦截加载）。

---

## 三、提交前必跑检查

提交任何规则、文章或代码变更前，请在本地完整运行以下命令并确保全部通过：

```bash
npm run validate:rules && npm test && npm run build
```

如果只希望反馈某条规则已过时或有新公告，也可以直接在 GitHub Issues 使用「考试/证件照规则更新反馈」模板提交线索。
