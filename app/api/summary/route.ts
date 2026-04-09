import { NextResponse } from "next/server";

import {
  buildSummaryDocument,
  type MeetingSummary,
} from "@/lib/meeting-summary";

const QWEN_API_URL =
  "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";

// 为模型输出补齐默认值，并清洗空白项，保证前端拿到稳定结构。
function normalizeSummary(input: Partial<MeetingSummary>): MeetingSummary {
  return {
    title: input.title?.trim() || "AI 纪要",
    overview: input.overview?.trim() || "已根据录音内容生成本次纪要。",
    keyPoints: Array.isArray(input.keyPoints)
      ? input.keyPoints.map((item) => item.trim()).filter(Boolean)
      : [],
    actionItems: Array.isArray(input.actionItems)
      ? input.actionItems.map((item) => item.trim()).filter(Boolean)
      : [],
    keywords: Array.isArray(input.keywords)
      ? input.keywords.map((item) => item.trim()).filter(Boolean)
      : [],
  };
}

// 兼容不同模型返回形态，统一提取出可解析的纯文本内容。
function extractTextContent(content: unknown) {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === "string") {
          return item;
        }

        if (item && typeof item === "object" && "text" in item) {
          const text = item.text;
          return typeof text === "string" ? text : "";
        }

        return "";
      })
      .join("\n");
  }

  return "";
}

// 尝试从模型返回中解析 JSON 纪要，失败时退化为普通概述文本。
function tryParseSummary(content: string): MeetingSummary {
  const trimmed = content.trim();

  const candidates = [
    trimmed,
    ...Array.from(trimmed.matchAll(/```json\s*([\s\S]*?)```/g)).map(
      (match) => match[1] ?? "",
    ),
    ...Array.from(trimmed.matchAll(/\{[\s\S]*\}/g)).map((match) => match[0] ?? ""),
  ];

  for (const candidate of candidates) {
    try {
      return normalizeSummary(JSON.parse(candidate) as Partial<MeetingSummary>);
    } catch {
      continue;
    }
  }

  return normalizeSummary({
    title: "AI 纪要",
    overview: trimmed,
    keyPoints: [],
    actionItems: [],
    keywords: [],
  });
}

// 接收前端转写文本，请求 Qwen 生成纪要，并返回结构化数据与 Slate 文档。
export async function POST(request: Request) {
  try {
    const { transcript } = (await request.json()) as { transcript?: string };

    if (!transcript?.trim()) {
      return NextResponse.json({ error: "缺少转写内容" }, { status: 400 });
    }

    const apiKey = process.env.QWEN_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "服务端未配置 QWEN_API_KEY" },
        { status: 500 },
      );
    }

    const upstreamResponse = await fetch(QWEN_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.QWEN_MODEL || "qwen-plus",
        temperature: 0.3,
        messages: [
          {
            role: "system",
            content:
              "你是一名中文会议纪要助手。请根据录音转写内容整理出简洁、清晰、可执行的纪要。",
          },
          {
            role: "user",
            content: `请基于以下转写内容生成纪要，并严格只返回 JSON，不要返回 Markdown、解释或代码块。JSON 结构如下：
{
  "title": "一句话标题",
  "overview": "2到3句概述",
  "keyPoints": ["重点1", "重点2"],
  "actionItems": ["待办1", "待办2"],
  "keywords": ["关键词1", "关键词2"]
}

转写内容：
${transcript}`,
          },
        ],
      }),
    });

    if (!upstreamResponse.ok) {
      const errorText = await upstreamResponse.text();
      return NextResponse.json(
        { error: `Qwen 请求失败：${errorText}` },
        { status: 502 },
      );
    }

    const data = (await upstreamResponse.json()) as {
      choices?: Array<{
        message?: {
          content?: unknown;
        };
      }>;
    };

    const content = extractTextContent(data.choices?.[0]?.message?.content);
    const summary = tryParseSummary(content);

    return NextResponse.json({
      summary,
      document: buildSummaryDocument(summary),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "生成纪要时发生未知错误";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
