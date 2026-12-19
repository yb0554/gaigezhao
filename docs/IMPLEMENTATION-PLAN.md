# 阶段 4 开发任务拆分与执行规范（IMPLEMENTATION-PLAN）

> 状态：阶段 4 计划（待确认后进入阶段 5 执行） ｜ 目标产物：**改个照 / GaiGeZhao** MVP v0.1

本计划将完整实施拆分为 **10 个边界清晰、可独立验收的小任务**，供低成本编码模型按依赖顺序（或同波次并行）执行；架构师负责逐任务验收与阶段 5 最终审查。

## 1. 任务依赖与执行波次

```mermaid
flowchart LR
  T01["T01 脚手架与CSP基线"] --> T02["T02 规则库JSON与校验"]
  T01 --> T03["T03 引擎A: 类型/二进制/解码"]
  T03 --> T04["T04 引擎B: 纯色换底算法"]
  T03 --> T05["T05 引擎C: 区间编码与复核"]
  T02 --> T06["T06 React 工作台组件岛"]
  T04 --> T06
  T05 --> T06
  T06 --> T07["T07 首页/工具页/隐私自检页"]
  T02 --> T08["T08 考试专题页与指南文章"]
  T06 --> T08
  T07 --> T09["T09 开源文档/模板与CI"]
  T08 --> T09
  T09 --> T10["T10 阶段5全链路验收(架构师)"]
```

- **Wave 1**：`T01`
- **Wave 2**（可并行）：`T02`、`T03`
- **Wave 3**（可并行）：`T04`、`T05`
- **Wave 4**：`T06`
- **Wave 5**（可并行）：`T07`、`T08`
- **Wave 6**：`T09` → `T10`（架构师验收）

---

## 2. 全局编码硬约束（所有编码模型必须遵守）

1. **严禁外域请求**：禁止引入 Google Fonts、任何第三方 CDN JS/CSS、统计埋点或广告脚本；全部依赖经 npm 本地打包。
2. **严格分层**：`src/core/` 必须是纯 TypeScript，严禁 `import` React、Astro 或页面组件。
3. **禁止虚构规则**：所有考试规则必须来自 `rules/catalog.draft.yaml` 中已核实的一手来源，保留原始 `sources` URL、发布日与核查日。
4. **最小改动与自测**：只修改本任务白名单内的文件；交付前必须运行本任务指定的验证命令并全部通过。

---

## 3. 原子任务清单

### T01：工程脚手架与零上传 CSP 基线
- **依赖**：无
- **必读输入**：`docs/ARCHITECTURE.md` §2–§3、`docs/PRIVACY.md` §3.1
- **文件范围**：`package.json`、`tsconfig.json`、`astro.config.mjs`、`vitest.config.ts`、`src/styles/global.css`、`public/_headers`、`src/layouts/BaseLayout.astro`、`.gitignore`
- **输出要求**：
  - 初始化 Astro 5（`output: 'static'`）+ React 19 + Tailwind CSS v4 + TypeScript strict + Vitest + Ajv + `lucide-react`；
  - `package.json` 固定脚本：`dev`、`build`、`preview`、`test`、`validate:rules`；
  - `BaseLayout.astro` 与 `public/_headers` 均配置 `PRIVACY.md` 规定的严格 CSP（含 `connect-src 'none'`），系统字体栈；
  - `.gitignore` 忽略 `node_modules/`、`dist/`、`.astro/`、`poc/fixtures/`。
- **验收方式**：`npm run build` 成功生成 `dist/`；`dist/index.html`（或占位页）含 CSP `<meta>` 且无外部 `http(s)://` 资源引用。

### T02：首批官方规则库 JSON 与 Schema 校验
- **依赖**：T01
- **必读输入**：`rules/schema.json`、`rules/catalog.draft.yaml`
- **文件范围**：`rules/data/*.json`、`scripts/validate-rules.mjs`、`src/rules/index.ts`、`tests/rules.test.ts`
- **输出要求**：
  - 将 `catalog.draft.yaml` 中 10 个已核实场景（国考 2027、CPA 2026、法考 2026、税务师 2026、教资 2026、普通话 2026、NCRE、会计初中级、医师资格、北京驾照）以及 3 个基础通用证件照（一寸 295×413、小一寸 260×378、二寸 413×579）转为独立 `rules/data/<id>.json`；
  - `scripts/validate-rules.mjs` 使用 Ajv 校验全部 JSON 文件符合 `rules/schema.json`，并检查 `id` 与文件名一致、无重复 ID；
  - `src/rules/index.ts` 提供 `getAllRules()`、`getRuleById(id)`、`searchRules(query, scene?)`、`isRuleExpired(rule, today)`。
