# S-B1-04｜BioSynth Helix 交互式 SVG 分子装配动画实验室评测题（Visual Coding · SVG 与动画题）

> 本仓库为 ClawHunt `[客户代发] 数据采集试点 B1-04/08｜Visual Coding：SVG 与动画题`（`#8227`）完整标准评测题包，在单一公开仓内齐备 **原始需求、输入素材、可运行参考成品、三维客观 Rubric** 四部分，100% 原创矢量资产与代码。

---

## 一、四部分标准目录结构

| 目录 / 文件 | 用途说明 |
| :--- | :--- |
| `01_prompt/prompt_evolution.md` | 真实委托口吻的多轮需求演进（Turn 1 8s/5阶段矢量画布 → Turn 2 SVG热点/图层开关/`.svg`快照导出 → Turn 3 减弱动效无障碍与实时 HUD） |
| `02_assets/` | `tokens.json`、`diagrams/storyboard.svg` 及 `PROVENANCE_AND_LICENSE.md`（CC0-1.0 / MIT，明确授权 AI 训练与改写） |
| `03_reference_solution/` | React 19 + TS + Vite 6 程序化 SVG 动画引擎与关键帧时间线实验室 |
| `04_rubric/` | `rubric.json` & `RUBRIC.md`（视觉 12 项 + 功能 14 项 + 定量 10 项 = `36` 项是/否条件）、`traceability_matrix.md`、`evaluate.mjs` |
| `docs/screenshots/` | 舞台 4.0s 态、Termination 阶段态、ATP 热点+减弱动效态、390px 移动端实渲图 |

---

## 二、在干净环境中一键构建与运行

```bash
cd 03_reference_solution
npm ci
npm run typecheck
npm run build
npm run preview   # http://127.0.0.1:4175
```

运行 36 项无头浏览器自动化评测（需位于 `03_reference_solution` 目录下执行）：
```bash
node ../04_rubric/evaluate.mjs
```
