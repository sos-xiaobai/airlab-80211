# AIRLAB · 802.11 空口实验室

在线浏览：**<https://sos-xiaobai.github.io/airlab-80211/>**  
源码仓库：**<https://github.com/sos-xiaobai/airlab-80211>**

一个**零依赖、可离线打开**的交互式教学页面，用动画和可操作模型解释 IEEE 802.11 的空口行为：
AP 与多个 STA 如何竞争、碰撞如何变成 ACK 超时、退避窗口如何增长、帧字段分别是什么，
以及 Wi-Fi 6 的 OFDMA 和 Wi-Fi 7（802.11be / EHT）的扩展。

## 打开方式

### 在线

直接访问 GitHub Pages：<https://sos-xiaobai.github.io/airlab-80211/>

### 本地离线

直接双击本目录的：

```
index.html
```

也可以用浏览器打开；页面不需要构建、不需要 Node、不依赖外部 CDN，CSS / JS / 数据都在 `assets/`，离线可用。  
如果浏览器限制 `file://`，可在本目录启动一个本地静态服务器：

```powershell
# 任选其一
python -m http.server 8080
# 然后访问 http://localhost:8080/
```

推荐使用较新的 Chrome / Edge / Firefox（需要支持 CSS `color-mix()` 和 Canvas 2D）。

### 协议问答复盘页

- 入口：<https://sos-xiaobai.github.io/airlab-80211/qa.html>
- 页面顶部的“问答笔记”或页尾“协议问答”也可进入。

## 页面里有什么

### 00 · 数据旅程（先看这个）

- **一屏先看数据怎么跑**：应用产生 HTTP 请求 → IP/TCP → 802.11 MAC 封装 → CCMP/GCMP 加密 → PHY PPDU → 空口 DATA/ACK → AP 解密转发 → 服务器响应返回。
- 8 个阶段可点击、自动播放、暂停、上一步/下一步、重播；每个阶段同时展示“当前数据单元”的字段变化、这一层的职责与严谨边界。
- 明确区分**逻辑阶段动画**与**微秒时隙**：阶段条不冒充时间比例图；精确的 DIFS/AIFS[AC]/BO/SIFS/ACK 超时仍在 01 空口实验。

### 附录 · 协议问答复盘页

- 单独页面 [qa.html](qa.html)：把本会话的追问、当时的错误直觉、关键修正与残留疑问整理成可翻阅的 Q&A。
- 主题：QoS/EDCA 竞争顺序、AIFS 与 BO 的分工、DIFS 与 AIFS 不能混用、碰撞后 ACK 超时→新 DIFS→新 BO、SIFS 16 µs 期间其他 STA 的 NAV/CCA 行为、EDCA 的优先级边界、RTS/CTS 的取舍。
- 只收协议问题及其边界；含“30 秒自测”、开放问题池与标准出处。
- 可从顶部导航“问答笔记”或页尾进入。

### 01 · 空口竞争实验台

- **碰撞与退避（DCF / DIFS）**：A/B 抽到同一时隙 → AP 同时收到两路 → ACK 超时 → CW 15→31 → **重新等 DIFS 34 µs** → 重新抽 BO → C 先拿到空口。碰撞场景全程使用 DIFS，不混入 AIFS；AIFS 只在单独的 EDCA 场景出现。
- **正常竞争**：错开退避，先归零者先发；其余站在占用期间冻结计数器。
- **RTS / CTS**：A 与 C 互相隐藏；C 听不到 A 的 RTS，却听得到 AP 的 CTS，因此设置 NAV。RTS/CTS 是可选的保护机制：RTS 自己也要先按场景的 DIFS（DCF）或 AIFS（EDCA） + BO 竞争；CTS 是 AP 在 SIFS 的响应，不需要重新竞争。它降低碰撞概率/代价，但不是零碰撞，RTS 本身也会碰撞。
- **EDCA 优先级**：VO 与 BE 的 AIFS / CWmin 不同；语音先发，但仍要遵守 ACK 可靠性。
- **每个 STA 的等待时钟**：AIFS 用连续固定条表示，BO 用 9 µs slot 格表示；每个时间点同步显示 A/B/C 的 AIFS 进度、BO 剩余、冻结/发送状态。
- EDCA 场景可以直接对比 **AIFS[VO] 34 µs** 与 **AIFS[BE] 43 µs**：VO 先等完 AIFS 并开始 BO 时，BE 还停在 AIFS 等待；BE 的剩余 BO 在 VO 发送期间被冻结，ACK 后重新等 AIFS[BE] 才恢复。
- 可播放、单步、拖动时间轴、调速、重新抽签；点击任意报文查看字段摘要，
  并可跳转到帧解剖台。