- **验收方式**：`npm run validate:rules` 退出码 0；`npx vitest run tests/rules.test.ts` 全部通过（含过期判定测试）。

### T03：核心引擎 A — 类型契约、二进制读写与安全解码
- **依赖**：T01
- **必读输入**：`docs/ARCHITECTURE.md` §4、`poc/poc-runner.html`（参考二进制实现）
- **文件范围**：`src/core/types.ts`、`src/core/binary.ts`、`src/core/decode.ts`、`tests/binary.test.ts`
- **输出要求**：
  - `types.ts` 定义 `TargetSpec`、`CropRect`、`BgReplaceOption`、`ActualImageMeta`、`CheckItem`、`ConflictInfo`、`ProcessResult`；
  - `binary.ts` 实现 `sniffFormat(u8)`（支持 jpeg/png/webp/unknown）、`inspectJpeg(u8)`、`setJpegDpi(u8, dpi)`、`inspectPng(u8)`、`setPngDpi(u8, dpi)`；
  - `decode.ts` 实现 `decodeImageSafe(file, maxDimension = 3000)`：魔数检测 + `createImageBitmap(..., { imageOrientation: 'from-image' })` + 超大图安全限幅 + 损坏文件友好错误。
- **验收方式**：`npx vitest run tests/binary.test.ts` 通过（覆盖魔数识破伪装后缀、JFIF 300/350 DPI 写入回读、PNG `pHYs` DPI 写入回读、EXIF 标记检测）。

### T04：核心引擎 B — 传统纯色底换底算法（红/白/蓝）
- **依赖**：T03
- **必读输入**：`docs/POC-REPORT.md` §2 E5、`poc/poc-runner.html`（`replaceSolidBg` 参考）
- **文件范围**：`src/core/bg-replace.ts`、`tests/bg-replace.test.ts`
- **输出要求**：
  - 实现 `analyzeBackgroundUniformity(imageData)` 与 `replaceSolidBackground(imageData, targetRgb, tolerance)`；
  - 预设标准三色常量：纯白 `[255, 255, 255]`、证件蓝 `[67, 142, 219]`、证件红 `[255, 0, 0]`；
  - 采用四边 BFS 连通域漫水 + 边缘柔化羽化，返回 `{ imageData, isUniform, borderMaxDev, detectedBgRgb, replacedRatio }`；
  - 严禁触碰未连通的内部像素（如深色西装内的白衬衫领口）。
- **验收方式**：`npx vitest run tests/bg-replace.test.ts` 通过（合成像素缓冲区验证蓝→白、白→蓝、白→红、非均匀背景 `isUniform=false`、内部白块 0 误伤）。

### T05：核心引擎 C — 自适应区间编码、逐项核验与编排流水线
- **依赖**：T03、T04
- **必读输入**：`docs/ARCHITECTURE.md` §4、`docs/POC-REPORT.md` §2 E1
- **文件范围**：`src/core/encoder.ts`、`src/core/checker.ts`、`src/core/pipeline.ts`、`tests/checker.test.ts`、`tests/encoder.test.ts`
- **输出要求**：
  - `encoder.ts`：实现精确尺寸与 `minPixels` 自适应分辨率选择、低像素禁止放大拦截、JPEG `[minBytes, maxBytes]` 二分质量搜索（`q < 0.45` 标记低画质风险）、PNG 编码（支持透明通道与不透明铺底）、DPI 注入；
  - `checker.ts`：基于 `binary.ts` 重读最终导出字节的结果，对照规则生成 `H / V / A / P` 分层 `CheckItem[]` 与冲突说明；
  - `pipeline.ts`：串联解码 → 裁剪 → 可选换底 → 编码 → 复核 → 文件名模板渲染，确保释放临时 `ImageBitmap`。
- **验收方式**：`npx vitest run tests/checker.test.ts tests/encoder.test.ts` 全部通过（覆盖区间命中、低于下限报错、低像素拦截、低画质预警、B 类流程提示生成）。

### T06：React 交互工作台（场景模式 & 通用模式复用）
- **依赖**：T02、T04、T05
- **必读输入**：`docs/ARCHITECTURE.md` §5、`docs/PRIVACY.md` §3.2
- **文件范围**：`src/components/PhotoStudio.tsx`、`src/components/CropViewport.tsx`、`src/components/BgControl.tsx`、`src/components/CheckReport.tsx`、`src/components/ExportPanel.tsx`、`src/components/SpecForm.tsx`
- **输出要求**：
  - 统一 5 步扁平交互：选场景/填规格 → 导入照片（拖拽/选择）→ 裁剪预览与可选红/白/蓝换底 → H/V/A/P 逐项检查报告 → 导出保存；
  - 支持从 URL Query 解析/生成通用规格分享链接（F9）；
  - 正确处理 `URL.revokeObjectURL` 生命周期，不向 `localStorage` 存图片或证件号；
  - B 类场景导出按钮明确标注“导出预处理源照片”并展示官方工具提示；检测到微信/内置浏览器时展示长按保存与系统浏览器打开提示；
  - 响应式适配移动端（375px）与桌面端。
