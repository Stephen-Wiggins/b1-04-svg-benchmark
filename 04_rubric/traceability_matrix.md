# 需求 ↔ 素材 ↔ 参考实现 ↔ Rubric 溯源对应矩阵（Lumina Box）

| 需求演进轮次与条目 | 依赖输入素材 (`02_assets/`) | 参考实现模块 (`03_reference_solution/`) | 对应 Rubric 检查项 |
| :--- | :--- | :--- | :--- |
| Turn 1 · 胡桃木与琉璃星穹八音盒剧场 + 48T:16T:32T 齿轮与发条机械系 | `tokens.json`, `music_score.json`, `diagrams/storyboard.svg` | `src/App.tsx` (`buildGearPath`, `buildSpiralPath`, `#main-luminabox-svg`) | V-03, V-04, F-14 |
| Turn 1 · 16 音符乐谱驱动滚筒音钉、12 根弹性钢梳物理弯弹与折纸鹤展翼 | `music_score.json` (`notes`, `combTines`) | `src/App.tsx` (`data-comb-tine`, crane wing/neck transforms) | V-04, F-13, Q-03..Q-05 |
| Turn 1 · 确定性 8 秒时间线、中文剧情字幕与 5 阶段播控（含播放中切换续播） | `tokens.json` (`timeline.stages`), `music_score.json` (`stageDetails`) | `src/App.tsx` (`requestAnimationFrame`, `#timeline-scrubber`, `data-stage-bookmark`) | V-09, F-01..F-05 |
| Turn 2 · 4 大机械热点聚光、切热点联动阶段跳转及锁定帧对比 | `music_score.json` (`hotspots`) | `src/App.tsx` (`selectHotspot`, `HotspotMiniDiagram`, `hotspot-stage-sync-btn`) | V-05, V-08, F-06, F-07 |
| Turn 2 · 3 组透视叠加层开关与 `.svg`/`.json` 纯矢量导出 DOM 一致性 | `diagrams/storyboard.svg`, `music_score.json` | `src/App.tsx` (`XMLSerializer`, `data-svg-layer`) | V-07, F-08..F-11, Q-06, Q-07 |
| Turn 3 · 无障碍减弱动效、可选 Web Audio 铃音合成与双端零溢出 | `tokens.json` | `src/styles.css`, `src/App.tsx` (`playMusicBoxChime`, `data-reduced-motion`) | V-01, V-02, V-06, V-10..V-12, F-12, Q-01, Q-02, Q-08..Q-10 |
