# rules/ 规则库（阶段1草案）

本目录存放结构化规格数据和官方来源。存储格式（YAML 或 JSON）、JSON Schema、目录拆分方式在阶段3定稿。当前 `catalog.draft.yaml` 只用于验证字段是否够用，**不供产品直接使用**。

## 收录原则

1. 只收录能找到官方原文的规则。二手来源可以作为线索，但只能记为 `status: unverified`。
2. 一条规则只对应一个“考试 + 年度 + 地区 + 批次”范围。地区性规则必须写明 `region`。
3. 规则过期后不能自动沿用。新年度规则没有核实时，界面只能显示“上年度规则，仅供参考”。
4. 每项要求都标层级：`H` 硬性技术规格 / `V` 视觉建议 / `A` 真实性要求（需本人确认） / `P` 官方流程限制。

## 字段草案

```yaml
id: cpa-2022-national           # 唯一，kebab-case
scene: exam                     # exam | civil (办事) | general
name: 注册会计师全国统一考试
aliases: [CPA, 注会]
authority: 中国注册会计师协会
scope:
  year: 2022
  region: national              # national 或省份代码
  batch: null
  applies_to: 首次报名人员
flow: direct_upload             # direct_upload | official_tool | official_app | onsite | receipt
status: verified                # verified | unverified | expired | superseded
valid_from: null
valid_until: null
requirements:                   # 每项: level + 约束
  pixels:   { level: H, exact: [178, 220] }        # 或 min: [295,413] / max / aspect
  bytes:    { level: H, min: 2048, max: 20480 }     # 单位字节；注明 K 按 1024 还是 1000 换算
  format:   { level: H, any_of: [jpeg] }
  dpi:      { level: H, value: 350 }
  alpha:    { level: H, required: true }            # 透明通道
  background: { level: V, any_of: [white] }
  filename: { level: H, pattern: "{id_number}.jpg" }
  composition: { level: V, notes: [露双肩, 露双耳, 露双眉] }
  recency:  { level: A, months: 6 }
  no_retouch: { level: A }
  official_tool: { level: P, name: ..., url: ..., platform: windows }
sources:
  - title: 原文标题
    url: https://...
    publisher: 发布机构
    published: 2022-04-06
    checked: 2026-12-19
    credibility: official       # official | official_regional | secondary
    quote: 原文摘录（只摘录照片条款）
unverified: [未核实事项列表]
notes: 说明
```

## 待定问题

- **KB 的换算**：官方文件几乎都没有说明 1K 是 1000 还是 1024 字节。规则里应同时保存原文写法（如 `"2-20K"`）和换算后的字节数。导出时默认按更严格的方向取值（上限按 1000、下限按 1024），保证两种理解下都能通过。这一点需要在阶段2实测上传系统后确认。
- 社区贡献的提交模板、审核流程和证据（截图）的存放方式，在阶段3设计。
