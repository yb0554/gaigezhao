# 产品与技术架构设计（ARCHITECTURE）

> 状态：阶段 3 决策文档（待确认） ｜ 产品名：**改个照 / GaiGeZhao** ｜ 许可证：**MIT**

## 1. MVP 范围与非目标

### MVP 范围（v0.1）
1. **核心本地处理引擎（纯 TS，无框架依赖）**：魔数真实格式识别、EXIF 方向扶正与元数据清除、超大图安全限幅、禁止低像素静默放大、锁定比例裁剪、纯算法红/白/蓝常规纯色底互换（含背景均匀度检测与容差微调）、像素精确/自适应下限重采样、JPEG 区间二分编码（含低画质预警）与 PNG（含透明通道）编码、JFIF/PNG `pHYs` DPI 写入与二进制回读复检。
2. **规则校验引擎**：按 `H / V / A / P` 四级分层输出逐项检查报告（要求 / 实测值 / 结论 / 官方依据），对导出文件的实际字节做二次复核。
3. **首批官方核实规则库（8–10 个高频场景）**：国考 2027、CPA 2026、法考 2026、税务师 2026、教资 2026、普通话 2026、NCRE、会计初中级、医师资格、北京驾照；另有常用一寸/二寸/小一寸基础规格。
4. **纯静态官网与复用工作台**：首页、考试索引页、独立考试专题页（SEO 静态 HTML）、指南文章区（Markdown 静态集合）、通用与场景复用工作台、零上传自检说明页。
5. **工程质量基线**：规则 JSON Schema 自动校验、核心引擎单元测试（Vitest）、CSP 零外域请求 E2E 审计、GitHub Actions 自动构建并输出构建校验清单。

### 非目标（MVP 明确不做）
- 账号、登录、支付、会员、广告、后台数据库、服务端 API；
- AI 人像抠图/美颜/换装/重绘；
- 替代官方 Windows 审核工具或承诺“包过审”；
- 微信小程序、浏览器扩展、桌面客户端；
- 批量处理（留待 v0.2 视反馈评估）。

---

## 2. 技术栈决策（ADR）

| 层级 | 选型 | 决策理由 | 许可证 |
| --- | --- | --- | --- |
| 站点框架 | **Astro 5 (Static SSG)** | 考试专题页与指南文章 100% 预渲染为纯静态 HTML，SEO 友好、首屏零多余 JS；天然支持 Markdown 文章集合，上线后零运维；产出纯 `dist/` 目录，可无缝部署至 Cloudflare Pages / 腾讯云 EdgeOne / GitHub Pages。 | MIT |
| 交互组件 | **React 19 (Astro Island)** | 仅在交互工作台按需水合；生态最成熟，低成本编码模型生成与维护质量最稳定。 | MIT |
| 样式方案 | **Tailwind CSS v4** | 无运行时样式开销，响应式移动优先开发效率高；全本地构建，不引入外部 CSS/字体 CDN。 | MIT |
| 语言 | **TypeScript (strict)** | 引擎、规则数据与 UI 之间强类型契约，减少后续编码模型集成偏差。 | Apache-2.0 |
| 图像处理 | **原生 Canvas 2D + `createImageBitmap` + 纯 TS 二进制读写** | 阶段 2 实测 0.5–35 ms 完成全部硬需求与纯色换底，0 MB 额外 WASM/AI 体积，无第三方原生依赖风险。 | 浏览器原生 |
| 图标与字体 | **`lucide-react`（SVG 树摇）+ 系统字体栈** | 零外部字体/图标 CDN 请求，严格满足零上传 CSP。 | ISC |
| 测试与校验 | **Vitest + Ajv (JSON Schema) + Playwright（可选 E2E）** | 规则库 CI 强校验；核心算法与二进制回读全自动化测试。 | MIT / Apache-2.0 |

---

## 3. 系统架构与模块边界