### 02 · 帧字段解剖台

可切换 6 类帧：

| 帧 | 用途 |
|---|---|
| QoS Data | STA → AP 的上行单播数据 |
| ACK | SIFS 后的即时确认 |
| RTS | 预约空口，触发 CTS |
| Block Ack | 64 位压缩位图，一次确认一批 MPDU |
| Trigger | 上行 OFDMA 的调度控制帧 |
| Beacon | AP 的周期性管理广播 |

每个字段都可点击，解释其字节偏移、示例值、内部结构、易错点与标准出处。
Frame Control 另提供 16 位位域视图。

### 03 · OFDMA × MU-MIMO 调度台

- **OFDMA · UL**：AP 先发 Trigger；STA 在各自 RU 上发送 TB PPDU，AP 用 Multi-STA BA 确认。
- **OFDMA · DL**：AP 在赢得 TXOP 后直接发 EHT MU PPDU；RU 分配在 EHT-SIG，不需要 Trigger。
- 切换 20/40/80/160/320 MHz，观察频率被划成 RU；可开关 EHT Multi-RU（MRU）。
- **MU-MIMO**：同一时频资源上的多空间流、CSI 探测需求。
- **两者叠加**：同时展示频率与空间两个维度。
- 四个模式共用一条 **帧时间轴**：播放/暂停、上一阶段、单步、重播、调速和拖动进度条。
- 时间轴下方是 **RU / 空间流资源视图** 与 **当前阶段字段面板**；点击时间轴中的帧块可直接跳到该阶段，面板同步解释 Trigger、TB PPDU、EHT-SIG、RU、Ack Policy 等字段。
- 时间轴顶部新增 **“空口间隔”轨**：把 AIFS+BO、SIFS、处理/调度、教学留白分别标出来；底部“逐段解析”表列出每个帧和每个间隔的时间、对象与含义，点击任意行可跳转。
- 明确区分“帧”和“非帧间隔”：SIFS 是短帧间间隔；AIFS+BO 是竞争前等待；处理/调度与留白不是标准固定间隔，长度只是教学压缩。
- 附 **U-SIG / EHT-SIG** 的 EHT SU / MU / TB PPDU 结构，可点击前导字段。
- Wi-Fi 7 要点卡：320 MHz、4096-QAM、MRU、16 SS、MLO。

### 04 · ACK 与滑动窗口

- 对比单帧 ACK 与 A-MPDU + Block Ack。
- 可点击帧编号模拟丢失（可多选），再用 **帧时间轴** 播放、上一阶段、单步、重播、调速和拖动：
  A-MPDU 发送 → BA① 位图 → 只重传缺口 → BA② 补齐 → 窗口向前滑动。
- 原来的 4.8 秒固定节奏改为 9.5 秒虚拟时间轴，默认 0.75×，可慢放到 0.5×；每个阶段都有字段面板。
- 发送端窗口、接收端记分板、BA bitmap 三者同步；时间轴帧块可点击跳转。
- A-MPDU → SIFS → BA①、BA① 处理、SIFS → BA②、窗口滑动都被显式标注；“准备/收尾”不会被误认成 SIFS。
- **BA 位图可点击**：点任意 bit 会显示 `bit i → SN` 和当前值；侧栏用 `start=100, bit 4 → SN 104` 的逐位例子解释，不再直接抛公式。
- 先讲“窗口是一段 SN 范围 → 最老缺口挡住窗口 → 补齐后窗口才前移”；ADDBA / BAR / 64 位位图 / 4096 回绕 / UI 12 格简化收进可展开的“标准细节”。
- 说明 ADDBA 协商、序列号保持不变、窗口不能越过最老缺口等关键点。

