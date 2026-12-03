import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdir, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";

import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";

import { AppError } from "@cyberbudget/shared";

/**
 * 本机神经 TTS（sherpa-onnx + MeloTTS 中文）。
 *
 * 浏览器自带的 Web Speech 只有三支 2010 年代的 SAPI 音色；Piper 的中文音素化
 * 依赖 espeak-ng，会在词中间莫名停顿。这里换用 MeloTTS（ONNX，CPU 可跑）。
 *
 * 模型加载要 4–5 秒，所以常驻一个 Python 子进程按行收发 JSON，进程内只加载一次。
 * 任何一步失败都返回 503 + TTS_UNAVAILABLE，前端回退浏览器语音。
 */
const ttsRequestSchema = z.object({
  text: z.string().min(1).max(600),
});

const CACHE_LIMIT = 40;
const cache = new Map<string, Buffer>();
const cacheDir = join(process.cwd(), ".cache", "tts");
const REQUEST_TIMEOUT_MS = 25_000;

interface WorkerRequest {
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
  readonly timer: NodeJS.Timeout;
}

let worker: ChildProcessWithoutNullStreams | null = null;
let workerStdout = "";
let seq = 0;
const pending = new Map<number, WorkerRequest>();

function paths(): { python: string; script: string; modelDir: string } {
  return {
    python: process.env.TTS_PYTHON ?? "",
    script: process.env.TTS_SCRIPT ?? "",
    modelDir: process.env.TTS_MODEL_DIR ?? "",
  };
}

function rejectAllPending(error: Error): void {
  for (const [, req] of pending) {
    clearTimeout(req.timer);
    req.reject(error);
  }
  pending.clear();
}

function handleLine(line: string): void {
  let msg: { id?: number; ok?: boolean; error?: string; ready?: boolean };
  try {
    msg = JSON.parse(line) as typeof msg;
  } catch {
    return;
  }
  if (msg.ready === true) return;
  const id = msg.id;
  if (typeof id !== "number") return;
  const req = pending.get(id);
  if (req === undefined) return;
  pending.delete(id);
  clearTimeout(req.timer);
  if (msg.ok === true) req.resolve();
  else req.reject(new Error(msg.error ?? "合成失败"));
}

function ensureWorker(): ChildProcessWithoutNullStreams {
  if (worker !== null && worker.exitCode === null) return worker;
  const { python, script, modelDir } = paths();
  const child = spawn(python, [script, "--serve", "--model-dir", modelDir], { windowsHide: true });
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    workerStdout += chunk;
    const lines = workerStdout.split("\n");
    workerStdout = lines.pop() ?? "";
    for (const line of lines) handleLine(line.trim());
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    // sherpa-onnx 会往 stderr 打提示；真报错时要能看见，所以只过滤已知噪音
    if (chunk.includes("offline-tts-vits-model-config")) return;
    console.warn("[tts]", chunk.trim().slice(0, 400));
  });
  child.on("exit", () => {
    if (worker === child) worker = null;
    rejectAllPending(new Error("TTS 进程退出"));
  });
  worker = child;
  return child;
}

async function synthesize(text: string): Promise<Buffer> {
  const hit = cache.get(text);
  if (hit !== undefined) return hit;

  await mkdir(cacheDir, { recursive: true });
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const wavPath = join(cacheDir, `${stamp}.wav`);
  const child = ensureWorker();
  const id = (seq += 1);

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        worker?.kill();
        worker = null;
        reject(new Error("TTS 超时"));
      }, REQUEST_TIMEOUT_MS);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(`${JSON.stringify({ id, text, out: wavPath })}\n`);
    });
    const wav = await readFile(wavPath);
    if (cache.size >= CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(text, wav);
    return wav;
  } finally {
    await unlink(wavPath).catch(() => undefined);
  }
}

export const ttsRoutes: FastifyPluginAsyncZod = async (app) => {
  // 启动就把模型拉起来：模型加载 4–5 秒，不该算在第一次说话上
  if (paths().script !== "") {
    try {
      ensureWorker();
    } catch (err) {
      app.log.warn({ err }, "TTS 预启动失败");
    }
  }

  app.post(
    "/tts",
    { preHandler: app.authenticate, schema: { body: ttsRequestSchema } },
    async (request, reply) => {
      const { python, script, modelDir } = paths();
      if (python === "" || script === "" || modelDir === "") {
        throw new AppError("TTS_UNAVAILABLE", "本机 TTS 未配置");
      }
      try {
        const wav = await synthesize(request.body.text);
        return reply.header("content-type", "audio/wav").header("cache-control", "no-store").send(wav);
      } catch (err) {
        request.log.warn({ err }, "tts 合成失败");
        throw new AppError("TTS_UNAVAILABLE", "语音合成失败");
      }
    },
  );
};
