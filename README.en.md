<h1 align="center">Datum Knowledge Studio</h1>

<p align="center">A self-hosted workspace for turning books, papers, and source code into a Wiki you can trace back to the original material.</p>

<p align="center">
  <a href="README.md">简体中文</a> · English
  <br />
  <a href="#quick-start">Quick start</a> · <a href="#features">Features</a> · <a href="#from-sources-to-wiki">Workflow</a> · <a href="#development">Development</a> · <a href="#documentation">Documentation</a>
</p>

<p align="center">
  <img src="docs/images/wiki-overview.png" alt="Datum Wiki page about binary search, showing numbered citations and a related concept" width="1200" />
</p>

## Quick start

With Git, Docker, and Docker Compose installed, clone the repository and build the image locally.

```bash
git clone https://github.com/orion-yc/Datum_LLM_wiki.git
cd Datum_LLM_wiki
cp .env.example .env
docker compose up -d --build
```

The default Compose configuration listens on the host's loopback address. Open Datum and create the owner account on the first visit. [http://127.0.0.1:3001](http://127.0.0.1:3001)

```bash
curl --fail http://127.0.0.1:3001/api/health
docker compose logs --tail=80 app
```

Compose stores data in the `zhixu-data` volume by default, mounted at `/app/data` in the container. For a full backup, preserve the entire directory, including the SQLite database, original uploads, and encryption key. [Deployment, upgrades, and recovery](docs/deployment.md)

## Features

| Workflow | What Datum provides |
| --- | --- |
| Read and annotate | Import PDF, Markdown, and plain text. Keep notes and track reading progress. For scanned or complex PDFs, use an optional vision model and review the page results before applying them. |
| Build a Wiki with evidence | Organize pages into knowledge collections. Connect related pages, review drafts against original passages, and publish them individually or in batches. Quality checks highlight missing evidence and citation issues. |
| Study a book in order | Review the book's table of contents, generate chapter drafts with a resumable background task, and move between sections from the reader. |
| Compare research | Build evidence-backed comparison tables for papers and track review decisions, discussion, and versions. |
| Explore a codebase | Index a public GitHub repository at a specific commit, browse source with line numbers, and connect code locations to Wiki pages. |
| Work as a team | Share one workspace with owner, administrator, editor, and viewer roles. Keep discussions and tasks tied to the material they concern. |

## From sources to Wiki

The web interface is in Simplified Chinese. The menu labels below match what you will see in the app.

1. Open **My Library** (我的资料库) and upload a PDF, Markdown file, or plain-text file. Open it to read and take notes.
2. Open **Knowledge Wiki** (知识 Wiki) and choose **Organize from sources** (从资料整理). For a book, review the chapter outline first. For a topic, select the relevant source material.
3. Check the draft against its citations, add related pages, and publish it when it is ready. Open **Quality Check** (质量检查) to find pages that need attention.
4. Open **Ask Your Knowledge Base** (和知识对话) to ask questions and inspect the source passages behind the answer.

### Model configuration

An owner or administrator can configure a model under **Workspace Settings → Model Connection** (空间设置 → 模型连接). Enter the provider's API base URL and model ID, then choose the protocol and provide an API key if required. Save with **保存设置**, then use **测试已保存的连接** to test the saved connection.

- OpenAI-compatible Chat Completions and Responses endpoints are supported. For a compatible Responses provider, select streaming (SSE) in the response mode.
- A separate PDF vision model can use the same endpoint and credentials. Choose a model that supports image input for layout extraction.
- Model-assisted features send the text or page images they need to the configured endpoint. Reading, manual Wiki editing, and local search are available with no model configured.

## Development

The React and TypeScript frontend runs on Vite in development. The C++20 server serves the built web application and API and uses Qt 6, SQLite, and Poppler. Node.js is used for building and testing. The production container runs the compiled server.

Use Node.js 24.x, pnpm 11.25.0, CMake 3.21 or later, and Qt 6.4 or later. Install the native dependencies on Debian or Ubuntu with the following commands.

```bash
sudo apt-get update
sudo apt-get install -y build-essential cmake qt6-base-dev libqt6sql6-sqlite \
  libssl-dev libarchive-dev poppler-utils poppler-data
pnpm install --frozen-lockfile
pnpm build:backend
pnpm dev
```

Vite serves the development page on port 5173 and proxies API calls to the C++ server on port 3001. [Open the development page](http://localhost:5173)

To run a production build locally, build both components and start the server from the repository root.

```bash
pnpm build:all
HOST=127.0.0.1 ./build/backend/datum-server
```

### Verification

Run the checks after `pnpm build:all`. The API and browser tests start isolated server processes with temporary data directories.

```bash
ctest --test-dir build/backend --output-on-failure
pnpm test
pnpm exec playwright install --with-deps chromium
pnpm test:e2e
```

The CI workflow also builds the production container and checks the health endpoint. [CI workflow](.github/workflows/ci.yml)

## Documentation

The detailed guides are in Simplified Chinese.

- [Deployment and maintenance](docs/deployment.md)
- [Knowledge Wiki design](docs/wiki-design.md)
- [Long PDF processing](docs/pdf-long-document-design.md)
- [GitHub repository learning](docs/internet-project-learning-design.md)
- [Verification notes](docs/verification.md)
- [Third-party notices](docs/third-party.md)
