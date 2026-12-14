<h1 align="center">知序 · Datum Knowledge Studio</h1>

<p align="center">一个可自托管的学习与研究工作台。把书籍、论文和源码整理成可核对、可持续维护的知识 Wiki。</p>

<p align="center">
  简体中文 · <a href="README.en.md">English</a>
  <br />
  <a href="#快速启动">快速启动</a> · <a href="#核心功能">核心功能</a> · <a href="#从资料到-wiki">使用流程</a> · <a href="#本地开发">本地开发</a> · <a href="#文档">文档</a>
</p>

<p align="center">
  <img src="docs/images/wiki-overview.png" alt="知序中的知识 Wiki 阅读界面" width="1200" />
</p>

## 快速启动

安装 Git、Docker 和 Docker Compose 后，从源码构建并启动。

```bash
git clone https://github.com/orion-yc/Datum_LLM_wiki.git
cd Datum_LLM_wiki
cp .env.example .env
docker compose up -d --build
```

首次打开网页时创建所有者账号。Compose 默认只监听宿主机的回环地址。服务在远程机器上时，可通过 SSH 隧道或配置好的 HTTPS 反向代理访问。[本机访问地址](http://127.0.0.1:3001)

```bash
curl --fail http://127.0.0.1:3001/api/health
docker compose logs --tail=80 app
```

默认数据卷为 `zhixu-data`，挂载到容器的 `/app/data`。完整备份应包含 SQLite 数据库、原始上传文件和加密密钥。升级前先备份数据卷。[部署、升级与备份指南](docs/deployment.md)

## 核心功能

- **资料库和 PDF 阅读** · 导入 PDF、Markdown、TXT，按页定位原文、记笔记和记录进度。扫描件和复杂版面可按需使用视觉模型解析，校对后采用。
- **带原文证据的 Wiki** · 按知识体系组织概念、方法和综述，关联原文与相关页面。支持反向链接、质量检查、批量核对发布、历史恢复和 Markdown 导出。
- **书籍导读** · 核对目录后按章整理，后台保存进度并支持续做。阅读时可以按原书目录进入下一节或下一章。
- **论文研究** · 用对比矩阵整理多篇论文的方法、数据集、指标和局限，逐格关联证据，提交审核后发布报告。
- **GitHub 项目学习** · 导入公开仓库、目录或文件，按提交索引，阅读带行号的源码，并将代码位置与 Wiki 或知识点关联。
- **学习与协作** · 从资料和已发布 Wiki 检索证据，支持学习计划、回想练习、讨论与任务。每套部署提供一个共享团队空间，含所有者、管理员、编辑者和只读成员四类角色。

## 从资料到 Wiki

1. 在「我的资料库」上传书籍、论文或笔记，打开阅读页查看原文。
2. 在「知识 Wiki」点击「从资料整理」。书籍可先核对章节目录再生成导读。整理主题时可选择 1–8 份资料。
3. 核对正文的 `[1]` 等引用，补充相关页面，处理讨论后发布。也可以在「质量检查」集中查看待处理项。
4. 在「和知识对话」提问，顺着答案的引用定位原文，查看哪些已发布知识页帮助找到了证据。

### 模型配置

所有者或管理员在「空间设置 → 模型连接」填写服务地址、模型 ID 和所需凭据，选择 Chat Completions 或 Responses，点击「保存设置」，再点「测试已保存的连接」。兼容的 Responses 服务可启用 SSE 流式响应。

PDF 版面解析可单独指定支持图片输入的视觉模型，沿用同一地址和凭据。模型辅助功能会将所需正文或页面图像发送给配置的服务。模型接入前即可阅读、搜索和手动整理 Wiki。

<details>
<summary>查看资料处理与团队权限细节</summary>

- **上传和续传** · 每份资料最多 250 MB，每次上传最多 5 份。分块上传遇到暂时故障会重试。任务有效期内，保留当前文件选择并重新上传可从已保存的位置继续。[上传超时恢复](docs/deployment.md#上传超时恢复)
- **资料批量删除** · 每批最多 100 份，先预览影响再确认。仍在解析或被论文档案、Wiki 原文证据引用的资料会显示阻止原因。被删除资料的原文件、正文、资料笔记和解析任务会一并清理。知识点、学习计划和对话会解除资料关联。
- **增量 PDF 解析** · 已保存的成功页面可在续跑或扩大范围时复用。校对和采用按页保存，采用后的正文用于后续阅读和检索，历史原文片段继续支撑已有笔记和引用。[增量解析与核查](docs/deployment.md#增量解析与核查模式-7)
- **发布权限** · 所有者、管理员和编辑者都可核对发布 Wiki 草稿。已发布的 Wiki 由管理员转回草稿后可继续编辑。论文对比由管理员或指定审核人发布，发布前每个对比项都需关联证据。
- **模型参数** · 推理强度和模型连接配置在空间内共享。可沿用服务商默认值，也可选择模型支持的推理强度。

</details>

## 本地开发

前端使用 React、TypeScript 和 Vite。C++20 服务使用 Qt 6、SQLite 和 Poppler，提供 API 并托管构建后的网页。

需要 Node.js 24.x、pnpm 11.25.0、CMake 3.21 或更新版本和 Qt 6.4 或更新版本。在 Debian 或 Ubuntu 下安装依赖并启动开发服务。

```bash
sudo apt-get update
sudo apt-get install -y build-essential cmake qt6-base-dev libqt6sql6-sqlite \
  libssl-dev libarchive-dev poppler-utils poppler-data
pnpm install --frozen-lockfile
pnpm build:backend
pnpm dev
```

Vite 在 5173 端口提供开发网页，并将 API 请求转发至 3001 端口的 C++ 服务。[开发网页](http://localhost:5173)

从仓库根目录构建和运行生产版本。

```bash
pnpm build:all
HOST=127.0.0.1 ./build/backend/datum-server
```

### 测试

在 `pnpm build:all` 后运行以下检查。API 和浏览器测试使用独立的服务器进程与临时数据目录。

```bash
ctest --test-dir build/backend --output-on-failure
pnpm test
pnpm exec playwright install --with-deps chromium
pnpm test:e2e
```

<details>
<summary>Windows 原生构建</summary>

安装 Qt MinGW、CMake、Ninja、OpenSSL、libarchive 和 Poppler。libarchive 需与 Qt 使用同一 MinGW 工具链。可通过 `CMAKE_PREFIX_PATH` 指定安装前缀，将运行时 DLL 目录加入 `PATH`，并按需设置 `QT_ROOT`、`MINGW_ROOT`、`OPENSSL_ROOT_DIR` 和 `PDFTOTEXT`。从仓库根目录运行 `pnpm build:all`，随后使用 `pnpm start` 启动服务。原生运行的环境变量需在启动前设置，`.env` 供 Compose 读取。

</details>

## 文档

| 指南 | 内容 |
| --- | --- |
| [部署与维护](docs/deployment.md) | 反向代理、数据迁移、备份恢复与故障排查 |
| [Wiki 设计](docs/wiki-design.md) | 证据引用、检索、版本与发布 |
| [长 PDF 处理](docs/pdf-long-document-design.md) | 分页处理、解析任务与核查设计 |
| [GitHub 项目学习](docs/internet-project-learning-design.md) | 提交索引、源码阅读与学习记录 |
| [验证记录](docs/verification.md) | API、浏览器和部署检查 |
| [第三方依赖](docs/third-party.md) | 依赖来源和许可说明 |
