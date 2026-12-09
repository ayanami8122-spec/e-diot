# Live2D 形象来源与许可

本项目只保留 **VTuber 式、上半身、正面** 的两个高精度官方样例：

| 目录 | 模型 | 作者 / 来源 | 许可 |
| --- | --- | --- | --- |
| `mao_pro/` | Niziiro Mao (PRO) | Live2D Inc. · [官方 Sample Data](https://www.live2d.com/en/learn/sample/niziiro-mao/) | Live2D Free Material License |
| `natori/` | Jin Natori | Live2D Inc. · [官方 Sample Data](https://www.live2d.com/en/learn/sample/natori-jin/) | Live2D Free Material License |

两个模型都来自 Live2D 官方 Sample Data，按 **Free Material License Agreement + Live2D Cubism Sample Data Terms of Use** 使用。

## 使用范围

- 本项目是**非商业**课程作品，不收费、不带货、不接广告；
- Free Material License 允许 General User / Small-Scale Enterprise 在遵守条款的前提下用于商业或非商业创作；
- 保留 ReadMe、作者署名与官方来源标注；
- 不把模型文件单独打包、转售或当作素材库再分发；
- 公开仓库里带模型文件属于“作品内使用”，如担心分发边界，可改成启动时下载、仓库只留配置。

## 技术说明

- 运行时：Cubism 4 Core（`public/live2d/core/live2dcubismcore.js`）
- 渲染：`pixi.js` 6 + `pixi-live2d-display/cubism4`
- 口型：Mao 用 `ParamA`；Natori 用 `ParamMouthOpenY`
- 待机：Natori 自带 3 个 Idle 动作 + 表情 + 物理，属于“日常勉强可动”；Mao 保留原生眨眼、物理和表情
- 加载失败：自动回退到页面内的静态占位形象