### 05 · 加密流程 / 从认证到第一帧密文

- **四种模式**：WPA2-Personal、WPA3-Personal、WPA2-Enterprise、WPA3-Enterprise；选择后显示各自的阶段顺序与顺序约束。
- **顺序必须分清**：WPA2-Personal 是 Open System → 关联 → 4-way → 数据；WPA3-Personal 是 SAE（关联前）→ 关联 → 4-way → 数据；Enterprise 是 Open System → 关联 → 802.1X/EAP → 4-way → 数据。
- **4-way handshake 交互式时间轴**（与 MU/BA 实验同款播放器）：AP / STA 双泳道；M1 → ACK → M2 → ACK → M3 → ACK → M4 → ACK → 首帧受保护 DATA → ACK；配有 16 段间隔（AIFS+BO 竞争、SIFS、密钥处理）、播放/暂停、上一阶段/单步、重播、调速、拖动进度、阶段检查器、密钥状态卡与 26 行逐段解析表。
- **密钥状态随阶段更新**：PMK 始终就绪；PTK 在 M2 后派生；GTK 在 M4 阶段就绪；数据保护在 M4 后启用。
- **明确消息图不是时隙图**：EAPOL-Key 帧仍需 EDCA/AIFS+BO 竞争，ACK 仍在 SIFS 后；精确时隙见 01。
- **数据帧保护**：切换明文帧 / 受保护帧；看到 MAC 头可见、CCMP 头 + PN、密文、MIC、FCS 的位置，以及 TK（单播）/ GTK（组播）、PN、MIC 的职责。
- 补充 PMKID、KCK、KEK、TK、ANonce/SNonce、MIC、PN 等术语卡。

### 06 · 入网全流程 / 从扫描到数据

- **先总后分**：顶部用五阶段总览串起“扫描 → 802.11 认证 → 关联 → 安全协商 → 数据路径”，
  每个阶段都显示“完成后拥有什么”和“常见误区”，并链接到下方对应章节。
- **五节细读**：每节从前一阶段的输出开始，带关键帧、易错点、下一阶段链接；
  从总览到章节、从章节到下一节形成连续路径。
- **明确区分几种“认证/关联/加密”**：Open System、SAE、Association、4-way handshake 不再压成一步；
  WPA3-Personal 的 SAE 在关联前，4-way 通常在关联后；Enterprise 的 EAP 顺序单独标注。
- **数据路径分 UL / DL**：上行竞争或 Trigger 调度，下行 AP 赢得 TXOP；链接到空口、OFDMA/MIMO 和 Block Ack 实验。
- 保留原有分层视角：802.11 在链路层的位置、MSDU / MPDU / PPDU 的关系、一次网页请求的映射。

### 术语卡 / 概念速查

- 页面内置 **103 个术语条目**，覆盖设备与网络、扫描入网、安全（含 KCK/KEK/TK/ANonce/SNonce/MIC/PN/PMKID 等）、信道接入（SIFS/DIFS/退避）、省电与漫游、多用户/PHY、帧、可靠传输、Wi-Fi 7、上层协议与代际/修订。
- **正文中的协议缩写自动变成术语链接**（包括 AP/STA/ACK/BA/SIFS/OFDMA/MCS/MLO 等，共约 800+ 处）；链接样式保持低干扰，悬停才明显；点击打开术语卡。
- 原有的 `<abbr>`（如 PPDU、CCA、CW、DIFS、AIFS、RU）会转换成同一种键盘可访问的术语按钮，不再因为 `abbr` 标签被跳过而无法点击。
- 术语卡包含一句话定义、详细解释、标准/来源、相关术语和页面定位。
- 顶部“术语表”或移动端右下角“术语 ?”打开全站索引，支持搜索；从索引进入术语后再“返回上一页”，
  从正文进入时“返回正文”会回到原来的滚动位置和触发词。