```mermaid
flowchart LR
  subgraph Build["构建期（纯静态 SSG）"]
    R["rules/data/*.json"] --> V["Ajv Schema 校验"]
    G["src/content/guides/*.md"] --> A["Astro Static Build"]
    V --> A
    A --> D["dist/ 静态产物"]
  end

  subgraph Browser["用户浏览器（零上传 / connect-src 'none'）"]
    UI["Astro 页面 + React 工作台岛"] --> E["src/core/ 纯 TS 处理引擎"]
    E --> C["Canvas 2D / 二进制 DPI & 魔数"]
    E --> K["src/core/checker.ts 逐项复核器"]
    K --> UI
  end
```

### 目录与职责边界（严禁跨层耦合）

```text
src/
├── core/                      # 【纯 TS 引擎层】严禁 import React/Astro/DOM 业务组件
│   ├── types.ts               # Rule / Spec / ProcessOptions / CheckReport 类型契约
│   ├── binary.ts              # 魔数嗅探、JPEG/PNG 解析、JFIF & pHYs DPI 读写、EXIF 检测
│   ├── decode.ts              # createImageBitmap 方向扶正、超大图安全限幅(<=3000px)
│   ├── bg-replace.ts          # 边界均匀度检测 + BFS 漫水 + 边缘羽化（红/白/蓝）
│   ├── encoder.ts             # 精确尺寸 / 自适应下限分辨率 + JPEG 区间二分 + 画质预警
│   ├── checker.ts             # 对导出字节二次复核，输出 H/V/A/P 分层检查报告
│   └── pipeline.ts            # 串联编排入口（供 UI 或 Web Worker 调用）
├── rules/                     # 【规则加载层】读取校验后的规则 JSON，提供检索与过期状态判断
│   └── index.ts
├── components/                # 【React 交互岛】
│   ├── PhotoStudio.tsx        # 工作台主容器（5 步流程，场景/通用共用）
│   ├── CropViewport.tsx       # 触摸/鼠标拖拽缩放裁剪框 + 构图参考线
│   ├── BgControl.tsx          # 红/白/蓝换底开关 + 容差滑块 + 均匀度提示
│   ├── CheckReport.tsx        # H/V/A/P 逐项检查结果 + 官方来源展示
│   └── ExportPanel.tsx        # 下载按钮 + 文件名模板 + 微信长按保存降级提示
├── pages/                     # 【Astro 静态页面】
│   ├── index.astro            # 官网首页（定位、快捷入口、竞品对比、Star 引导）
│   ├── tool.astro             # 通用模式 & URL 参数分享入口
│   ├── exams/index.astro      # 考试规则索引（搜索/分类筛选）
│   ├── exams/[id].astro       # 独立考试专题页（SEO、官方原文、流程指引、直达处理）
│   ├── guides/index.astro     # 指南文章列表
│   ├── guides/[slug].astro    # 指南文章详情（Markdown 静态渲染）
│   └── privacy.astro          # 零上传原理与用户自检教程
└── content/guides/            # Markdown 文章目录（持续更新引流）
rules/
├── schema.json                # 正式 JSON Schema
└── data/*.json                # 每条考试规则独立文件，新增考试只增 JSON 不改引擎
```

---

## 4. 核心数据契约与算法规则

### 4.1 引擎输入/输出契约（`src/core/types.ts`）

- **输入**：`file: File`、`spec: TargetSpec`（来自规则或用户输入）、`crop: CropRect`、`bgOption?: { enabled: boolean; targetRgb: [number, number, number]; tolerance: number }`、`filenameVars?: Record<string, string>`。
- **输出 (`ProcessResult`)**：
  - `ok: boolean`（全部 `H` 项通过且无致命冲突才为 `true`）；
  - `blob?: Blob`、`filename: string`；
  - `actual: { format, width, height, bytes, dpiX, dpiY, hasAlpha, hasExif, quality? }`（**必须由 `binary.ts` 重读导出 `blob` 得到，禁止信任内存参数**）；
  - `checks: CheckItem[]`（每项含 `id, level: 'H'|'V'|'A'|'P', label, requiredText, actualText, status: 'pass'|'fail'|'warn'|'manual', detail?`）；
  - `conflicts?: ConflictInfo[]`（不可满足时明确指明冲突双方与最接近值）。