- **验收方式**：`npm run build` 无 TypeScript/打包错误；在浏览器本地预览中手动走通通用模式、CPA 场景、国考 B 类场景与红白蓝换底。

### T07：官网首页、工具页与零上传自检页
- **依赖**：T01、T02、T06
- **必读输入**：`docs/ARCHITECTURE.md` §5、`docs/POC-REPORT.md` §2 E6、`docs/PRIVACY.md` §4
- **文件范围**：`src/pages/index.astro`、`src/pages/tool.astro`、`src/pages/privacy.astro`、`src/components/SiteHeader.astro`、`src/components/SiteFooter.astro`
- **输出要求**：
  - 首页：清晰首屏价值主张 + 考试快速搜索与热门场景直达卡片 + 通用模式入口 + 4 项核心差异说明 + 客观网页竞品对比表（事实口径，无诋毁）+ 克制的 GitHub Star 与规则反馈引导；
  - `/tool`：通用模式与 URL 参数分享工作台；
  - `/privacy`：零安装/零上传/离线三概念区分 + 断网实测法 & F12 审计法图文步骤 + 信任假设透明说明；
  - 视觉克制、干净、无紫色渐变/廉价发光，全站零外部请求。
- **验收方式**：`npm run build` 通过；预览页面在 375px 与 1280px 宽度下无布局错位与横向溢出。

### T08：考试索引页、独立专题页（SEO）与指南文章区
- **依赖**：T01、T02、T06
- **必读输入**：`docs/ARCHITECTURE.md` §3 & §5、`rules/data/*.json`
- **文件范围**：`src/pages/exams/index.astro`、`src/pages/exams/[id].astro`、`src/pages/guides/index.astro`、`src/pages/guides/[slug].astro`、`src/content.config.ts`、`src/content/guides/*.md`
- **输出要求**：
  - `/exams/`：按分类（考试/政务/通用）筛选与关键词搜索；
  - `/exams/[id]`：静态预渲染每个场景页面，包含：已核实规格卡片、过期/地区范围提示、官方原文链接与核查日期、B/C 类官方工具或现场采集指引、内嵌直达 `<PhotoStudio>` 工作台、FAQ；
  - `/guides/` 与 2 篇首批原创实用指南（如《考试报名照片压缩到 20KB/200KB 不模糊的正确方法》《国考/会计/人事考试网官方照片处理工具避坑指南》），使用 Astro Content Collections，作者后续只需新增 `.md` 文件即可持续更新。
- **验收方式**：`npm run build` 生成所有 `dist/exams/<id>/index.html` 与 `dist/guides/*/index.html`，HTML 源码内包含完整中文规格文本（SEO 可见）。

### T09：开源协作文档、规则贡献模板与 CI 构建清单
- **依赖**：T07、T08
- **必读输入**：`docs/PRIVACY.md` §3.3、`docs/ARCHITECTURE.md` §6
- **文件范围**：`LICENSE`（MIT）、`README.md`、`CONTRIBUTING.md`、`.github/ISSUE_TEMPLATE/rule-update.yml`、`.github/workflows/ci.yml`
- **输出要求**：
  - `README.md`：项目简介、本地运行/构建、Cloudflare Pages / 腾讯云 EdgeOne / GitHub Pages 一键自部署说明、零上传验证方法、开源协议；
  - `CONTRIBUTING.md` 与 Issue 模板：明确规则提交必须附官方原文链接、发布日期、适用年份与地区；
  - `ci.yml`：PR/Push 自动运行 `npm ci` → `npm run validate:rules` → `npm test` → `npm run build` → 生成 `dist/SHA256SUMS.txt` 并校验零外部脚本引用。
  - **注意**：仅在本地生成文件，未经用户明确授权不执行 `git push`、不创建公开仓库、不发布上线。
- **验收方式**：本地完整运行 `npm run validate:rules && npm test && npm run build` 全部通过。

### T10：阶段 5 全链路验收与质量审查（架构师执行）
- **依赖**：T09
- **验收清单**：
  1. 用阶段 2 真实测试样本集在构建产物 `dist/` 上跑通端到端测试（CPA、法考、NCRE、国考 B 类、红白蓝换底、低像素拦截、伪装后缀拦截）；
  2. Chrome DevTools / 无头浏览器审计：导出全过程外域请求 = **0**，断网模式可完整运行；
  3. 检查所有生产依赖许可证兼容 MIT；
  4. 清理临时测试产物，向用户交付完整的阶段 5 验收报告。
