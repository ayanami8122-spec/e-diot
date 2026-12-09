import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdir, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";

import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";

import { AppError } from "@cyberbudget/shared";

/**
 * 本机 TTS：MeloTTS（女声，快）+ Kokoro v1.1-zh（男声，质量优先）。
 *
 * 两个模型都跑在同一个常驻 Python worker 里；MeloTTS 走 model.onnx，
 * Kokoro 走 model.int8.onnx，请求里用 engine + sid 选择。
 * 任何一步失败都返回 503 + TTS_UNAVAILABLE，前端回退浏览器语音。
 */
const ttsRequestSchema = z.object({
  text: z.string().min(1).max(600),
  voice: z.enum(["female", "male"]).default("female"),
});

const CACHE_LIMIT = 40;
const cache = new Map<string, Buffer>();
const cacheDir = join(process.cwd(), ".cache", "tts");
const REQUEST_TIMEOUT_MS = 30_000;

interface WorkerRequest {
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
  readonly timer: NodeJS.Timeout;
}

let worker: ChildProcessWithoutNullStreams | null = null;
let workerStdout = "";
let seq = 0;
const pending = new Map<number, WorkerRequest>();

function paths(): {
  python: string;
  script: string;
  meloDir: string;
  kokoroDir: string;
  maleSid: number;
} {
  return {
    python: process.env.TTS_PYTHON ?? "",
    script: process.env.TTS_SCRIPT ?? "",
    meloDir: process.env.TTS_MODEL_DIR ?? "",
    kokoroDir: process.env.TTS_KOKORO_MODEL_DIR ?? "",
    maleSid: Number(process.env.TTS_MALE_SID ?? "59"),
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
  const { python, script, meloDir, kokoroDir } = paths();
  const args = [script, "--serve", "--melo-dir", meloDir];
  if (kokoroDir !== "") args.push("--kokoro-dir", kokoroDir);
  const child = spawn(python, args, { windowsHide: true });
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
    if (chunk.includes("offline-tts-kokoro-model-config")) return;
    console.warn("[tts]", chunk.trim().slice(0, 400));
  });
  child.on("exit", () => {
    if (worker === child) worker = null;
    rejectAllPending(new Error("TTS 进程退出"));
  });
  worker = child;
  return child;
}

async function synthesize(text: string, voice: "female" | "male"): Promise<Buffer> {
  const { kokoroDir, maleSid } = paths();
  const engine = voice === "male" ? "kokoro" : "melo";
  if (engine === "kokoro" && kokoroDir === "") {
    throw new Error("Kokoro 模型未配置");
  }
  const sid = voice === "male" ? maleSid : 0;
  const cacheKey = `${voice}:${text}`;

  const hit = cache.get(cacheKey);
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
      child.stdin.write(
        `${JSON.stringify({
          id,
          text,
          out: wavPath,
          engine,
          sid,
          speed: voice === "male" ? 0.95 : 0.88,
        })}\n`,
      );
    });
    const wav = await readFile(wavPath);
    if (cache.size >= CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(cacheKey, wav);
    return wav;
  } finally {
    await unlink(wavPath).catch(() => undefined);
  }
}

export const ttsRoutes: FastifyPluginAsyncZod = async (app) => {
  // 启动就把模型拉起来：两个模型加载约 7 秒，不该算在第一次说话上
  if (paths().script !== "" && paths().meloDir !== "") {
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
      const { python, script, meloDir } = paths();
      if (python === "" || script === "" || meloDir === "") {
        throw new AppError("TTS_UNAVAILABLE", "本机 TTS 未配置");
      }
      try {
        const wav = await synthesize(request.body.text, request.body.voice);
        return reply
          .header("content-type", "audio/wav")
          .header("cache-control", "no-store")
          .send(wav);
      } catch (err) {
        request.log.warn({ err }, "tts 合成失败");
        throw new AppError("TTS_UNAVAILABLE", "语音合成失败");
      }
    },
  );
};