- 术语卡是摘要；标准字段与状态机仍以 IEEE 802.11 正文为准。

### 时间轴怎么读 / 空口底层视图

- **彩色块**才是帧 / PPDU；**空白、虚线和色带**是非帧间隔。
- **AIFS + BO**：EDCA 竞争前等待；不同 AC 的 AIFSN/CW 可以不同，它发生在获得 TXOP 之前。
- **SIFS**：已获得 TXOP 后的短帧间间隔，让 ACK、CTS、Block Ack 或同一 TXOP 内后续帧插队。
- 在 EDCA 实验中，VO 的 DATA + SIFS + ACK 结束后，BE 还要再等 **AIFS[BE]=43 µs**，才从冻结的剩余 BO 继续倒计时；不是 ACK 一结束就立刻倒计时，也不是重新抽一个新 BO（除非它原本没有启动退避/发生失败重抽）。
- **处理 / 调度**：CPU/AP 计算、CSI 处理或多用户确认展示，不是标准的固定空口间隔；页面长度是教学压缩。
- **教学留白**：只是让时间轴可读，没有空口事件。
- 空口竞争实验的 Canvas 使用 µs 参考值；MU/BA 与 4-way handshake 的帧时间轴是虚拟秒，不能把屏幕宽度当真实时长。三处都增加了间隔图例和逐段说明。

### 07 · 协议全景 / 扩展专题

- 帧家族：管理/控制/数据帧，以及比帧字段实验更完整的 subtype。
- 聚合与重传：A-MSDU 与 A-MPDU 的差别、FCS 粒度、BAR/ADDBA。
- 省电：TIM/DTIM、PS-Poll、U-APSD/WMM-PS、TWT。
- 漫游：802.11k/v/r、BSS Transition、FILS、PMKSA/OKC 的边界。
- 安全全景：WPA2/WPA3、PSK/SAE、Enterprise EAP、PMF、CCMP/GCMP、OWE/DPP。
- PHY 与速率：OFDM/OFDMA、MCS、GI、QAM、MIMO/SS、SNR/EVM/RSSI、LDPC/BCC。
- Wi-Fi 7 / MLO：MLD、EMLSR、320 MHz、MRU；Wi-Fi 8/802.11bn 仅作路线图。
- QoS 与调度：WMM/EDCA、TID/AC、TXOP、Trigger/OFDMA、调度的公平性边界。
- 附代际与修订表：802.11a/b/g/n/ac/ax/be/bn 与 Wi-Fi 4/5/6/6E/7/8 的对应关系，明确品牌代际 ≠ IEEE 修订。

### 08 · 标准出处与教学边界

列出来源，并明确区分：

- 按标准表述的机制；
- 为可视化压缩/简化的时间轴、RU 布局和窗口格数；
- 未展开的安全、调度器、完整 MLO 状态机。

## 文件结构

```
wifi-lab/
├─ index.html              页面结构与文案
├─ qa.html                 协议问答复盘页（独立、离线、无依赖）
├─ preview.png             页面首屏预览截图（非运行时依赖）
├─ preview-datajourney.png 数据旅程 8 阶段动画预览（非运行时依赖）
├─ preview-security.png    加密流程模式 / 阶段 / 顺序预览（非运行时依赖）
├─ preview-security-4way.png 4-way handshake 交互式时间轴预览（非运行时依赖）
├─ preview-journey.png     五阶段入网总览与章节起始预览（非运行时依赖）
├─ preview-glossary.png    术语表索引与搜索预览（非运行时依赖）
├─ preview-ofdma.png       OFDMA 时间轴、间隔轨与逐段解析预览（非运行时依赖）
├─ preview-ba.png          Block Ack 时间轴、间隔与滑窗预览（非运行时依赖）
├─ preview-air-gaps.png    空口竞争实验的间隔图例与逐场景说明预览（非运行时依赖）
├─ preview-edca-resume.png EDCA：ACK 后 AIFS[BE] 与 BE 恢复剩余 BO 的预览（非运行时依赖）
├─ preview-edca-waitboard.png EDCA：每个 STA 的 AIFS/BO 等待时钟预览（非运行时依赖）
├─ preview-collision-difs.png 碰撞后 ACK 超时 → 新 DIFS → 新 BO 的时间轴预览（非运行时依赖）
├─ preview-qa.png          协议问答复盘页首屏预览（非运行时依赖）
├─ preview-extensions.png  协议全景 8 个扩展专题预览（非运行时依赖）
├─ preview-abbr-links.png  正文缩写自动术语链接预览（非运行时依赖）
├─ assets/
│  ├─ styles.css           视觉系统、入网章节、术语卡与响应式布局
│  ├─ journey-security.css 数据旅程、加密流程专用样式
│  ├─ data.js              帧示例、PPDU、入网步骤、103 个术语条目
│  └─ app.js               数据旅程、加密流程、时序引擎、字段交互、OFDMA/MIMO、Block Ack
└─ README.md
```

