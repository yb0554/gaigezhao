# 改个照（GaiGeZhao）

面向中国考试报名与政务证件照场景的纯静态规格准备与合规检查工具：**纯本地处理、零上传、免费开源、规则可溯源**。

---

## 核心特性

- **13 条内置规格预设**：包含 10 条已核查官方规则（国考、注册会计师 CPA、法律职业资格、税务师、中小学教师资格、普通话水平测试、全国计算机等级考试 NCRE、全国会计初/中级、医师资格、北京机动车驾驶证）与 3 条常用证件照尺寸（一寸、二寸、小一寸）。
- **精确像素与字节区间自适应**：支持严格精确像素输出与最小像素下限的自适应分辨率选择；针对如 `2-20K` 等同时限制上下限的规则，按 `1024 B` 下限与 `1000 B` 上限取保守交集执行 JPEG 质量二分编码，并在低画质时触发预警；支持写入 JFIF / PNG `pHYs` DPI 并在导出后对实际字节做二进制回读复检。
- **常规红/白/蓝纯色换底（零 AI 重绘）**：基于边界均匀度检测与纯前端漫水填充实现红/白/蓝传统纯色背景替换，不引入任何 AI 抠图、美颜或五官重绘，符合考试报名真实性要求。
- **严格 CSP 与可验证零上传**：全静态构建、全部资源自主托管，通过 HTTP 响应头与 `<meta>` 下发严格内容安全策略（`connect-src 'none'`、`form-action 'none'`、`img-src 'self' blob: data:`），浏览器内核层直接阻断任何网络外传，加载后断网也可完成全流程处理。
- **B/C 类官方流程感知**：清晰区分直传报名（`direct_upload`）、需下载官方 Windows 工具审核处理（`official_tool`）、官方 App 采集（`official_app`）以及现场/相馆回执（`onsite` / `receipt`）场景，给出对应流程指引与源图预处理导出，不误导“一键包过审”。

---

## 本地开发与构建

环境要求：Node.js 22+（或 24）与 npm。

```bash
# 安装依赖
npm ci

# 校验 rules/data/*.json 是否符合 rules/schema.json
npm run validate:rules

# 运行核心引擎与工具单元测试
npm test

# 构建纯静态产物到 dist/，并自动外置内联脚本以满足 script-src 'self'
npm run build
```

本地预览与开发调试：

```bash
# 开发服务器
npm run dev

# 预览已构建的 dist/ 静态站点
npm run preview
```

---

## 自部署指南（纯静态，无需后端）

执行 `npm run build` 后，所有静态页面、脚本、样式与规则均生成在 `dist/` 目录中（含安全响应头配置 `dist/_headers`），不依赖任何服务端 API 或数据库，可免费托管到任意静态平台：

- **Cloudflare Pages**
  - 构建命令：`npm run validate:rules && npm run build`
  - 构建输出目录：`dist`
  - 会自动识别 `dist/_headers` 下发严格 CSP 响应头。
- **腾讯云 EdgeOne Pages**
  - 构建命令：`npm run validate:rules && npm run build`
  - 输出目录：`dist`
  - 静态资源全量托管，适合国内网络低延迟访问。
- **GitHub Pages**
  - 将 `dist/` 目录发布至 GitHub Pages（建议使用根目录或自定义域名，若部署在仓库子路径需自行配置 Astro `base`）。
  - 注意：GitHub Pages 不读取 `_headers` 文件，页面内置的 `<meta http-equiv="Content-Security-Policy">` 仍会强制生效 `connect-src 'none'` 等核心限制。

---

## 零上传自检方法

你可以在页面中的 **`/privacy`** 页面查看完整隐私说明，并通过以下两种方式亲自核验：

1. **断网实测**：打开本站并选好考试规格 → 手机开启飞行模式或电脑断开 Wi-Fi / 网线 → 导入照片、裁剪/换底、检查并导出保存。全流程无需网络即可完成。
2. **浏览器开发者工具（F12）审计**：在桌面浏览器按 `F12` 打开 **Network（网络）** 面板并清空历史记录 → 执行导入、换底、压缩、导出 → 观察请求列表外域请求数量始终为 `0`（仅出现浏览器本地内存 `blob:` 地址）。
3. **构建透明度核验**：每次 GitHub Actions CI 构建均会生成 `dist/SHA256SUMS.txt` 并作为构建产物发布，支持拉取源码本地执行 `npm ci && npm run build` 比对产物哈希。

---

## 新增考试规则与指南文章

- **反馈规则变更或提交新考试线索**：请使用 GitHub Issues 中的「考试/证件照规则更新反馈」模板（`.github/ISSUE_TEMPLATE/rule-update.yml`），附上官方原文链接。
- **提交代码贡献**：
  - 新增或更新规则文件：`rules/data/<id>.json`
  - 新增实操或政策指南文章：`src/content/guides/<slug>.md`
  - 详细字段规范与提交前校验要求请参阅 [CONTRIBUTING.md](CONTRIBUTING.md)。

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
