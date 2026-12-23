# 原始需求与多轮需求演进（BioSynth Helix · 交互式 SVG 矢量绘制与时间线动画实验室）

> 题型：`Visual Coding — SVG 与动画题`（S-B1-04）  
> 模拟面向科普教育与生物科技展示平台的多轮 SVG 矢量编排与交互式时间线动画开发委托（共 3 轮演进，输入数据由 `02_assets/tokens.json` 与 `02_assets/translation_sequence.json` 驱动）。

---

## Turn 1｜初始委托：全矢量主画布、5 阶段时间线动画与播放控制（v1）

我们需要一款名为 **BioSynth Helix Lab** 的纯矢量可交互动画展示页面，通过精细 SVG 绘制分子装配流水线（mRNA 编码带、核糖体大小亚基、tRNA 转运臂、逐步生长的多肽链珠串及 ATP 能量粒子），并对照 `02_assets/diagrams/storyboard.svg` 交付：

1. **主 SVG 交互舞台（`viewBox="0 0 900 480"`）**：
   - 完整绘制真核 `80S (60S + 40S)` 核糖体翻译流水线规范化 SVG 矢量要素：核糖体 `60S / 40S` 双亚基腔体与 `E / P / A` 三位点槽、mRNA 双链轨迹路径（`stroke-dasharray` / `stroke-dashoffset` 行进感，含 8 组编码密码子 `AUG..CAG` 与 1 组独立虚线 `UGA` 终止密码子）、动态定位的 tRNA 转运臂旋转角度、按时间进度逐颗生长的 8 颗真实多肽氨基酸螺旋链（`Met..Gln`，由 `0` 颗渐增至 `8` 颗）、终止阶段独立停靠的真核释放因子 `eRF1` 菱形信号标（识别 `UGA`，与肽链计数严格分离），以及 ATP 能量脉冲光环与催化弧线。
2. **确定性 8 秒时间线与播控面板**：
   - 划分 5 个具名关键帧阶段（前四段采用左闭右开 `[start, end)`，末段 `Termination` 闭区间包含 `8.0s`）：`Initiation [0.0, 1.5)`、`Docking [1.5, 3.2)`、`PeptideBond [3.2, 5.0)`、`Translocation [5.0, 6.6)`、`Termination [6.6, 8.0]`；
   - 提供时间轴滑块（`0.0s` 到 `8.0s`，步长 `0.1s`；手动拖拽至 `8.0s` 保持终帧画面）、`播放 / 暂停` 按钮（跨越 `8.0s` 时按余数循环续播，不丢帧间余量；暂停后保持当前时刻）、`重置到 0.0s` 按钮、倍速切换（`0.5x` / `1x` / `2x`）以及直接点击 5 个阶段书签跳转至对应时间点（`0.4s / 2.2s / 4.0s / 5.8s / 7.4s`）。

---

## Turn 2｜客户追评与演进需求：矢量热点触发器、图层开关与 SVG 帧快照导出（v2）

评审团队希望访客不仅观看动画，还能直接与 SVG 图元交互调试并导出矢量帧：

1. **可点击 SVG 器官热点触发器与聚光瞄准系统（Spotlight + 联动阶段跳转）**：
   - 为舞台上的核心组件（`mRNA Ribbon`、`Ribosome Core`、`tRNA Arm`、`ATP Channel`）绑定悬停与点击事件，开启「热点聚光」时未选中组件自动降亮度（`34%` 聚光对比），选中组件触发脉冲光环、工程角标准星（Target Reticle）与舞台左上角动态追踪标签（`FOCUS: ...`）；
   - 右侧「生物机制热点检视器」默认开启「切热点跳阶段」联动：切换 `MRNA / TRNA / RIBOSOME / ATP` 无论处于暂停还是播放态，均立即将时间轴跳转至对应机理典型阶段（`Initiation 0.4s / Docking 2.2s / PeptideBond 4.0s / Translocation 5.8s`），并支持点击开关锁定当前帧对比四态；同时整卡主题染色、内嵌专属动态 SVG 示意图（`HotspotMiniDiagram`）及 3 项实时定量参数胶囊同步更新，且在 `390×844` 移动端保持顶部 SVG 舞台吸顶（`position: sticky`）。
2. **图层可见性开关（Stage Layer Toggles）**：
   - 新增 3 个独立 SVG `<g>` 图层复选/切换按钮：`氢键网络（Hydrogen Bonds）`、`能量矢量箭头（Energy Vectors）`、`几何标注网格（Annotation Grid）`，点击立即控制对应 SVG `<g>` 图层的显隐状态。
3. **当前帧纯 SVG 源码导出 + 关键帧规格 JSON 导出**：
   - 点击「导出当前帧 .svg」与「导出规格 .json」统一输出两位小数时间戳（`biosynth-frame-X.XXs.svg` 与 `biosynth-spec-X.XXs.json`），严格保证 `<svg>` 的 `data-time-sec`、网格时间标注、`stage`、`aminoAcids`、`terminationFactorActive` 与 JSON 规格字段在任意暂停时刻（含 `1.46s` 等边界近邻点）完全一致；其中 `activeCodon` 明确区分编码密码子（`kind="amino_acid"`, `aa="Met".."Gln"`, `releaseFactor=null`）与终止密码子（`kind="stop_codon"`, `aa=null`, `releaseFactor="eRF1"`），避免下游混淆释放因子与氨基酸。

---

## Turn 3｜终稿收口演进：无障碍减弱动效模式、实时 SVG 遥测指标与跨端零溢出（v3）

为满足教育机构 WCAG 无障碍与跨设备展示验收标准，追加第 3 轮收口条件：

1. **减弱动效无障碍模式（Reduced Motion Mode）**：
   - 提供显式「减弱动效模式」切换开关（并支持在 `data-reduced-motion` 属性反映状态）：开启后立即停止自动播放循环与背景连续粒子脉冲闪烁，但仍保留时间轴手动拖动定位到任意帧的完整能力。
2. **实时矢量遥测 HUD 与阶段三联体解码卡**：
   - 实时计算并展示 `当前时间 (s)`、`当前阶段名`、`已合成肽链节点数 (0–8)`、`mRNA 推进百分比 (0–100%)` 与 `可见矢量图层数`，并在右侧「当前阶段与三联体解码」卡片同步展示当前密码子、阶段机理及 `E/P/A` 位点实时占用状态。
3. **桌面与移动端 0 溢出标准**：
   - `1440×900` 与 `390×844` 下主 SVG 自适应缩放无裁切、整页水平滚动溢出为 `0`，控制台零错误。
