# PolityLens 政权多维分析与 AI 沙盘平台

PolityLens 将历史政权拆分为民主与权利（DRI）、国家治理能力（CAP）和综合国力（Pp）等可追溯维度，把国家—年份档案放回 1900—2024 对应历史边界中查看；同时基于同一套真实国力与历史地图底盘，内置**战略沙盘推演**与**瘟疫双 AI 对抗**两大可玩模式。

项目坚持**来源可追溯、缺失值不计分、原始数据与修正数据并存**，且所有模式均可**零门槛本地运行**（无需强制配置 API Key）。

## 三大核心模式

1. **政权分析台**：浏览 1900—2024 年 ClioPatria 历史实控边界，分层查看 EIU、V-Dem、世界银行 WDI/WGI、COW NMC 等原始观测与时间线，支持自定义民主权重实验与数据导入。
2. **战略沙盘推演**：在任意历史年份任选政权执政，结合《钢铁雄心 4》国策/法案与《文明 6》科研/奇观机制自由下达政令，支持接入 DeepSeek 或使用内置本地引擎推演。
3. **☣ 瘟疫双 AI 对抗**：基于各国真实 `CAP / DRI / Pp` 与气候/年代交通网络，让**病毒演化 AI**（28 节点性状进化树）与**全球人类联盟 AI**（10 种抗疫政策与地缘博弈）展开自动对抗，玩家可观战、随时触发「上帝之手」事件或定点干预地图。

---

## 快速上手（Windows / macOS / Linux 通用）

### 第 0 步：准备环境

