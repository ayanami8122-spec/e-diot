# Live2D 形象来源与许可

本项目里的 Live2D 模型都是 **Live2D Inc. 官方样例模型**，按
[Live2D Free Material License Agreement](https://www.live2d.com/en/download/sample-data/)
使用；模型版权归 Live2D Inc. 所有，项目只做集成与演示，不主张模型版权。

| 目录 | 模型 | 作者 | 来源 |
| --- | --- | --- | --- |
| `mao_pro/` | Niziiro Mao (PRO) | Live2D Inc. | Live2D 官方 Sample Data |
| `hiyori/` | Hiyori | Live2D Inc. | [CubismWebSamples](https://github.com/Live2D/CubismWebSamples/tree/develop/Samples/Resources/Hiyori) |
| `mark/` | Mark | Live2D Inc. | [CubismWebSamples](https://github.com/Live2D/CubismWebSamples/tree/develop/Samples/Resources/Mark) |
| `rice/` | Rice | Live2D Inc. | [CubismWebSamples](https://github.com/Live2D/CubismWebSamples/tree/develop/Samples/Resources/Rice) |

## 使用范围

- 仅用于课程项目 / 作品演示；
- 不把模型文件单独打包、转售或作为素材库再分发；
- 商用或对外发布前，请重新阅读并遵守 Live2D 的最新许可条款；
- 页面上的形象名称与来源标注保留，方便评审和后续维护。

## 技术说明

- 运行时：Cubism 4 Core（`public/live2d/core/live2dcubismcore.js`）
- 渲染：`pixi.js` 6 + `pixi-live2d-display/cubism4`
- 口型：优先读模型 `model3.json` 的 `LipSync` 参数（Mao 用 `ParamA`，Hiyori / Mark 用 `ParamMouthOpenY`）；Rice 没有嘴部参数，只做形象展示
- 加载失败：自动回退到页面内的静态占位形象
