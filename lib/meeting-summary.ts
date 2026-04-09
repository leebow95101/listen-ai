import type { Descendant } from "slate";

export type MeetingSummary = {
  title: string;
  overview: string;
  keyPoints: string[];
  actionItems: string[];
  keywords: string[];
};

// 生成右侧编辑器的默认占位文档。
export function createEmptyDocument(message?: string): Descendant[] {
  return [
    {
      type: "paragraph",
      children: [
        {
          text: message ?? "录音结束后，AI 会基于左侧转写内容自动生成纪要。",
        },
      ],
    },
  ];
}

// 将结构化纪要数据转换为 Slate 可直接渲染和编辑的文档结构。
export function buildSummaryDocument(summary: MeetingSummary): Descendant[] {
  const document: Descendant[] = [
    {
      type: "heading-one",
      children: [{ text: summary.title || "AI 纪要" }],
    },
    {
      type: "paragraph",
      children: [
        {
          text:
            summary.overview ||
            "本次录音内容已完成整理，重点和待办如下。",
        },
      ],
    },
  ];

  if (summary.keyPoints.length > 0) {
    document.push({
      type: "heading-two",
      children: [{ text: "重点整理" }],
    });
    document.push({
      type: "bulleted-list",
      children: summary.keyPoints.map((item) => ({
        type: "list-item",
        children: [{ text: item }],
      })),
    });
  }

  if (summary.actionItems.length > 0) {
    document.push({
      type: "heading-two",
      children: [{ text: "待办事项" }],
    });
    document.push({
      type: "bulleted-list",
      children: summary.actionItems.map((item) => ({
        type: "list-item",
        children: [{ text: item }],
      })),
    });
  }

  if (summary.keywords.length > 0) {
    document.push({
      type: "heading-two",
      children: [{ text: "关键词" }],
    });
    document.push({
      type: "paragraph",
      children: [{ text: summary.keywords.join("、") }],
    });
  }

  return document;
}
