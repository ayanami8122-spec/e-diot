"""常驻 TTS worker：MeloTTS（女声）+ Kokoro v1.1-zh（男声）。

用法：
  python tts_worker.py --serve --melo-dir <MeloTTS目录> [--kokoro-dir <Kokoro目录>]

stdin 逐行 JSON：
  {"id": 1, "text": "...", "out": "C:/x.wav", "engine": "melo"|"kokoro", "sid": 0, "speed": 0.9}

stdout 逐行 JSON：
  {"ready": true} 或 {"id": 1, "ok": true, "duration": 4.1}
"""

import argparse
import json
import sys
import wave

import numpy as np
import sherpa_onnx


def build_melo(model_dir: str, threads: int = 2) -> "sherpa_onnx.OfflineTts":
    config = sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(
            vits=sherpa_onnx.OfflineTtsVitsModelConfig(
                model=f"{model_dir}/model.onnx",
                lexicon=f"{model_dir}/lexicon.txt",
                tokens=f"{model_dir}/tokens.txt",
                dict_dir=f"{model_dir}/dict",
            ),
            num_threads=threads,
            provider="cpu",
        ),
        # phone.fst 会把汉字展开成音素名，导致语速被拉长；只留日期/数字规则
        rule_fsts=f"{model_dir}/date.fst,{model_dir}/number.fst",
        max_num_sentences=1,
    )
    if not config.validate():
        raise RuntimeError("MeloTTS 模型配置校验失败")
    return sherpa_onnx.OfflineTts(config)


def build_kokoro(model_dir: str, threads: int = 4) -> "sherpa_onnx.OfflineTts":
    config = sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(
            kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(
                model=f"{model_dir}/model.int8.onnx",
                voices=f"{model_dir}/voices.bin",
                tokens=f"{model_dir}/tokens.txt",
                data_dir=f"{model_dir}/espeak-ng-data",
                lexicon=f"{model_dir}/lexicon-us-en.txt,{model_dir}/lexicon-zh.txt",
            ),
            num_threads=threads,
            provider="cpu",
        ),
        max_num_sentences=1,
    )
    if not config.validate():
        raise RuntimeError("Kokoro 模型配置校验失败")
    return sherpa_onnx.OfflineTts(config)


def synth_to_wav(
    tts: "sherpa_onnx.OfflineTts", text: str, out_path: str, sid: int, speed: float
) -> float:
    audio = tts.generate(text, sid=sid, speed=speed)
    samples = np.asarray(audio.samples, dtype=np.float32)
    if samples.size == 0:
        raise RuntimeError("合成结果为空")
    peak = float(np.max(np.abs(samples)))
    if peak > 0:
        samples = samples / max(1.0, peak)
    # 前后补静音：浏览器/播放设备起播有几十毫秒延迟，不补会咬掉第一个字
    rate = audio.sample_rate
    samples = np.concatenate(
        [
            np.zeros(int(0.18 * rate), dtype=np.float32),
            samples,
            np.zeros(int(0.10 * rate), dtype=np.float32),
        ]
    )
    with wave.open(out_path, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes((samples * 32767).astype(np.int16).tobytes())
    return samples.size / rate


def serve(melo_dir: str | None, kokoro_dir: str | None, speed: float) -> None:
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")

    melo = build_melo(melo_dir) if melo_dir else None
    kokoro = build_kokoro(kokoro_dir) if kokoro_dir else None
    if melo is None and kokoro is None:
        raise RuntimeError("至少配置一个 TTS 模型目录")

    # 预热：Melo 走一次短句；Kokoro 首次加载/图优化较慢，也预热一次
    if melo is not None:
        melo.generate("你好。", sid=0, speed=speed)
    if kokoro is not None:
        kokoro.generate("你好。", sid=59, speed=0.95)

    print(json.dumps({"ready": True}), flush=True)

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            engine = str(req.get("engine", "melo"))
            tts = kokoro if engine == "kokoro" else melo
            if tts is None:
                raise RuntimeError(f"未配置 {engine} 模型")
            sid = int(req.get("sid", 0))
            duration = synth_to_wav(
                tts,
                str(req["text"]),
                str(req["out"]),
                sid,
                float(req.get("speed", speed)),
            )
            print(
                json.dumps({"id": req.get("id"), "ok": True, "duration": round(duration, 2)}),
                flush=True,
            )
        except Exception as exc:  # noqa: BLE001 - 单条失败不能拖垮常驻进程
            print(
                json.dumps(
                    {"id": req.get("id"), "ok": False, "error": str(exc)[:300]},
                    ensure_ascii=False,
                ),
                flush=True,
            )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--melo-dir")
    parser.add_argument("--kokoro-dir")
    parser.add_argument("--speed", type=float, default=0.92)
    parser.add_argument("--serve", action="store_true")
    args = parser.parse_args()

    if not args.serve:
        parser.error("目前只支持 --serve 常驻模式")

    serve(args.melo_dir, args.kokoro_dir, args.speed)


if __name__ == "__main__":
    main()
