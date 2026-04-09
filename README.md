# Listen AI

一个基于 `Next.js App Router + Tailwind CSS + TypeScript + Slate` 实现的录音纪要 Demo。

用户可以在左侧开始录音、暂停、继续，页面会实时展示浏览器识别出的语音文本；点击完成后，服务端会调用 `Qwen` 生成 AI 纪要，并将结果渲染到右侧的 `Slate` 富文本编辑器中，支持继续手动编辑。

## 功能特性

- 实时录音状态流转：开始、暂停、继续、完成
- 左侧实时语音转写展示
- 服务端调用 `Qwen` 生成结构化纪要
- 右侧使用 `Slate` 作为富文本编辑器
- 支持对 AI 纪要二次编辑
- 基于 `Next.js App Router` 的前后端一体实现

## 技术栈

- `Next.js 16`
- `React 19`
- `TypeScript`
- `Tailwind CSS 4`
- `Slate`
- `Qwen API`

## 项目结构

```text
app/
  api/summary/route.ts      # 服务端 AI 纪要接口
  layout.tsx                # 根布局
  page.tsx                  # 页面入口

components/
  meeting-assistant.tsx     # 录音、转写、纪要主流程
  rich-text-editor.tsx      # Slate 富文本编辑器

lib/
  meeting-summary.ts        # 纪要数据转 Slate 文档结构
```

## 本地启动

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env.local`：

```bash
cp .env.example .env.local
```

然后填写你的 Qwen Key：

```env
QWEN_API_KEY=your_qwen_api_key
QWEN_MODEL=qwen-plus
```

### 3. 启动开发环境

```bash
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000) 即可访问。

## 可用脚本

```bash
npm run dev
npm run build
npm run start
npm run lint
```

## 工作流程

1. 用户点击左下角开始录音。
2. 浏览器申请麦克风权限，并启动实时语音识别。
3. 左侧原文区域持续展示识别结果。
4. 用户点击完成后，前端将转写文本发送到 `/api/summary`。
5. 服务端调用 `Qwen`，生成结构化纪要数据。
6. 后端将纪要转换为 `Slate` 文档结构。
7. 前端把结果渲染到右侧富文本区域，并允许用户继续编辑。

## 实现说明

### 录音与转写

当前版本使用浏览器原生能力完成录音和实时转写：

- `MediaRecorder`：负责音频录制
- `SpeechRecognition / webkitSpeechRecognition`：负责实时语音识别

这意味着：

- 对浏览器兼容性有要求
- 推荐在 `Chrome` 或 `Edge` 中使用

## AI 纪要输出格式

服务端会要求模型返回固定 JSON 结构：

```json
{
  "title": "一句话标题",
  "overview": "2到3句概述",
  "keyPoints": ["重点1", "重点2"],
  "actionItems": ["待办1", "待办2"],
  "keywords": ["关键词1", "关键词2"]
}
```

随后项目会把这份结构化数据转换成 `Slate` 富文本数据，以便在右侧直接编辑。

## 后续可扩展方向

- 接入更稳定的服务端 ASR
- 增加“笔记 / 纪要 / 思维导图”多视图切换
- 支持自动保存与导出
- 支持上传音频文件后离线转写
- 增加多人说话分段与角色识别
