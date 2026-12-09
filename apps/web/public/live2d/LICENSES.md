# Live2D 形象来源与许可

本项目只保留 **VTuber 式、上半身、正面** 的形象：

| 目录 | 模型 | 作者 / 来源 | 许可 |
| --- | --- | --- | --- |
| `mao_pro/` | Niziiro Mao (PRO) | Live2D Inc. · [官方 Sample Data](https://www.live2d.com/en/learn/sample/niziiro-mao/) | Live2D Free Material License |
| `elaina/` | Elaina（伊蕾娜） | Live2D 绑定 @MNDIA · 模型包来自 [Sky33635/Elaina-Live2D-Desktop-Pet](https://github.com/Sky33635/Elaina-Live2D-Desktop-Pet) | **仅限非商业学习交流**；版权归原作者 |

## 关于伊蕾娜

- 角色出自《魔女之旅》（作者：白石定规 / 插画：あずーる）；
- Live2D 模型出处：模之屋《魔女之旅伊雷娜 live2d》，作者 **@MNDIA**；
- 原模型声明 **请勿用于商业用途**；本项目为课程作业，不收费、不带货、不接广告，符合非商业使用；
- 模型文件只随本项目做课堂演示，不单独打包、转售或作为素材库再分发；
- 如果原作者认为使用方式不妥，请告知，我们会立即移除。

## 使用范围

- 仅用于课程项目 / 作品演示，**不用于商业用途**；
- 不把模型文件单独打包、转售或作为素材库再分发；
- 页面上的形象名称与来源标注保留，方便评审和后续维护。

## 技术说明

- 运行时：Cubism 4 Core（`public/live2d/core/live2dcubismcore.js`）
- 渲染：`pixi.js` 6 + `pixi-live2d-display/cubism4`
- 口型：Mao 用 `ParamA`，Elaina 用 `ParamMouthOpenY`
- 防「伪人」：Elaina 关闭了自动眨眼 / 呼吸 / 物理（`calm` 模式），只保留嘴型驱动；Mao 保留原生眨眼和物理
- 加载失败：自动回退到页面内的静态占位形象