## 协议依据（核对方向）

页面以以下标准/组织材料为事实来源：

- **IEEE Std 802.11-2024**：通用 MAC 帧格式、DCF/EDCA、ACK、地址规则等。
  <https://standards.ieee.org/ieee/802.11/10548/>
- **IEEE Std 802.11ax-2021**：OFDMA、Trigger frame、Multi-STA BA、MU-MIMO。
  <https://ieeexplore.ieee.org/document/9442429>
- **IEEE Std 802.11be-2024**：EHT、320 MHz、4096-QAM、Multi-RU、16 空间流、MLO。
  <https://standards.ieee.org/ieee/802.11be/7516>
- **IEEE Std 802.11-2024 Clause 12（Security）**：RSNA、4-way handshake、RSNA 密钥管理、CCMP/GCMP。M1–M4 字段、密钥派生与安装流程细节可在 IEEE 802.11-2020 的 12.7.4、12.7.6 中逐条核对；WPA2-Personal 的 PSK/passphrase → PMK 常见映射见 Annex J.4.1（informative 参考，不是核心正文强制算法）。安全页按机制级整理，具体子条款编号与版本差异需以正式标准原文核对。
- **Wi-Fi Alliance · WPA3 Specification v3.5 / WPA3 Technology Overview**：SAE、PMF（WPA3-only 为 Required；transition mode 为 Capable）、WPA3-Enterprise 192-bit 可选模式。
  <https://www.wi-fi.org/system/files/WPA3%20Specification%20v3.5.pdf>
  <https://www.wi-fi.org/system/files/Wi-Fi_CERTIFIED_WPA3_Technology_Overview_202101.pdf>
- **IEEE 802.1X**：EAPOL / 802.1X 认证框架；EAP 方法本身由部署与相应 RFC 决定。
  <https://standards.ieee.org/ieee/802.1X/>
- **IEEE 802.11 Working Group**：项目状态与 TGax/TGbe 文档。
  <https://www.ieee802.org/11/>
- **Wi-Fi Alliance · Wi-Fi CERTIFIED 7 Technology Overview**。
  <https://www.wi-fi.org/file/wi-fi-certified-7-technology-overview>
- C. Deng et al., *IEEE 802.11be – Wi-Fi 7: New Challenges and Opportunities*,
  IEEE Communications Surveys & Tutorials 接收的综述（arXiv:2007.13401）。
- B. Bellalta, K. Kosek-Szott, *AP-initiated Multi-User Transmissions in IEEE 802.11ax WLANs*（arXiv:1702.05397）。

> 注意：IEEE 标准正文的版权归 IEEE 所有；请通过 IEEE GET、机构订阅或标准购买获取原文。
> 本页是教学模型，不是标准正文、抓包工具或认证测试工具。

## 教学简化（必须知道）

1. **时间轴按比例缩放。** 帧的显示宽度与 µs 标注用于理解先后关系，不是某一款芯片的真实抓包时长。
2. **默认参数取 5 GHz 的常见 OFDM 参考值**：SIFS 16 µs、slot 9 µs，因此 DIFS = 16 + 2×9 = 34 µs；
   2.4 GHz 常见值不同，具体 PHY/法规/实现也可能不同。**34 µs 不是协议常量。**
   EDCA 场景里 AIFS[VO] 也是 34 µs，是因为 AIFSN=2；AIFS[BE] 的 AIFSN=3，所以是 43 µs。数值相同，概念不同。
