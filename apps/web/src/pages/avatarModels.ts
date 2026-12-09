/**
 * 数字人形象目录。
 *
 * 只保留「VTuber 式、上半身、正面」的官方样例模型：
 * - Niziiro Mao (PRO)：半身，正面，细节最完整；
 * - Jin Natori：上半身，正面，商业游戏级精度。
 * 两者都在 Live2D Free Material License 下使用，来源与许可见
 * `public/live2d/LICENSES.md`。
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
  /** 关闭自动眨眼 / 呼吸 / 待机动作 / 物理，避免模型出现「一直眨眼」或抖动 */
  readonly calm?: boolean;
  /** 页面上的来源标注 */
  readonly credit: string;
  /** 语音性别：Mao 女声，Natori 男声 */
  readonly voice: "female" | "male";
}

export const DEFAULT_AVATAR_MODEL: AvatarModel = {
  id: "mao",
  name: "Niziiro Mao",
  label: "魔女",
  url: "/live2d/mao_pro/runtime/mao_pro.model3.json",
  fit: 1.62,
  offsetY: 6,
  mouthParam: "ParamA",
  credit: "Live2D 官方样例 · Free Material License",
  voice: "female",
};

export const AVATAR_MODELS: readonly AvatarModel[] = [
  DEFAULT_AVATAR_MODEL,
  {
    id: "natori",
    name: "Natori",
    label: "执事",
    url: "/live2d/natori/Natori.model3.json",
    fit: 1.8,
    offsetY: 0,
    mouthParam: "ParamMouthOpenY",
    credit: "Live2D 官方样例 · Free Material License",
    voice: "male",
  },
];

export function isAvatarModelId(value: string): boolean {
  return AVATAR_MODELS.some((model) => model.id === value);
}
