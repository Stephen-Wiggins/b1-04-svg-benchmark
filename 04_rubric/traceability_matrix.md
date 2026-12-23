# 需求 ↔ 素材 ↔ 参考实现 ↔ Rubric 溯源对应矩阵

| 需求演进轮次与条目 | 依赖输入素材 (`02_assets/`) | 参考实现模块 (`03_reference_solution/`) | 对应 Rubric 检查项 |
| :--- | :--- | :--- | :--- |
| Turn 1 · 主 SVG 分子装配画布与 8 颗真实氨基酸（Met..Gln）+ eRF1 终止标 | `tokens.json`, `translation_sequence.json`, `diagrams/storyboard.svg` | `src/App.tsx` (`#main-biosynth-svg`, `peptide-chain`) | V-03, V-04, F-13, F-14, Q-03..Q-05 |
| Turn 1 · 5 阶段时间线播控、倍速与阶段书签跳转 | `tokens.json` (`timeline.stages`) | `src/App.tsx` (`requestAnimationFrame`, `#timeline-scrubber`) | V-09, F-01..F-05 |
| Turn 2 · SVG 聚光角标、迷你机制示意图、热点联动阶段跳转与锁定帧检视 | `tokens.json`, `translation_sequence.json` | `src/App.tsx` (`data-hotspot`, `selectHotspot`, `HotspotMiniDiagram`) | V-05, V-08, F-06, F-07 |
| Turn 2 · 3 组独立 SVG `<g>` 图层开关与 `.svg` 快照导出 | `diagrams/storyboard.svg` | `src/App.tsx` (`XMLSerializer`, `data-svg-layer`) | V-07, F-08..F-11, Q-06, Q-07 |
| Turn 3 · 减弱动效无障碍模式、实时 HUD 遥测与 0 溢出 | `tokens.json` | `src/styles.css`, `src/App.tsx` (`data-reduced-motion`) | V-01, V-02, V-06, V-10..V-12, F-12, Q-01, Q-02, Q-08..Q-10 |
