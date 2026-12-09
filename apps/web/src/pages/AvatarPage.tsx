import { useEffect, useRef, useState } from "react";

import { api } from "../api/client.js";
import type { CitationItem } from "../api/types.js";
import { AVATAR_MODELS, DEFAULT_AVATAR_MODEL, isAvatarModelId } from "./avatarModels.js";
import { Live2DStage } from "./Live2DStage.js";
import "./avatar.css";

type AvatarStatus = "idle" | "thinking" | "talking";

interface Turn {
  readonly role: "user" | "assistant";
  readonly text: string;
  readonly citations?: readonly CitationItem[];
}

const STATUS_LABEL: Record<AvatarStatus, string> = {
  idle: "待机",
  thinking: "思考中",
  talking: "说话中",
};

const QUICK_PROMPTS = ["今天午饭花了 38", "这个月还剩多少预算", "怎么才能少花点"];

/** 初始形象：URL 参数 > 本地记忆 > 默认 Mao */
function initialModelId(): string {
  if (typeof window === "undefined") return DEFAULT_AVATAR_MODEL.id;
  const fromQuery = new URLSearchParams(window.location.search).get("model");
  if (fromQuery !== null && isAvatarModelId(fromQuery)) return fromQuery;
  try {
    const saved = window.localStorage.getItem("cb_avatar_model");
    if (saved !== null && isAvatarModelId(saved)) return saved;
  } catch {
    /* 隐私模式 / 禁用存储时忽略 */
  }
  return DEFAULT_AVATAR_MODEL.id;
}

/**
 * 数字人页。
 *
 * - 对话：走我们的记账 Agent，预算 / 记忆 / 知识库引用都能回来；
 * - 语音：浏览器 Web Speech（本机中文音色），说话时由 Live2DStage 驱动口型；
 * - 形象：Live2D（models 在 public/live2d），加载失败自动回退 SVG 占位。
 */
