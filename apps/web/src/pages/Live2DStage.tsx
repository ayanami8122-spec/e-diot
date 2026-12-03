import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";

import "./avatar.css";

type StageStatus = "idle" | "thinking" | "talking";

const MODEL_URL = "/live2d/mao_pro/runtime/mao_pro.model3.json";
/** 模型自带的唇形参数（model3.json 的 LipSync 组） */
const MOUTH_PARAM = "ParamA";

interface Props {
  readonly status: StageStatus;
  /** 真实语音的音量（0–1）；有值就按它张嘴，没有就用程序化包络 */
  readonly levelRef?: MutableRefObject<number>;
  /** 加载失败或 WebGL 不可用时回调，由外层决定是否回退到 SVG 占位 */
  readonly onFail: () => void;
}

/**
 * Live2D 渲染层。
 *
 * - 只负责「画」：把 status 映射成待机动作 / 说话口型；
 * - 加载失败（模型 404、WebGL 不可用、Core 没加载）一律走 onFail，外层回退 SVG；
 * - Cubism Core 由 index.html 的 <script> 提供，pixi 与渲染库都用动态 import，
 *   任何一个失败都不会把整个页面带崩。
 */
export function Live2DStage({ status, levelRef, onFail }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const statusRef = useRef<StageStatus>(status);
  const failRef = useRef(onFail);
  const levelRefRef = useRef(levelRef);

  statusRef.current = status;
  failRef.current = onFail;
  levelRefRef.current = levelRef;

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return;

    let disposed = false;
    let cleanup: (() => void) | undefined;

    void (async () => {
      try {
        const rect = host.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) throw new Error("舞台尺寸为 0");

        const [{ Application, Ticker }, { Live2DModel }] = await Promise.all([
          import("pixi.js"),
          import("pixi-live2d-display/cubism4"),
        ]);
        if (disposed) return;

        Live2DModel.registerTicker(Ticker);

        const app = new Application({
          width: rect.width,
          height: rect.height,
          backgroundAlpha: 0,
          antialias: true,
          autoDensity: true,
          resolution: Math.min(2, globalThis.devicePixelRatio ?? 1),
        });
        host.appendChild(app.view as HTMLCanvasElement);

        const model = await Live2DModel.from(MODEL_URL, { autoInteract: false });
        if (disposed) {
          model.destroy();
          app.destroy(true, { children: true });
          return;
        }

        app.stage.addChild(model);
        // 顶部对齐、放大到「半身」，头在上三分之一，脚自然裁掉
        model.anchor.set(0.5, 0);

        // 以模型画布高度为基准放大 1.62 倍，取上半身
        const fit = (): void => {
          const w = app.renderer.width / app.renderer.resolution;
          const h = app.renderer.height / app.renderer.resolution;
          const rawH = model.internalModel.height || model.height;
          const scale = rawH > 0 ? (h / rawH) * 1.62 : 0.06;
          model.scale.set(scale, scale);
          model.x = w / 2;
          model.y = 6;
        };
        fit();

        const observer = new ResizeObserver(() => {
          const box = host.getBoundingClientRect();
          if (box.width === 0 || box.height === 0) return;
          app.renderer.resize(box.width, box.height);
          fit();
        });
        observer.observe(host);

        // 说话时按音量包络张嘴（浏览器 TTS 拿不到音频流，只能程序化）
        const coreModel = model.internalModel.coreModel as unknown as {
          setParameterValueById: (id: string, value: number) => void;
        };
        let mouth = 0;
        let phase = 0;

        const mouthTicker = (delta: number): void => {
          const dt = Math.min(delta, 3);
          const talking = statusRef.current === "talking";
          phase += dt / 60;
          // 有真实音量就跟着音量走，否则退回程序化开合
          const level = levelRefRef.current?.current ?? 0;
          const open = Math.max(0, Math.sin(phase * 13.5));
          const amp = 0.55 + 0.45 * Math.sin(phase * 2.3);
          const procedural = Math.min(1, open ** 1.4 * amp + 0.08);
          const envelope = talking ? Math.min(1, Math.max(level * 1.6, level > 0.01 ? 0 : procedural)) : 0;
          mouth += (envelope - mouth) * 0.35;
          try {
            coreModel.setParameterValueById(MOUTH_PARAM, mouth);
          } catch {
            /* 模型没有该参数时忽略 */
          }
        };
        Ticker.shared.add(mouthTicker);

        cleanup = () => {
          observer.disconnect();
          Ticker.shared.remove(mouthTicker);
          model.destroy();
          app.destroy(true, { children: true });
        };
      } catch (err) {
        if (!disposed) {
          console.warn("[avatar] Live2D 加载失败，回退到占位形象", err);
          failRef.current();
        }
      }
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, []);

  return <div className="avatar-live2d" ref={hostRef} />;
}