3. **CW / 退避是教学脚本**：碰撞场景固定了第一轮的 A=B=2；重新抽签会改变第二轮。
   真实设备使用各自的随机数生成器。
4. **EDCA 参数取常见 WMM 默认值的教学参考**：VO AIFSN=2、CWmin=3；BE AIFSN=3、CWmin=15。
   AP 可在 EDCA Parameter Set 中通告不同参数。**EDCA 只提供优先级竞争，不提供硬公平/时延保证**：
   VO 持续有数据并反复赢得竞争时，BE 可能长期甚至无限期饿死；实际部署常用 TXOP 限制、准入控制、AP 调度或厂商的 airtime fairness 缓解。
5. **Block Ack 演示窗口为 12 格**，而经典压缩 BA 位图覆盖 64 个 MPDU；页面显式标注了这一点。
   页面省略 ADDBA 建链、BAR/BA 变体、多 TID。
6. **OFDMA 的 RU 布局是简化示意**：RU 的实际大小、位置、组合和信令由标准中的 RU Allocation 表
   与 AP 调度决定；本页不虚构完整 Allocation 表。
7. **下行 OFDMA 的确认被高层化处理**：页面强调“无 Trigger、MU PPDU、EHT-SIG 分配 RU”，
   但不会把多用户 ACK/BA 的具体调度简化成唯一固定时序；确认形式由 Ack Policy 与标准流程决定。
8. **MLO 只讲概念**：不展开多链路建立、链路切换、TID-to-link 映射和完整状态机。
9. **入网章节是教学顺序，不是唯一部署流程**：开放网络可能跳过 4-way；Enterprise 的 EAP 方法、漫游/FILS/快速切换等会改变顺序和优化路径；页面把最常见的 WPA2/WPA3-Personal 与 Enterprise 路径分成说明。
10. **术语卡是摘要**：103 个条目用于建立概念地图；字段精确取值、可选特性和完整状态机以标准正文与抓包为准。
11. **MU/BA 时间轴不是真实 µs 轴**：帧块与间隔的长度经过压缩；SIFS/AIFS/BO 的类型是标准机制，但显示长度不能当抓包时长。逐段表会区分“SIFS”“处理/调度”“教学留白”。
12. **旁观 STA 不是全知的**：STA-C 不会收到“碰撞通知”或“ACK 超时通知”，只做 CCA/AIFS/BO；“ACK 超时”是发送方 A/B 的计时，不是 AP 的广播。页面日志/超时色带是教学用的全知视角。
13. **安全流程是逻辑消息图，不是时隙比例图**：4-way 的 M1–M4 每条都是普通 EAPOL-Key 帧（由 802.11 数据帧承载），实际要竞争空口，ACK 在 SIFS 后；页面不把四条消息画成连续 µs。PTK 在 M2 后可派生；标准要求 PTK 先于 GTK 安装；STA 处理 M3 的 Install 指示后发送 M4 并进入启用流程，AP 验证 M4 后完成启用（RX/TX 启用与 GTK 安装的确切时点随实现，如 wpa_supplicant 的 RX/TX 顺序与 Extended Key ID 例外）。M1 可带 PMKID（缓存 PMKSA）；M3 的 GTK 在 Key Data 中受 KEK 保护；这些都不改变“4-way 不是用户认证”的事实。初始 GTK 已在 M3 下发，后续组密钥更新才走 Group Key Handshake（Group Message 1/2）。
14. **WPA3 的 PMF 与选项**：WPA3-Personal 要求协商 PMF（WPA3-only 为 Required；transition mode 为 Capable）；WPA3-Enterprise 强制 PMF，且不是所有部署都启用 192-bit 模式，192-bit 是可选的更强配置（GCMP-256、BIP-GMAC-256、SHA-384 等）。WPA3-Personal 常见数据套件是 CCMP-128；Wi-Fi 7/EHT 的更强套件/SAE-EXT-KEY 要求另见规范。页面把“模式/代际/套件”分开说明。