export function AvatarPage({ active }: { readonly active: boolean }) {
  const [turns, setTurns] = useState<readonly Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<AvatarStatus>("idle");
  const [ttsOn, setTtsOn] = useState(true);
  const [error, setError] = useState("");
  const [live2d, setLive2d] = useState(true);
  const [modelId, setModelId] = useState(initialModelId);
  const sessionRef = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const activeModel = AVATAR_MODELS.find((model) => model.id === modelId) ?? DEFAULT_AVATAR_MODEL;

  const speakingRef = useRef(false);
  /** 语音播放时的实时音量（0–1），给 Live2D 做口型 */
  const levelRef = useRef(0);
  const audioRef = useRef<{ ctx: AudioContext; stop: () => void } | null>(null);

  useEffect(() => {
    if (!active && typeof window !== "undefined") {
      stopSpeech();
      speakingRef.current = false;
      setStatus("idle");
    }
  }, [active]);

  useEffect(() => () => stopSpeech(), []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  function stopSpeech(): void {
    audioRef.current?.stop();
    audioRef.current = null;
    levelRef.current = 0;
    window.speechSynthesis?.cancel();
  }

  /** 切换形象：停掉当前语音、记住选择，并把 model 写进 URL 方便分享 */
  function chooseModel(id: string): void {
    if (id === modelId) return;
    stopSpeech();
    setStatus("idle");
    setModelId(id);
    setLive2d(true);
    try {
      window.localStorage.setItem("cb_avatar_model", id);
      const url = new URL(window.location.href);
      url.searchParams.set("model", id);
      window.history.replaceState(null, "", url);
    } catch {
      /* 隐私模式 / 禁用存储时忽略 */
    }
  }

  /** 播放后端的 wav，同时用 AnalyserNode 算音量，驱动 Live2D 口型 */
  async function playWav(blob: Blob): Promise<void> {
    const Ctor = window.AudioContext;
    const ctx: AudioContext = audioRef.current?.ctx ?? new Ctor();
    if (ctx.state === "suspended") await ctx.resume();
    const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    const data = new Uint8Array(analyser.fftSize);
    let raf = 0;
    const pump = (): void => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const v = ((data[i] ?? 128) - 128) / 128;
        sum += v * v;
      }
      levelRef.current = Math.min(1, Math.sqrt(sum / data.length) * 4);
      raf = requestAnimationFrame(pump);
    };
    await new Promise<void>((resolve) => {
      source.onended = () => {
        cancelAnimationFrame(raf);
        levelRef.current = 0;
        resolve();
      };
      audioRef.current = {
        ctx,
        stop: () => {
          try {
            source.stop();
          } catch {
            /* 已经停了 */
          }
          cancelAnimationFrame(raf);
        },
      };
      source.start();
      pump();
    });
  }

  async function speak(text: string): Promise<void> {
    const plain = toSpeechText(text);
    stopSpeech();
    if (plain === "") {
      setStatus("idle");
      return;
    }
    setStatus("talking");
    const gender = activeModel.voice;
    // Natori 是男声：本机 MeloTTS 只有女声，直接用浏览器中文男声（Kangkang / Yunxi…）
    if (gender === "male") {
      await speakWithBrowser(plain, "male");
      return;
    }
    try {
      const blob = await api.tts(plain);
      await playWav(blob);
      setStatus("idle");
    } catch {
      // 后端 TTS 不可用时回退浏览器语音
      await speakWithBrowser(plain, "female");
    }
  }

  async function speakWithBrowser(text: string, gender: "female" | "male"): Promise<void> {
    const synth: SpeechSynthesis | undefined =
      typeof window === "undefined" ? undefined : window.speechSynthesis;
    if (synth === undefined) {
      setStatus("talking");
      globalThis.setTimeout(() => setStatus("idle"), Math.min(6000, 800 + text.length * 90));
      return;
    }
    synth.cancel();
    // Edge/Chrome 首次 getVoices() 可能返回空数组，等 voiceschanged 或 1 秒
    const voices = await loadVoices(synth);
    const voice = pickChineseVoice(voices, gender);
    // 调试/验收用：页面上能看出当前实际选中的音色
    document.documentElement.dataset.avatarVoice = `${gender}:${voice?.name ?? "default"}`;
    const sentences = splitSentences(text);
    speakingRef.current = true;
    setStatus("talking");

    let index = 0;
    const speakNext = (): void => {
      if (!speakingRef.current || index >= sentences.length) {
        speakingRef.current = false;
        setStatus("idle");
        return;
      }
      const sentence = sentences[index];
      index += 1;
      const utterance = new SpeechSynthesisUtterance(sentence);
      utterance.lang = "zh-CN";
      if (voice !== undefined) utterance.voice = voice;
      // 一句一调：语速在 0.92–1.02 之间轻微浮动，避免整段一个调子
      utterance.rate = (gender === "male" ? 0.92 : 0.94) + ((index * 7) % 4) * 0.025;
      utterance.pitch =
        gender === "male" ? 0.88 + ((index * 5) % 3) * 0.01 : 1.02 + ((index * 5) % 3) * 0.015;
      utterance.onend = () => globalThis.setTimeout(speakNext, 220);
      utterance.onerror = () => {
        speakingRef.current = false;
        setStatus("idle");
      };
      synth.speak(utterance);
    };
    speakNext();
  }

  async function send(text: string): Promise<void> {
    const message = text.trim();
    if (message === "" || busy) return;
    setError("");
    setBusy(true);
    setStatus("thinking");
    setInput("");
    setTurns((prev) => [...prev, { role: "user", text: message }]);
    try {
      const reply = await api.chat(message, sessionRef.current);
      sessionRef.current = reply.session_id;
      setTurns((prev) => [
        ...prev,
        { role: "assistant", text: reply.response, citations: reply.citations },
      ]);
      setBusy(false);
      if (ttsOn) void speak(reply.response);
      else setStatus("idle");
    } catch (err) {
      setBusy(false);
      setStatus("idle");
      setError(err instanceof Error ? err.message : "请求失败，请稍后再试");
    }
  }

  return (
    <div className="avatar-page">
      <header className="avatar-head">
        <div>
          <p className="avatar-eyebrow">E-DIOT · AVATAR LAB</p>
          <h1>数字人 · 记账助手</h1>
          <p className="avatar-sub">
            对话、语音、形象已经接上：说一句，它记下来、念出来，嘴也跟着动。
          </p>
        </div>
        <div className="avatar-head-actions">
          <button
            type="button"
            className={`avatar-tts${ttsOn ? " on" : ""}`}
            onClick={() => {
              setTtsOn((value) => !value);
              if (ttsOn) window.speechSynthesis?.cancel();
            }}
          >
            {ttsOn ? "🔊 语音开" : "🔇 语音关"}
          </button>
        </div>
      </header>

      <div className="avatar-toolbar">
        <div className="avatar-models" role="group" aria-label="选择数字人形象">
          <span>形象</span>
          {AVATAR_MODELS.map((model) => (
            <button
              key={model.id}
              type="button"
              className={`avatar-model${model.id === activeModel.id ? " on" : ""}`}
              aria-pressed={model.id === activeModel.id}
              onClick={() => chooseModel(model.id)}
            >
              {model.label}
              <small>{model.name}</small>
            </button>
          ))}
        </div>
        <span className="avatar-model-credit">形象：{activeModel.credit}</span>
      </div>

      <div className="avatar-layout">
        <section className={`avatar-stage ${status}`} aria-label="数字人形象">
          {live2d ? (
            <Live2DStage
              key={activeModel.id}
              status={status}
              levelRef={levelRef}
              onFail={() => setLive2d(false)}
              modelUrl={activeModel.url}
              fit={activeModel.fit}
              offsetY={activeModel.offsetY}
              offsetX={activeModel.offsetX}
              mouthParam={activeModel.mouthParam}
              calm={activeModel.calm}
            />
          ) : (
            <AvatarFigure />
          )}
          <div className="avatar-stage-foot">
            <span className="avatar-badge">{STATUS_LABEL[status]}</span>
            <span className="avatar-hint">
              {live2d ? `${activeModel.name} · Live2D` : "原型形象 · Live2D 不可用"}
            </span>
          </div>
        </section>

        <section className="avatar-chat">
          <div className="avatar-chat-head">
            <b>对话</b>
            <span>{turnCountLabel(turns.length)}</span>
          </div>

          <div className="avatar-turns" ref={listRef}>
            {turns.length === 0 && (
              <div className="avatar-empty">
                <p>说一句「午饭花了 38」，它会记下来，并念给你听。</p>
                <div className="avatar-quick">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button key={prompt} type="button" onClick={() => void send(prompt)}>
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((turn, index) => (
              <div key={`${index}-${turn.role}`} className={`avatar-turn ${turn.role}`}>
                <div className="avatar-bubble">{turn.text}</div>
                {turn.citations !== undefined && turn.citations.length > 0 && (
                  <ul className="avatar-citations">
                    {turn.citations.slice(0, 3).map((citation) => (
                      <li key={`${citation.category}-${citation.content.slice(0, 12)}`}>
                        <b>{citation.category}</b>
                        {citation.content.slice(0, 80)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {busy && <div className="avatar-typing">正在想怎么回…</div>}
            {error !== "" && <div className="avatar-error">{error}</div>}
          </div>

          <form
            className="avatar-input"
            onSubmit={(event) => {
              event.preventDefault();
              void send(input);
            }}
          >
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="说一句话，比如「午饭花了 38」"
              disabled={busy}
            />
            <button type="submit" disabled={busy || input.trim() === ""}>
              发送
            </button>
          </form>
          <p className="avatar-footnote">
            语音：Mao 用本机 MeloTTS 女声；Natori
            用浏览器中文男声（Kangkang）；不可用时回退默认语音。Live2D 加载失败会退回占位形象。
            加载失败会退回占位形象。
          </p>
        </section>
      </div>
    </div>
  );
}

function turnCountLabel(count: number): string {
  return count === 0 ? "还没开始" : `${String(count)} 条`;
}

/** 挑中文音色：Yaoyao 比 Huihui 自然，优先；其次 Xiaoxiao / Xiaoyi；都没有就用第一个 zh 音色 */
/** 等浏览器把音色列表加载出来；首次 getVoices() 可能是空数组 */
function loadVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const current = synth.getVoices();
  if (current.length > 0) return Promise.resolve(current);
  return new Promise((resolve) => {
    const timer = globalThis.setTimeout(() => {
      synth.onvoiceschanged = null;
      resolve(synth.getVoices());
    }, 1000);
    synth.onvoiceschanged = () => {
      globalThis.clearTimeout(timer);
      synth.onvoiceschanged = null;
      resolve(synth.getVoices());
    };
  });
}

function pickChineseVoice(
  voices: readonly SpeechSynthesisVoice[],
  gender: "female" | "male",
): SpeechSynthesisVoice | undefined {
  const zh = voices.filter((voice) => voice.lang.toLowerCase().startsWith("zh"));
  const preferred =
    gender === "male"
      ? ["Kangkang", "Yunxi", "Yunyang", "Yunjian", "Yunye", "Male"]
      : ["Yaoyao", "Xiaoxiao", "Xiaoyi", "Huihui", "Female"];
  for (const name of preferred) {
    const hit = zh.find((voice) => voice.name.includes(name));
    if (hit !== undefined) return hit;
  }
  return zh[0];
}

/** 去掉 emoji、markdown 和「～」，这些读出来很出戏 */
function toSpeechText(text: string): string {
  return (
    text
      // 说明：变体选择符（FE0F）不需要单独处理，但放在字符类里会被规则误判为组合字符
      // eslint-disable-next-line no-misleading-character-class
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
      .replace(/^\s*[-*•]\s*/gm, "")
      .replace(/^\s*\d+[.、)]\s*/gm, "")
      .replace(/[*_`#>]/g, "")
      .replace(/[～~]/g, "，")
      .replace(/\s*\n+\s*/g, "。")
      .replace(/([。，、；：])\1+/g, "$1")
      .replace(/\s+/g, " ")
      .replace(/^[，。；、\s]+/, "")
      .trim()
  );
}

/** 按中文标点切句；太短的句子并到下一句，免得一顿一顿 */
function splitSentences(text: string): string[] {
  const parts = text
    .split(/(?<=[。！？!?；;])/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const out: string[] = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length < 6) {
      out[out.length - 1] = last + part;
    } else {
      out.push(part);
    }
  }
  return out.length > 0 ? out : [text];
}

function AvatarFigure() {
  return (
    <svg className="avatar-figure" viewBox="0 0 360 440" role="img" aria-label="数字人原型">
      <defs>
        <linearGradient id="avatar-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2c332b" />
          <stop offset="100%" stopColor="#1c211d" />
        </linearGradient>
        <linearGradient id="avatar-jacket" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3a4138" />
          <stop offset="100%" stopColor="#252b25" />
        </linearGradient>
      </defs>
      <rect width="360" height="440" rx="24" fill="url(#avatar-bg)" />
      <circle cx="180" cy="126" r="118" fill="#c9f26b" opacity="0.08" />
      <ellipse cx="180" cy="392" rx="92" ry="16" fill="#0f1310" opacity="0.55" />

      <g className="avatar-breathe">
        <path d="M78 440c0-84 44-128 102-128s102 44 102 128Z" fill="url(#avatar-jacket)" />
        <path d="M150 312l30 38 30-38 16 12-46 58-46-58Z" fill="#c9f26b" opacity="0.85" />

        <ellipse cx="180" cy="230" rx="18" ry="20" fill="#e9c6a8" />
        <circle cx="180" cy="176" r="78" fill="#f1d3b8" />
        <path
          d="M102 168c0-56 34-86 78-86s78 30 78 86c-14-28-38-42-78-42s-64 14-78 42Z"
          fill="#242a25"
        />
        <path d="M104 166c2 30 10 48 20 60-22-10-30-34-20-60Z" fill="#242a25" />
        <path d="M256 166c-2 30-10 48-20 60 22-10 30-34 20-60Z" fill="#242a25" />

        <g className="avatar-eyes">
          <ellipse cx="152" cy="178" rx="7" ry="10" fill="#242a25" />
          <ellipse cx="208" cy="178" rx="7" ry="10" fill="#242a25" />
          <circle cx="154" cy="175" r="2.2" fill="#f6f3ea" />
          <circle cx="210" cy="175" r="2.2" fill="#f6f3ea" />
        </g>

        <ellipse cx="180" cy="214" rx="4" ry="3" fill="#d9a98b" opacity="0.8" />
        <ellipse className="avatar-mouth" cx="180" cy="232" rx="19" ry="5.5" fill="#8d4a43" />
      </g>

      <text x="24" y="36" fill="#c9f26b" fontSize="13" letterSpacing="3" fontFamily="monospace">
        E-DIOT AVATAR
      </text>
    </svg>
  );
}
