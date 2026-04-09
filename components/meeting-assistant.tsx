"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Descendant } from "slate";

import RichTextEditor from "@/components/rich-text-editor";
import {
  createEmptyDocument,
  type MeetingSummary,
} from "@/lib/meeting-summary";

type RecordingStatus =
  | "idle"
  | "recording"
  | "paused"
  | "processing"
  | "completed";

type TranscriptSegment = {
  id: string;
  text: string;
  timestamp: string;
};

type SummaryApiResponse = {
  summary: MeetingSummary;
  document: Descendant[];
};

interface RecognitionResultItem {
  transcript: string;
}

interface RecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: RecognitionResultItem;
}

interface RecognitionResultList {
  length: number;
  [index: number]: RecognitionResult;
}

interface RecognitionEvent extends Event {
  resultIndex: number;
  results: RecognitionResultList;
}

interface RecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onend: ((this: BrowserSpeechRecognition, event: Event) => void) | null;
  onerror:
    | ((this: BrowserSpeechRecognition, event: RecognitionErrorEvent) => void)
    | null;
  onresult:
    | ((this: BrowserSpeechRecognition, event: RecognitionEvent) => void)
    | null;
  start: () => void;
  stop: () => void;
}

interface BrowserSpeechRecognitionConstructor {
  new (): BrowserSpeechRecognition;
}

declare global {
  interface Window {
    SpeechRecognition?: BrowserSpeechRecognitionConstructor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
  }
}

// 将秒数格式化为录音面板展示用的时分秒字符串。
function formatDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => value.toString().padStart(2, "0"))
    .join(":");
}

// 为每段最终转写生成一个简单的分秒时间戳。
function createTimestamp() {
  const now = new Date();
  const minutes = now.getMinutes().toString().padStart(2, "0");
  const seconds = now.getSeconds().toString().padStart(2, "0");

  return `${minutes}:${seconds}`;
}

const PRIMARY_BUTTON_CLASS =
  "rounded-full px-5 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60";