## 本地验证记录

在 Chrome 158（Windows，headless）中以 `file://` 加载验证：

- 无 JavaScript 运行时异常或控制台错误；
- 数据旅程：8 个节点/阶段、自动播放、点击阶段、字段重建、链接到加密/空口、移动端布局正常；逻辑阶段与时隙边界明确分开展示；
- 加密流程：4 种模式（WPA2/WPA3 × Personal/Enterprise）、阶段切换与顺序提示、4-way 时间轴（10 帧 / 16 个间隔 / 26 行逐段解析 / 7 个阶段，总长 10.8 s 虚拟时间）、播放/暂停、单步、帧块点击、M3 阶段字段、PMK/PTK/GTK 状态、明文/受保护帧切换、PMK 术语卡打开正常；
- 桌面 1440 px 与移动端 390 px 无横向溢出；
- 空口场景切换、单步、播放推进正常；
- 帧标签切换、字段点击、FC 位域渲染正常；
- 入网总览：5 个阶段切换、阶段状态/误区/下一阶段、章节锚点与“细读本章”正常；
- 五节细读顺序链接、UL/DL 数据路径、旧“帧级速查”标签及术语入口正常；
- 协议全景：8 个扩展卡片、8 行代际/修订表、页脚入口与章节锚点正常；
- 术语卡：正文自动缩写链接、顶部术语表、移动端“术语 ?”入口、搜索、相关术语、返回上一页/返回正文与滚动恢复正常；
- 800+ 个自动术语链接全部能解析到 103 个术语条目，无悬空 key；扩展卡中的缩写点击可打开对应术语；
- `abbr` 术语转换：CCA/CW/PPDU/DIFS/AIFS/RU 等原文缩写均可点击，CCA 与 CW 的术语卡实测打开正常；
- 每 STA 等待时钟：AIFS 固定条、BO slot 格、AIFS 进度、BO 剩余、冻结/发送状态随时间更新；VO 34/BE 43 的差异与 ACK 后 BE 重新等 AIFS 可见；
- Q&A 页：10 个章节、6 个问题块、5 个折叠自测；目录锚点（Q4 顶距 86 px）、桌面/390 px 移动端、主页面导航与页尾双重入口正常，无横向溢出与脚本错误；
- 碰撞后的重竞争：ACK 超时窗口、新 DIFS 34 µs、新 BO 与 CW 15→31 均在时间轴/等待时钟/日志中出现；
- 时间轴间隔：AIFS+BO / SIFS / 处理/调度 / 留白标签、间隔轨、逐段解析表、点击跳转与当前段高亮正常；
- OFDMA / MU-MIMO 时间轴：4 个模式、帧块点击、阶段字段、播放/暂停、上一阶段/单步、调速、拖动正常；
- OFDMA UL / DL、MU-MIMO、叠加切换正常；RU / 空间流视图与当前阶段同步高亮；
- Block Ack 时间轴：5 个阶段、按阶段跳转、调速、拖动进度正常；SIFS/处理/留白显式标注，逐段表通过；
- EDCA：ACK 后 BE 的 AIFS[BE] 43 µs 标注、剩余 BO 恢复阶段与日志正常；
- Block Ack 位图点击：bit i → SN 100+i 的读数与当前 0/1 值正确；
- Block Ack 运行完成：BA① 位图 → 重传 → BA② 补齐 → 窗口从 SN 100 滑到 112；
- 桌面 1440 px 与移动端 390 px 无横向溢出；Canvas 在两种视口下均完成 DPR 缩放绘制。

如果浏览器不支持 `color-mix()`，部分透明底色会退化，但文字与交互仍可用。
建议升级到近两年的浏览器。

## 许可与声明

本页面是为个人学习构建的教学材料；页面中的标准名称、商标归各自权利人所有。
若发现机制表述与标准正文不一致，以标准正文为准，并请在这个工作区记录一条纠错。
