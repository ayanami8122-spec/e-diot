/**
 * 数字人形象目录。
 *
 * 全部为 Live2D 官方样例模型（Free Material License），来源与许可见
 * `public/live2d/LICENSES.md`。模型文件放在 `public/live2d/<id>/`，
 * `url` 指向各自的 `.model3.json`。
 */

export interface AvatarModel {
  readonly id: string;
  /** 展示名（英文） */
  readonly name: string;
  /** 中文短标签，用在切换按钮上 */
  readonly label: string;
  readonly url: string;
  /** 相对容器高度的放大倍数：越大越「半身」 */
  readonly fit: number;
  /** 模型顶部偏移（px） */
  readonly offsetY: number;
  /** 模型水平偏移（px），用来把画面偏左/偏右的模型拉回中间 */
  readonly offsetX?: number;
  /** 模型 model3.json 里 LipSync 组使用的嘴部参数；没有嘴就不传 */
  readonly mouthParam?: string;
}

export const DEFAULT_AVATAR_MODEL: AvatarModel = {
  id: "mao",
  name: "Niziiro Mao",
  label: "魔女",
  url: "/live2d/mao_pro/runtime/mao_pro.model3.json",
  fit: 1.62,
  offsetY: 6,
  mouthParam: "ParamA",
};

export const AVATAR_MODELS: readonly AvatarModel[] = [
  DEFAULT_AVATAR_MODEL,
  {
    id: "hiyori",
    name: "Hiyori",
    label: "元气",
    url: "/live2d/hiyori/Hiyori.model3.json",
    fit: 1.45,
    offsetY: 0,
    mouthParam: "ParamMouthOpenY",
  },
  {
    id: "mark",
    name: "Mark",
    label: "男生",
    url: "/live2d/mark/Mark.model3.json",
    fit: 1.2,
    offsetY: 0,
    mouthParam: "ParamMouthOpenY",
  },
  {
    id: "rice",
    name: "Rice",
    label: "书卷",
    url: "/live2d/rice/Rice.model3.json",
    fit: 1.2,
    offsetY: -6,
    offsetX: -105,
  },
];

export function isAvatarModelId(value: string): boolean {
  return AVATAR_MODELS.some((model) => model.id === value);
}
