import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";

import "./avatar.css";

type StageStatus = "idle" | "thinking" | "talking";

interface Props {
  readonly status: StageStatus;
  /** 真实语音的音量（0–1）；有值就按它张嘴，没有就用程序化包络 */
  readonly levelRef?: MutableRefObject<number>;
  /** 加载失败或 WebGL 不可用时回调，由外层决定是否回退到 SVG 占位 */
  readonly onFail: () => void;
  /** 模型 model3.json 的 URL */
  readonly modelUrl: string;
  /** 相对容器高度的放大倍数，越大越「半身」 */
  readonly fit: number;
  /** 模型顶部偏移（px） */
  readonly offsetY: number;
  /** 模型水平偏移（px） */
  readonly offsetX?: number;
  /** model3.json 的 LipSync 参数；没有嘴的模型不传 */
  readonly mouthParam?: string;
  /** 关闭自动眨眼 / 呼吸 / 待机动作 / 物理，避免「一直眨眼」或抖动 */
  readonly calm?: boolean;
}

/**
 * Live2D 渲染层。
 *
 * - 只负责「画」：把 status 映射成待机动作 / 说话口型；
 * - 加载失败（模型 404、WebGL 不可用、Core 没加载）一律走 onFail，外层回退 SVG；
 * - Cubism Core 由 index.html 的 <script> 提供，pixi 与渲染库都用动态 import，
 *   任何一个失败都不会把整个页面带崩。
 */
export function Live2DStage({
  status,
  levelRef,
  onFail,
  modelUrl,
  fit,
  offsetY,
  offsetX = 0,
  mouthParam,
  calm = false,
}: Props) {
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
        host.appendChild(app.view);

        const model = await Live2DModel.from(modelUrl, { autoInteract: false });
        if (disposed) {
          model.destroy();
          app.destroy(true, { children: true });
          return;
        }

        app.stage.addChild(model);
        // 顶部对齐、放大到「半身」，头在上三分之一，脚自然裁掉
        model.anchor.set(0.5, 0);

        if (calm) {
          // 某些模型自带待机动作/眨眼节奏很奇怪，看起来像「伪人」。
          // calm 模式：关掉自动眨眼、呼吸和待机动作，保留物理让头发有轻微惯性；
          // 再用自己的慢速眨眼（4–7 秒一次）+ 极小幅度头部摆动，做到「日常勉强可动」。
          const internal = model.internalModel as unknown as {
            eyeBlink?: unknown;
            breath?: unknown;
            physics?: unknown;
            motionManager: { stopAllMotions: () => void; groups: { idle: string } };
          };
          internal.eyeBlink = undefined;
          internal.breath = undefined;
          internal.physics = undefined;
          internal.motionManager.stopAllMotions();
          internal.motionManager.groups.idle = "";
        }

        const applyLayout = (): void => {
          const w = app.renderer.width / app.renderer.resolution;
          const h = app.renderer.height / app.renderer.resolution;
          const rawH = model.internalModel.height || model.height;
          const scale = rawH > 0 ? (h / rawH) * fit : 0.06;
          model.scale.set(scale, scale);
          model.x = w / 2 + offsetX;
          model.y = offsetY;
        };
        applyLayout();

        const observer = new ResizeObserver(() => {
          const box = host.getBoundingClientRect();
          if (box.width === 0 || box.height === 0) return;
          app.renderer.resize(box.width, box.height);
          applyLayout();
        });
        observer.observe(host);

        // 说话时按音量包络张嘴；浏览器 TTS 拿不到音频流，只能程序化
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
          const envelope = talking
            ? Math.min(1, Math.max(level * 1.6, level > 0.01 ? 0 : procedural))
            : 0;
          mouth += (envelope - mouth) * 0.35;
          if (mouthParam !== undefined) {
            try {
              coreModel.setParameterValueById(mouthParam, mouth);
            } catch {
              /* 模型没有该参数时忽略 */
            }
          }
        };
        Ticker.shared.add(mouthTicker);

        // calm 模式：自己控制眨眼，4–7 秒一次，闭合约 0.2 秒；
        // 不依赖框架自动眨眼，避免模型出现「一直眨眼」的伪人感。
        let blinkTicker: ((delta: number) => void) | undefined;
        if (calm) {
          const eyeIds = ["ParamEyeLOpen", "ParamEyeROpen"];
          let countdown = 4 + Math.random() * 3;
          let elapsed = -1;
          blinkTicker = (delta: number): void => {
            const dt = Math.min(delta, 3) / 60;
            if (elapsed < 0) {
              countdown -= dt;
              if (countdown <= 0) elapsed = 0;
              return;
            }
            elapsed += dt;
            const t = elapsed;
            let value = 1;
            if (t < 0.07) {
              value = 1 - t / 0.07;
            } else if (t < 0.11) {
              value = 0;
            } else if (t < 0.19) {
              value = (t - 0.11) / 0.08;
            } else {
              value = 1;
              elapsed = -1;
              countdown = 4 + Math.random() * 3;
            }
            for (const id of eyeIds) {
              try {
                coreModel.setParameterValueById(id, value);
              } catch {
                /* 模型没有该参数时忽略 */
              }
            }
          };
          Ticker.shared.add(blinkTicker);
        }

        // calm 模式：极小幅度、慢速的头部/身体摆动，像「 barely alive 」而不是抖
        let swayTicker: ((delta: number) => void) | undefined;
        if (calm) {
          let phase = Math.random() * Math.PI * 2;
          swayTicker = (delta: number): void => {
            phase += Math.min(delta, 3) / 60;
            const values: readonly (readonly [string, number])[] = [
              ["ParamAngleX", Math.sin(phase * 0.55) * 0.45],
              ["ParamAngleY", Math.sin(phase * 0.37 + 1.3) * 0.3],
              ["ParamAngleZ", Math.sin(phase * 0.47 + 0.7) * 0.2],
              ["ParamBodyAngleX", Math.sin(phase * 0.41 + 0.2) * 0.25],
            ];
            for (const [id, value] of values) {
              try {
                coreModel.setParameterValueById(id, value);
              } catch {
                /* 模型没有该参数时忽略 */
              }
            }
          };
          Ticker.shared.add(swayTicker);
        }

        cleanup = () => {
          observer.disconnect();
          Ticker.shared.remove(mouthTicker);
          if (blinkTicker !== undefined) Ticker.shared.remove(blinkTicker);
          if (swayTicker !== undefined) Ticker.shared.remove(swayTicker);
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
  }, [modelUrl, fit, offsetX, offsetY, mouthParam, calm]);

  return <div className="avatar-live2d" ref={hostRef} />;
}