### 4.2 关键边界策略
1. **像素策略**：
   - `exact`：严格输出精确像素；若原图小于目标且 `noUpscale=true`，阻断并提示更换高清原图。
   - `min`（如 NCRE `≥144×192`）且带 `minBytes`：从合理画质分辨率（如短边 480px 或原图尺寸，上限 1200px）尝试编码，确保在不填充无用字节的前提下自然落入 `[minBytes, maxBytes]`。
2. **字节换算保守策略**：规则原文写 `"2-20K"` 时，上限按 `20 × 1000 = 20000 B`、下限按 `2 × 1024 = 2048 B` 作为编码目标，确保在 1000 进制与 1024 进制系统中均能通过。
3. **低画质预警**：JPEG 二分收敛后若 `quality < 0.45`，即使字节达标也输出 `V` 级告警（`warn`）提示人像可能模糊。
4. **过期规则降级**：当前日期超过 `valid_until` 或 `status === 'expired'` 时，页面顶部醒目标注“上年度官方规则，仅供参考，请核对最新公告”，不自动伪装为当年有效规则。
5. **B/C 类流程保护**：`flow === 'official_tool'` 时，导出按钮文案明确为“导出预处理源照片（后续需用官方工具审核）”，并展示官方工具下载指引与 Windows 平台说明；`flow === 'onsite' | 'receipt'` 时仅展示官方采集指引，不提供误导性的“一键生成合格照”。

---

## 5. 网站信息架构与 UI/UX 原则

- **视觉风格**：克制、专业、明亮的工具感（纸白底 `#FAFAFA`、卡片纯白 `#FFFFFF`、主色政务/证件蓝 `#1D4ED8`、成功绿 `#15803D`、警告琥珀 `#B45309`、危险红 `#B91C1C`）；无紫色渐变、无炫光动效、无弹窗广告。
- **操作主路径（5 步扁平化，手机单手可操作）**：
  1. **选场景或填规格**（首页搜索框 / 热门考试卡片一键带入，或进通用模式）；
  2. **导入照片**（点击/拖拽/手机相册选择，立即显示真实格式与像素，异常文件当场报错）；
  3. **预览与调整**（锁定目标比例的交互裁剪框 + 可选“红/白/蓝纯色换底”折叠区）；
  4. **逐项检查**（按 `硬性规格 / 视觉建议 / 需本人确认 / 官方流程` 分组展示，带官方来源链接）；
  5. **导出保存**（一键下载 + 文件名自动套用模板；检测到微信/内置浏览器时同步展示“长按图片保存 / 右上角用系统浏览器打开”提示）。
- **内容与社区增长设计**：
  - 每个考试专题页自带结构化 `title / description / JSON-LD`，便于搜索引擎收录；
  - 首页与页脚提供清晰克制的 **GitHub 仓库入口与 Star 按钮**、**“反馈规则更新 / 贡献新考试”链接**（直达 GitHub Issue 模板）；
  - 首页包含基于阶段 2 实测的**客观对比区**（是否开源、是否严格 CSP 零上传、是否无广告/会员、是否有官方原文溯源），不诋毁竞品，只陈述可核验事实。

---

## 6. 质量与验收标准（阶段 5 验收依据）

1. **构建与校验**：`npm run validate:rules`（Ajv 校验所有 `rules/data/*.json`）100% 通过；`npm run build` 生成纯静态 `dist/` 且无报错。
2. **核心引擎单测**：覆盖魔数识破、EXIF 方向与清除、JFIF/PNG DPI 写入回读、区间二分编码、自适应下限分辨率、不可满足冲突报错、纯色换底不伤内部白领口、低像素拦截，全部通过。
3. **零上传实测**：在构建后的 `dist/` 预览服务中，DevTools Network 审计导出全过程外域请求 = **0**；断网（Offline）状态下完成导图→处理→检查→导出全流程。
4. **跨端可用性**：桌面端（Chrome/Safari）与移动端视口（375×812）无横向溢出、核心 5 步流顺畅。
5. **依赖与许可审计**：所有生产依赖许可证兼容 MIT，无隐私遥测与外部 CDN 脚本。
