# 需求 ↔ 素材 ↔ 参考实现 ↔ Rubric 溯源对应矩阵（BioSynth Helix）

| 需求演进轮次与条目 | 依赖输入素材 (`02_assets/`) | 参考实现模块 (`03_reference_solution/`) | 对应 Rubric 检查项 |
| :--- | :--- | :--- | :--- |
| Turn 1 · 3D 体积感 `80S (60S+40S)` 核糖体剖面、mRNA 丝带与三叶草 tRNA | `tokens.json`, `translation_sequence.json`, `diagrams/storyboard.svg` | `src/App.tsx` (`#main-biosynth-svg`, `buildTrnaCloverPath`) | V-03, V-04, F-09, F-14 |
| Turn 1 · 三维螺旋生长多肽链与 `UGA -> eRF1` 分子剪刀释放 | `translation_sequence.json` (`codingCodons`, `stopCodon`) | `src/bio3d.ts` (`buildPolypeptide3D`, depth sort) | V-07, F-08, F-12, Q-06 |
| Turn 1 · 8s 确定性剧本、选 A 切段暂停、切页恢复与 C1 平滑曲线 | `tokens.json` (`timeline.stages`), `translation_sequence.json` | `src/App.tsx` (`jumpToTime`, `visibilitychange`), `src/bio3d.ts` | V-09, F-01..F-05, Q-03..Q-05 |
| Turn 2 · 4 大生物热点、去工程化极简科普与 `.svg`/`.json` 纯矢量导出 | `translation_sequence.json` (`hotspots`), `diagrams/storyboard.svg` | `src/App.tsx` (`HotspotMiniDiagram`, `XMLSerializer`) | V-01, V-05, V-08, F-06, F-07, F-11, F-13, Q-07 |
| Turn 3 · 无障碍减弱动画模式、像素级对比度与跨端零溢出 | `tokens.json` | `src/styles.css`, `src/App.tsx` (`data-reduced-motion`) | V-02, V-06, V-10..V-12, F-10, Q-01, Q-02, Q-08..Q-10 |
