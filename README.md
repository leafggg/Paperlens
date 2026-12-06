# PaperLens

**一个面向论文深度阅读的本地 AI 工作台。左侧读论文，右侧问 AI；框住看不懂的公式、概念或段落，让 DeepSeek 立即解释。**

PaperLens 使用本地 PDF.js 渲染论文，通过 DeepSeek Harness Messages 协议连接 DeepSeek API。论文文件不会上传到第三方论文服务；只有对话文本和你主动框选的截图会发送给 DeepSeek。

## 界面预览

框选论文内容后，AI 会先翻译内容，再结合当前工作区解释，并保留上下文供继续追问：

![框选论文并提问](docs/images/paper-qa.png)

点击 AI 面板顶部的“单词表”，右侧会临时切换为共享词汇库。AI 会结合当前论文和页码生成释义，并自动写入词条：

![共享单词表](docs/images/wordbook.png)

## 功能

- 左侧 PDF 阅读、右侧 AI 对话的双栏布局
- 可拖动中间分隔线，自由调整阅读区和 AI 区的宽度
- PDF 本地连续滚动渲染，支持缩放与适应宽度
- 在 PDF 上拖拽框选，自动截图为 PNG 并发送给视觉模型
- DeepSeek 流式回答，支持思考过程和 token 用量显示
- 支持 Markdown、GFM 表格、代码块和 LaTeX 公式
- 每个论文使用独立工作区，分别保存 PDF、阅读页码和对话
- 支持创建不含 PDF 的通用 AI 工作区
- 所有工作区共享一个单词表
- AI 结合当前论文和页面文字生成单词释义
- 单词表支持搜索、展开、重新解释和删除
- 自动恢复上次打开的工作区
- 支持 Windows 桌面程序和源码运行

## 工作区

- 点击左侧窄栏顶部的网格按钮：查看、切换、重命名或删除工作区
- 点击加号：新建通用 AI 工作区
- 在管理面板选择“导入论文”：为新的 PDF 创建独立工作区
- 在空白工作区点击上传区域：直接在当前工作区打开论文
- 每个工作区分别保存论文、对话、框选截图和当前页码

## 单词表

单词表不额外占用阅读空间，只在 AI 面板顶部显示入口。

1. 点击“单词表”。
2. 输入英文单词或专业术语。
3. AI 会结合当前工作区、论文、当前页文字和最近对话生成解释。
4. 点击词条可展开完整内容。
5. 所有工作区共享单词表，每个词条会记录来源论文和页码。

生成内容通常包括：

```text
核心释义
论文语境
搭配与辨析
简短例句
```

## 下载与安装

Windows 可执行程序将在 [GitHub Releases](https://github.com/leafggg/Paperlens/releases) 中发布。

当前仓库主要提供源码。从源码运行需要：

- Windows 10 或 Windows 11
- Node.js 20+
- Python 3.11+
- Microsoft Edge

### 从源码运行

```powershell
git clone https://github.com/leafggg/Paperlens.git
cd Paperlens

npm install
python -m pip install -r requirements.txt
npm run build

# 启动本地服务和应用窗口
start-paperlens.cmd
```

也可以只启动本地服务：

```powershell
$env:PAPERLENS_NO_BROWSER="1"
python server.py
```

默认访问地址：

```text
http://127.0.0.1:32147/
```

## 配置 DeepSeek

首次打开后，点击右上角设置，填写自己的 API Key。

默认 API 地址：

```text
https://api.deepseek.com/anthropic
```

模型说明：

- `deepseek-flash` / `DeepSeek V4.1 Flash`：支持文本和论文截图，框选解释使用此模型
- `deepseek-v4-pro` / `DeepSeek V4 Pro`：适合纯文本复杂推理，暂不支持截图

也可以通过环境变量提供 Key：

```powershell
$env:DEEPSEEK_API_KEY="your-api-key"
```

仓库和发布包不包含任何开发者的 API Key。设置界面保存的 Key 优先于环境变量。

## 构建 Windows 程序

安装 Python 构建依赖：

```powershell
python -m pip install -r requirements-build.txt
```

构建前端和 EXE：

```powershell
npm run build
python scripts/make-icon.py

python -m PyInstaller --noconfirm --clean --onefile --windowed `
  --name PaperLens `
  --icon assets/paperlens-icon.ico `
  --add-data "dist;dist" `
  --distpath release `
  --workpath build/pyinstaller `
  launcher.pyw
```

生成文件：

```text
release/PaperLens.exe
```

程序运行时会在 EXE 旁边创建 `PaperLensData` 目录，用于保存工作区、单词表、对话和本机加密设置。不要把该目录提交到 Git。

## 技术栈

| 模块 | 技术 |
|---|---|
| 前端界面 | React 19 + TypeScript + Vite |
| PDF 渲染 | PDF.js |
| Markdown / 数学公式 | react-markdown + KaTeX |
| 本地服务 | Python |
| 桌面窗口 | Microsoft Edge App Mode |
| AI 接口 | DeepSeek Messages / Harness-compatible API |
| 本地存储 | IndexedDB + 本地加密设置文件 |

## 项目结构

```text
PaperLens/
├── src/                   React 前端
│   ├── components/        PDF、对话、工作区、单词表组件
│   ├── App.tsx            应用主状态与工作区管理
│   ├── platform.ts        浏览器/本地服务桥接
│   └── workspaces.ts      IndexedDB 工作区与单词表存储
├── scripts/               图标生成与界面自动化测试
├── assets/                应用图标
├── docs/images/           README 截图
├── test-fixtures/         本地测试 PDF
├── server.py              本地 HTTP 服务和 DeepSeek API 接入
├── launcher.pyw           Windows 启动入口
├── start-paperlens.cmd    源码启动脚本
└── requirements.txt
```

## 隐私与数据

- PDF 由本机 PDF.js 渲染，不上传到外部论文服务
- 只有对话文本和用户主动框选的截图会发送给 DeepSeek
- API Key 不会暴露给页面脚本
- 工作区、对话和单词表保存在本机
- 本项目不运营中转服务器

本地生成的数据目录：

```text
PaperLensData/
```

以下内容已被 `.gitignore` 排除，不应提交：

```text
PaperLensData/
.runtime-*/
node_modules/
dist/
release/
*.key
*.log
```

## 已知限制

- Windows 可执行文件目前未签名，SmartScreen 可能提示“未知发布者”
- 框选截图仅支持 DeepSeek 视觉模型
- 工作区和单词表目前只保存在当前电脑
- Windows 桌面窗口依赖 Microsoft Edge
- 大型 PDF 首次打开时可能需要较长渲染时间

## 贡献

欢迎提交 Issue 或 Pull Request。提交代码前请确认：

- 不包含 API Key、个人 PDF、工作区或对话
- 不提交 `PaperLensData`、日志和本地构建产物
- 修改界面后运行一次 `npm run build`

## License

[MIT License](LICENSE)