export default function MeetingAssistant() {
  const initialDocument = useMemo(() => createEmptyDocument(), []);

  const [status, setStatus] = useState<RecordingStatus>("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [transcriptSegments, setTranscriptSegments] = useState<
    TranscriptSegment[]
  >([]);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [noteValue, setNoteValue] = useState<Descendant[]>(initialDocument);
  const [editorKey, setEditorKey] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const timerRef = useRef<number | null>(null);
  const shouldRestartRecognitionRef = useRef(false);
  const transcriptSegmentsRef = useRef<TranscriptSegment[]>([]);
  const interimTranscriptRef = useRef("");
  const statusRef = useRef<RecordingStatus>("idle");

  useEffect(() => {
    transcriptSegmentsRef.current = transcriptSegments;
  }, [transcriptSegments]);

  useEffect(() => {
    interimTranscriptRef.current = interimTranscript;
  }, [interimTranscript]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }

      recognitionRef.current?.stop();
      mediaRecorderRef.current?.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  // 启动录音计时器，驱动底部时长显示。
  const startTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
    }

    timerRef.current = window.setInterval(() => {
      setElapsedSeconds((current) => current + 1);
    }, 1000);
  };

  // 停止录音计时器，避免暂停或结束后继续累加。
  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  // 释放麦克风音频流，确保浏览器不再占用录音设备。
  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  // 主动停止语音识别，并阻止 onend 自动重启。
  const stopRecognition = () => {
    shouldRestartRecognitionRef.current = false;
    recognitionRef.current?.stop();
  };

  // 初始化浏览器实时语音识别，并把结果同步到左侧转写区。
  const setupRecognition = () => {
    const SpeechRecognitionConstructor =
      window.SpeechRecognition ?? window.webkitSpeechRecognition;

    if (!SpeechRecognitionConstructor) {
      throw new Error("当前浏览器不支持实时语音识别，请使用 Chrome 或 Edge。");
    }

    const recognition = new SpeechRecognitionConstructor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "zh-CN";
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let nextInterim = "";

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0]?.transcript?.trim() ?? "";

        if (!transcript) {
          continue;
        }

        if (result.isFinal) {
          setTranscriptSegments((current) => [
            ...current,
            {
              id: crypto.randomUUID(),
              text: transcript,
              timestamp: createTimestamp(),
            },
          ]);
        } else {
          nextInterim += transcript;
        }
      }

      setInterimTranscript(nextInterim.trim());
    };

    recognition.onerror = (event) => {
      if (event.error === "aborted") {
        return;
      }

      setErrorMessage(`语音识别失败：${event.message || event.error}`);
    };

    recognition.onend = () => {
      if (shouldRestartRecognitionRef.current && statusRef.current === "recording") {
        recognition.start();
      }
    };

    recognitionRef.current = recognition;
    shouldRestartRecognitionRef.current = true;
    recognition.start();
  };

  // 开始一轮新录音前，清空旧录音、旧转写和旧纪要状态。
  const resetSession = () => {
    stopTimer();
    stopRecognition();
    stopTracks();
    mediaRecorderRef.current = null;
    setElapsedSeconds(0);
    setTranscriptSegments([]);
    setInterimTranscript("");
    setErrorMessage("");
    setNoteValue(createEmptyDocument());
    setEditorKey((current) => current + 1);
  };

  // 请求麦克风权限并同时启动录音、识别和计时。
  const startRecording = async () => {
    try {
      resetSession();
      setStatus("recording");

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      if (typeof MediaRecorder !== "undefined") {
        const mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.start();
        mediaRecorderRef.current = mediaRecorder;
      }

      setupRecognition();
      startTimer();
    } catch (error) {
      stopTimer();
      stopTracks();
      setStatus("idle");
      setErrorMessage(
        error instanceof Error ? error.message : "无法启动录音，请检查麦克风权限。",
      );
    }
  };

  // 暂停录音流程，同时暂停实时识别与计时。
  const pauseRecording = () => {
    mediaRecorderRef.current?.pause();
    stopRecognition();
    stopTimer();
    setStatus("paused");
  };

  // 从暂停状态恢复录音、识别和计时。
  const resumeRecording = () => {
    try {
      mediaRecorderRef.current?.resume();
      setupRecognition();
      startTimer();
      setStatus("recording");
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "继续录音失败，请重试。",
      );
    }
  };

  // 结束录音后汇总转写文本，并请求服务端生成 AI 纪要。
  const finishRecording = async () => {
    stopTimer();
    stopRecognition();
    mediaRecorderRef.current?.stop();
    stopTracks();
    setStatus("processing");

    const transcript = [
      ...transcriptSegmentsRef.current.map((item) => item.text),
      interimTranscriptRef.current,
    ]
      .map((item) => item.trim())
      .filter(Boolean)
      .join("\n");

    if (!transcript) {
      setStatus("completed");
      setErrorMessage("没有识别到有效内容，请重新录音后再试。");
      setNoteValue(createEmptyDocument("没有识别到内容，暂时无法生成纪要。"));
      setEditorKey((current) => current + 1);
      return;
    }

    try {
      const response = await fetch("/api/summary", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ transcript }),
      });

      const data = (await response.json()) as SummaryApiResponse & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "纪要生成失败");
      }
      console.log("data.document", data.document);
      setNoteValue(data.document);
      setEditorKey((current) => current + 1);
      setStatus("completed");
    } catch (error) {
      setStatus("completed");
      setErrorMessage(
        error instanceof Error ? error.message : "纪要生成失败，请稍后重试。",
      );
      setNoteValue(createEmptyDocument("纪要生成失败，请稍后重试。"));
      setEditorKey((current) => current + 1);
    }
  };

  const statusLabel = {
    idle: "未开始",
    recording: "录音中",
    paused: "录音暂停",
    processing: "生成纪要中",
    completed: "已完成",
  }[status];

  return (
    <main className="min-h-screen bg-[#f4f7fb] px-4 py-6 text-slate-900 md:px-6">
      <div className="mx-auto grid max-w-7xl gap-4 xl:grid-cols-[1.1fr_1fr]">
        <section className="flex min-h-[calc(100vh-3rem)] flex-col rounded-[30px] border border-[#dce4f2] bg-[#fcfdff] p-4 shadow-[0_12px_40px_rgba(15,23,42,0.06)] md:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <h1 className="text-lg font-semibold">原文</h1>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600">
                中文
              </span>
              <span className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-500">
                实时转写
              </span>
            </div>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-sm text-blue-600">
              {statusLabel}
            </span>
          </div>

          <div className="transcript-scrollbar flex-1 overflow-y-auto rounded-[24px] bg-white px-5 py-4">
            {transcriptSegments.length === 0 && !interimTranscript ? (
              <div className="flex h-full min-h-[18rem] items-center justify-center text-center text-slate-400">
                {status === "idle"
                  ? "点击下方开始录音，系统会实时展示识别到的语音文字。"
                  : "开始说话，实时转写中..."}
              </div>
            ) : (
              <div className="space-y-5">
                {transcriptSegments.map((segment) => (
                  <article key={segment.id} className="space-y-1">
                    <div className="text-sm text-slate-400">
                      发言 · {segment.timestamp}
                    </div>
                    <p className="text-base leading-7 text-slate-800">
                      {segment.text}
                    </p>
                  </article>
                ))}

                {interimTranscript ? (
                  <article className="space-y-1">
                    <div className="text-sm text-blue-400">识别中...</div>
                    <p className="text-base leading-7 text-slate-600">
                      {interimTranscript}
                    </p>
                  </article>
                ) : null}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-3 rounded-[24px] border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg shadow-blue-200">
                <span className="h-3 w-3 rounded-full bg-white" />
              </div>
              <div>
                <div className="text-sm font-medium text-slate-900">{statusLabel}</div>
                <div className="text-sm text-slate-500">
                  {formatDuration(elapsedSeconds)} / 06:00:00
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {status === "idle" || status === "completed" ? (
                <button
                  type="button"
                  onClick={startRecording}
                  className={`${PRIMARY_BUTTON_CLASS} bg-blue-600 text-white hover:bg-blue-700`}
                >
                  开始录音
                </button>
              ) : null}

              {status === "recording" ? (
                <button
                  type="button"
                  onClick={pauseRecording}
                  className={`${PRIMARY_BUTTON_CLASS} bg-blue-600 text-white hover:bg-blue-700`}
                >
                  暂停
                </button>
              ) : null}

              {status === "paused" ? (
                <button
                  type="button"
                  onClick={resumeRecording}
                  className={`${PRIMARY_BUTTON_CLASS} bg-blue-600 text-white hover:bg-blue-700`}
                >
                  继续
                </button>
              ) : null}

              {(status === "recording" || status === "paused") ? (
                <button
                  type="button"
                  onClick={finishRecording}
                  className={`${PRIMARY_BUTTON_CLASS} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}
                >
                  完成
                </button>
              ) : null}
            </div>
          </div>

          {errorMessage ? (
            <p className="mt-3 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">
              {errorMessage}
            </p>
          ) : null}
        </section>

        <section className="min-h-[calc(100vh-3rem)] rounded-[30px] border border-[#dce4f2] bg-[#fcfdff] p-4 shadow-[0_12px_40px_rgba(15,23,42,0.06)] md:p-5">
          <div className="mb-4 flex items-center gap-6 border-b border-slate-200 pb-3 text-sm">
            <button type="button" className="border-b-2 border-blue-600 pb-2 font-semibold text-slate-900">
              纪要
            </button>
            <button type="button" className="pb-2 text-slate-400">
              笔记
            </button>
            <button type="button" className="pb-2 text-slate-400">
              思维导图
            </button>
          </div>

          <div className="mb-4 text-sm text-slate-500">
            录音结束后会基于左侧转写自动生成纪要，你也可以继续在右侧手动编辑。
          </div>

          <RichTextEditor
            editorKey={editorKey}
            value={noteValue}
            onChange={(value) => {
              setNoteValue(value);
              console.log("编辑器内容变了", value);
            }}
            placeholder="AI 纪要会显示在这里"
            readOnly={status === "processing"}
          />
        </section>
      </div>
    </main>
  );
}
