# S-B1-04｜Lumina Box：星曜发条八音盒与机械纸鹤剧场（Visual Coding · SVG 与动画题）

> 本仓库为 ClawHunt `[客户代发] 数据采集试点 B1-04/08｜Visual Coding：SVG 与动画题`（`#8227`）完整标准评测题包，在单一公开仓内齐备 **原始需求、输入素材、可运行参考成品、三维客观 Rubric** 四部分，100% 原创矢量工艺资产与代码，无任何第三方受限资源。

---

## 一、四部分标准目录结构

| 目录 / 文件 | 用途说明 |
| :--- | :--- |
| `01_prompt/prompt_evolution.md` | 真实委托口吻的三轮需求演进（Turn 1 八音盒立体剖面+齿轮齿比+钢梳物理弯曲+折纸鹤动效 → Turn 2 热点联动阶段跳转+可选辅助图层+纯矢量导出 → Turn 3 温润展纸版面+减弱动效无障碍+Web Audio铃音） |
| `02_assets/` | `tokens.json`、`music_score.json`（16 音符乐谱与齿比/热点参数）、`diagrams/storyboard.svg`、`PROVENANCE_AND_LICENSE.md`（CC0-1.0 / MIT 明确授权训练与改写） |
| `03_reference_solution/` | React 19 + TS + Vite 6 程序化机械八音盒 SVG 动画引擎与交互工坊 |
| `04_rubric/` | `rubric.json` & `RUBRIC.md`（视觉 12 项 + 功能 14 项 + 定量 10 项 = `36` 项客观「是/否」检查）、`traceability_matrix.md`、`evaluate.mjs` |
| `docs/screenshots/` | 拨弦高潮帧、鹤翼全展帧、锁定帧、390px 手机吸顶与各状态实渲截图 |

---

## 二、在干净环境中一键构建与运行

```bash
cd 03_reference_solution
npm ci
npm run typecheck
npm run build
npm run preview   # http://127.0.0.1:4175
```

运行 36 项无头浏览器自动化评测（需先构建或直接在 `03_reference_solution` 下运行，脚本也会自动触发类型检查与生产构建）：
```bash
cd 03_reference_solution
node ../04_rubric/evaluate.mjs
```