- 安装 **[Node.js](https://nodejs.org/)**（推荐 **20 及以上 LTS 版本**，安装后自带 `npm`；可在终端输入 `node -v` 验证）。
- 可选安装 **[Git](https://git-scm.com/)**（如果不熟悉 Git，也可以直接在 GitHub 页面右上角点击绿色 `Code` → `Download ZIP` 下载压缩包）。
- 日常运行**只需 `npm` 命令，不依赖 Linux/Bash**，Windows 的 PowerShell / CMD、macOS 终端、Linux Shell 均可直接运行。

### 第 1 步：下载代码并进入项目目录（关键）

> [!IMPORTANT]
> **必须先 `cd` 进入包含 `package.json` 的项目文件夹**再运行 `npm` 命令。如果停留在用户主目录（如 `C:\Users\你的用户名`）直接执行 `npm run dev`，会报错 `ENOENT: Could not read package.json`。

**方式 A：使用 Git 克隆（推荐）**

```bash
git clone https://github.com/zenzenzense520-bit/politylens.git
cd politylens
```

**方式 B：直接下载 ZIP 压缩包**

1. 点击本仓库右上角 `Code` → `Download ZIP`，解压到本地文件夹（例如桌面上的 `politylens-main`）。
2. 打开解压后的文件夹，确认能看到里面的 `package.json` 文件。
3. **Windows**：在文件夹空白处右键 → 选择「在终端中打开」（或打开 PowerShell 后执行 `cd 你的解压路径\politylens-main`）。  
   **macOS**：右键该文件夹 → 服务 → 「新建位于文件夹位置的终端窗口」。

### 第 2 步：安装依赖

确认终端当前路径已在项目目录内（可用 `ls package.json` 或 Windows 下 `dir package.json` 确认），然后执行：

```bash
npm install
```

> **国内网络较慢或下载超时时**，可改用国内镜像源安装：
> ```bash
> npm install --registry=https://registry.npmmirror.com
> ```

### 第 3 步：启动本地预览

```bash
npm run dev
```

等待终端出现 `VITE ... ready` 提示后，在浏览器打开终端显示的本地地址（默认 <http://localhost:5173/>）：

- 顶部切换栏可在 **政权分析台 / 战略沙盘推演 / ☣ 瘟疫双AI对抗** 三个模式间自由切换。
- 结束运行时，在终端按 `Ctrl + C` 即可停止服务。

### 第 4 步（可选）：接入 DeepSeek / OpenAI 兼容大模型

- **零配置直接玩**：未填写 API Key 时，「政权分析台」全部功能完全可用；「战略沙盘推演」可勾选内置本地演示引擎；「瘟疫双 AI 对抗」默认即可运行内置启发式红蓝双 AI。
- **接入 DeepSeek 驱动 AI**：在沙盘或瘟疫对抗模式中点击 **「接入 DeepSeek / 大模型 Key」** 按钮，填入你的 API Key（支持 DeepSeek V3 / R1、硅基流动、OpenAI 兼容接口以及本地 Ollama）。在「瘟疫双 AI 对抗」中还可为病毒 AI 与人类 AI 分别指定不同模型（例如 `deepseek-reasoner` 对战 `deepseek-chat`）。
- **隐私与安全**：API Key **仅保存在你本地浏览器的 `localStorage`**，由浏览器直连你填写的接口地址，不会上传到任何第三方服务器；**切勿把任何 API Key 或 GitHub 令牌写进代码或公开聊天中**。

---

## 当前能力

- 以 ClioPatria 生成 1900—2024 共 27 组同年实控快照，覆盖界面全部可选年份，并保留 1654 条人文政治时段记录。
- 殖民地计入宗主国，傀儡政权单列，争议地区按目标年份实控；审校 Qing、Xinjiang、Manchukuo、Tibet 等东亚显示问题。
- 19 个国家—年份档案的国名、政权、领导人和来源展示；档案对应的 ClioPatria 边界面同步显示已核验领导人及来源。
- EIU 2024、V-Dem v16 历史五指数、12 国世界银行 WDI（14 项）与 WGI 2026 版六维估计值及标准误、COW NMC 与《中国的民主》白皮书等数据来源分层展示。12 国共筛选出 1376 个 OWID 处理序列国家—年份，并逐条标注 OWID 跨政权回填判定。
- 地图、雷达图、时间线、比较图与可追溯的数据导入；内置战略沙盘与瘟疫双 AI 实时热力地图、跨国传播弧线、ECharts 疫情/解药曲线、28 节点性状树与战报 JSON 导出。

## 数据边界

主边界来自 [Seshat ClioPatria](https://github.com/Seshat-Global-History-Databank/cliopatria)，并用 [aourednik/historical-basemaps](https://github.com/aourednik/historical-basemaps) 审校新疆、西藏和满洲国。快照表达目标年份的一种实控解释，不代表逐日国界研究。详细规则见 [历史边界说明](docs/historical-boundaries.md)和[真实数据与年份校验](docs/真实数据与年份校验.md)。

民主历史序列采用 [V-Dem v16（2026）](https://www.v-dem.net/data/the-v-dem-dataset/) 经 [Our World in Data 处理的 CSV](https://ourworldindata.org/grapher/electoral-democracy-index)。固定版本的 OWID 回填规则未把现有八国列为目标；“未回填”仍不表示历史观测范围等同于今天国界。1937 年苏联仅凭 [V-Dem 国家编码单元](https://v-dem.net/documents/72/countryunit_v16.pdf)作显式映射。V-Dem 数据许可为 CC BY-SA 4.0；OWID 处理成果采用 CC BY，转载第三方数据仍遵循原提供方许可。

## 开发者命令：校验、构建与数据同步

### 数据与引擎校验、生产构建

```bash
# 1. 原有历史数据与边界完整性回归（出现 PASS 即通过）
npx esbuild scripts/tests/data-check.ts --bundle --platform=node --format=cjs --outfile=logs/data-check.cjs
node logs/data-check.cjs

# 2. 瘟疫双 AI 引擎与性状 DAG 集成校验
npx esbuild scripts/tests/plague-check.ts --bundle --platform=node --format=cjs --outfile=logs/plague-check.cjs
node logs/plague-check.cjs

# 3. 生产构建与本地预览
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

`bash scripts/check.sh`、`scripts/dev.sh`、`scripts/build.sh`、`scripts/preview.sh` 是附带日志的便捷封装（在 Windows 上需用 **Git Bash** 运行；注意 PATH 里的 `bash` 若指向 WSL，可能会找不到 Windows 路径）。部署静态网站时请发布整个 `dist/` 目录，尤其是 `dist/data/`，不能只上传 HTML/JS。

### 数据同步（可选）

首次预览不需要同步。需要更新来源数据时，使用 Git Bash 和 PowerShell 7（`pwsh`）：

```bash
bash scripts/sync-data.sh          # 全量：边界、World Bank、ClioPatria、V-Dem、COW NMC，最后运行校验
bash scripts/sync-world-bank.sh    # 仅世界银行 WDI + WGI
```

同步日志写入 `logs/`；`.env.local` 仅用于本机配置，不应提交。世界银行接口偶发 502/503/504 时，脚本会自动退避重试。

## 常见问题（FAQ）

- **报错 `npm error code ENOENT ... Could not read package.json`**：你还没有进入项目根目录！先用 `cd politylens`（或解压后的 `politylens-main` 路径）进入包含 `package.json` 的文件夹，再运行 `npm install` 和 `npm run dev`。
- **执行 `npm ci` 报错 `EALLOWREMOTE` 或安装极慢**：直接改用 `npm install`；国内用户可使用 `npm install --registry=https://registry.npmmirror.com`。
- **报错 Node 版本不兼容**：请安装或升级到 **Node.js 20 或更高版本**，重启终端后再试。
- **地图空白或历史边界加载失败**：请通过 <http://localhost:5173/> 访问开发预览，确认能访问 `/data/cliopatria/manifest.json` 与对应 `snapshots/.../world_<year>.geojson`，生产部署时需完整发布 `dist/data/`；政权分析台的 ArcGIS 底图需要联网。
- **5173 或 4173 端口被占用**：关闭之前的终端进程，或换端口启动：`npm run dev -- --port 5174`。
- **在 Windows 运行 `bash scripts/*.sh` 提示找不到文件**：系统 PATH 中的 `bash` 指向了 WSL，请改用 Git Bash，或直接运行上方不依赖 Bash 的 `npm` / `node` 命令。
- **接入本地 Ollama 时测试连接报 CORS 错误**：启动 Ollama 前需在环境变量中设置 `OLLAMA_ORIGINS=*` 允许浏览器跨域访问。

## 验证状态

- **2026-11-04**：27 个 ClioPatria 快照和筛选后的 1376 条 OWID 处理序列国家—年份记录纳入本地校验，且有逐条回填状态；世界银行 WDI 覆盖 12 国 1960—2025 年七项年度指标，含 IMF GFS 财政比率且保留缺失；WGI 2026 更新版六维估计值与标准误已发布年份延至 2025。19 个可选档案对应边界面具备领导人来源；全球其他实体仍待逐项核证。来源、授权和数据边界见[真实数据与年份校验](docs/真实数据与年份校验.md)。
- **2026-12-27**：新增「☣ 瘟疫双AI对抗」模式，补充 `scripts/tests/plague-check.ts` 覆盖 28 节点性状 DAG 依赖与退化防悬空、基因重组退回解药、2024 年 191 国双 AI 博弈不变量检查，并通过 Vite 生产构建与浏览器端到端实机验证。
