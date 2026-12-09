# Live2D 形象来源与许可

本项目里的 Live2D 模型都是 **Live2D Inc. 官方样例模型**，按
[Live2D Free Material License Agreement](https://www.live2d.com/en/download/sample-data/)
使用；模型版权归 Live2D Inc. 所有，项目只做集成与演示，不主张模型版权。

| 目录 | 模型 | 作者 | 来源 |
| --- | --- | --- | --- |
| `mao_pro/` | Niziiro Mao (PRO) | Live2D Inc. | [Live2D 官方 Sample Data](https://www.live2d.com/en/learn/sample/niziiro-mao/) |
| `shizuku/` | Shizuku | Live2D Inc. | [Live2D 官方 Sample Data](https://www.live2d.com/en/learn/sample/shizuku/) |

## 选型标准

只保留 **VTuber 式、上半身、正面** 的模型：Mao 是半身正面，Shizuku 是上半身正面。
Hiyori / Rice / Miara 等全身站姿模型、Mark 等低精度模型、Kei 等胸像模型已移除，避免风格和精度不一致。

## 使用范围

- 仅用于课程项目 / 作品演示；
- 不把模型文件单独打包、转售或作为素材库再分发；
- 商用或对外发布前，请重新阅读并遵守 Live2D 的最新许可条款；
- 页面上的形象名称与来源标注保留，方便评审和后续维护。

## 技术说明

- 运行时：Cubism 4 Core（`public/live2d/core/live2dcubismcore.js`）
- 渲染：`pixi.js` 6 + `pixi-live2d-display/cubism4`
- 口型：Mao 用 `ParamA`，Shizuku 用 `PARAM_MOUTH_OPEN_Y`（模型自带的 LipSync 参数）
- 加载失败：自动回退到页面内的静态占位形象
