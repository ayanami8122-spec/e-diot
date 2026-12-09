# 语音：MeloTTS（女声）+ Kokoro（男声）

数字人页按形象选音色：Mao 女声，Natori 男声。两个引擎都是**开源、本地**，不依赖云端；失败时回退浏览器语音（Kangkang / Yaoyao）。

## 为什么不是一个模型

| 引擎 | 许可 | 中文音色 | 速度 | 用途 |
| --- | --- | --- | --- | --- |
| **MeloTTS** `vits-melo-tts-zh_en` | MIT（MyShell.ai） | 只有 1 个女声 | 快，CPU 约 1–2 秒/句 | Mao 女声 |
| **Kokoro-82M v1.1-zh** | Apache-2.0（hexgrad） | 55 女 + 45 男 | 慢一些，CPU 约 1.5–2× 实时 | Natori 男声 |

MeloTTS 的中文模型 README 明确写了单女声；所以男声改用 Kokoro。Kokoro 说话人 ID：

- `3–57`：中文女声（`zf_001` … `zf_099`）
- `58–102`：中文男声（`zm_009` … `zm_100`）
- 当前 Natori 用 `59`（`zm_010`），Mao 仍用 MeloTTS `sid=0`

## 模型文件

模型体积较大，不放在 Git 仓库里，放到本地 `_models/`：

```text
_models/
├── melo/vits-melo-tts-zh_en/          # MeloTTS，MIT
│   ├── model.onnx
│   ├── lexicon.txt / tokens.txt / dict / date.fst / number.fst
└── kokoro/kokoro-int8-multi-lang-v1_1/ # Kokoro，Apache-2.0
    ├── model.int8.onnx
    ├── voices.bin / tokens.txt
    ├── lexicon-us-en.txt / lexicon-zh.txt
    └── espeak-ng-data/
```

Kokoro 下载：

```powershell
# 约 147 MB，int8 量化版
Invoke-WebRequest `
  https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_1.tar.bz2 `
  -OutFile kokoro-int8-multi-lang-v1_1.tar.bz2
# Windows 自带 tar 不支持 bz2，用 Python：
python -c "import tarfile; tarfile.open('kokoro-int8-multi-lang-v1_1.tar.bz2','r:bz2').extractall('.')"
```

MeloTTS 的 ONNX 模型可从 MeloTTS / sherpa-onnx 的模型发布页获取；仓库里的
`_models/melo/vits-melo-tts-zh_en` 是之前已经转换好的版本。

## 环境变量

`apps/api/.env.local`（或仓库根 `.env.local`）：

```dotenv
TTS_PYTHON=C:\...\_tools\tts-venv\Scripts\python.exe
TTS_SCRIPT=C:\...\e-diot-main\services\tts\tts_worker.py
TTS_MODEL_DIR=C:\...\_models\melo\vits-melo-tts-zh_en
TTS_KOKORO_MODEL_DIR=C:\...\_models\kokoro\kokoro-int8-multi-lang-v1_1
TTS_MALE_SID=59
```

`TTS_PYTHON` 需要安装 `sherpa-onnx`（当前 venv 已装）。`TTS_SPEED=0.88` 只影响 MeloTTS；Kokoro 在 API 里固定 `0.95`。

## 接口

`POST /api/v1/tts`：

```json
{ "text": "今天午饭记好了，一共 38 元。", "voice": "female" }
```

- `voice=female` → MeloTTS `sid=0`
- `voice=male` → Kokoro `sid=59`
- 返回 `audio/wav`；按 `voice + text` 缓存 40 条。
- 失败返回 503 + `TTS_UNAVAILABLE`，前端回退浏览器语音。

## 已知取舍

- Kokoro 男声质量更好，但 CPU 上比 MeloTTS 慢（约 1.5–2× 实时）；长回复会更明显。
- MeloTTS 女声快，但只有一个音色，不能做“不同女角色不同声线”。
- 两个模型都常驻在同一个 Python worker 里，启动约 7 秒；API 启动时会预热。
- 如果现场机器没有模型/显存不足，删除 `TTS_KOKORO_MODEL_DIR` 即可让男声回退浏览器 Kangkang。
