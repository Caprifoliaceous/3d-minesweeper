# 三维扫雷 · 3D Minesweeper

[中文](#中文) | [English](#english)

一个基于 Three.js 的离线三维扫雷游戏：整块立方体棋盘，每个方块上的数字表示其周围 3×3×3 范围内的雷数（最大 26）。三条可切片导轨随立方体刚性旋转，纯静态单页，无需构建、无需联网。

---

## 中文

### 简介

经典扫雷的 3D 版本。棋盘是一个 N×N×N 的立方体（也支持非立方体），点击方块翻开它；若其 3×3×3 邻域内没有雷，会自动扩散式翻开一片。翻开所有安全格即获胜，点中雷则失败。

### 特性

- **真三维棋盘** —— 每格数字 = 周围 3×3×3 包围盒内的雷数。
- **三向切片** —— X / Y / Z 三条与立方体刚性绑定的层轴导轨，点击层号只显示该层，「全」恢复全部；层数随对应轴长度自动变化。
- **自由视角** —— 拖动可越过极点连续翻转，不卡死；滚轮 / 双指捏合缩放；一键复位视角；近极点等极端角度下导轨与立方体保持相对静止。
- **四种难度** —— 入门、标准、挑战，以及自定义模式。
- **自定义棋盘** —— X / Y / Z 三轴长度（各 2–12，可不等长）与雷数（1 ~ 总格数−1）自由设定，开始后仍可通过「参数」按钮随时调整。
- **首击安全** —— 第一次点击时才布雷，且首击格及其 26 个邻居保证无雷。
- **和弦（Chord）** —— 在已翻开的数字上点击，周围旗数等于数字时批量翻开其余邻格。
- **完整对局体验** —— 标旗模式（触屏长按插旗）、计时、剩余雷数、翻开进度、胜负结算（撒花 / 震屏）。
- **完全离线** —— Three.js 已内置于 `vendor/`，不请求任何外部资源，双击 `index.html` 即可游玩。

### 难度

| 难度 | 棋盘 | 雷数 |
| --- | --- | --- |
| 入门 Easy | 5 × 5 × 5 | 10 |
| 标准 Normal | 7 × 7 × 7 | 32 |
| 挑战 Hard | 9 × 9 × 9 | 80 |
| 自定义 Custom | X × Y × Z（各 2–12） | 1 ~ 总格数−1 |

### 操作

| 操作 | 说明 |
| --- | --- |
| 左键点击 | 翻开方块；在已翻开的数字上点击可和弦 |
| 右键点击 | 插旗 / 取消旗子 |
| 拖动 | 旋转视角（可翻转越过极点） |
| 滚轮 / 双指捏合 | 缩放 |
| `↑` / `↓` | 按当前轴切换切片层 |
| `A` | 显示全部层 |
| `F` | 切换标旗模式 |
| `R` | 重新开局 |
| `Esc` | 关闭弹窗 |
| 触屏长按 | 插旗 |
| 点击导轨数字 / 轴端字母 | 选择层 / 切换切片轴 |

### 运行

无需安装、无需构建：

- 直接双击打开 `index.html`；或
- 使用任意静态服务器，例如 `python -m http.server`，然后访问 `http://localhost:8000`。

支持所有带 WebGL 的现代浏览器（Chrome / Edge / Firefox / Safari），桌面与移动端自适应。

### 项目结构

```
3d-minesweeper/
├─ index.html           # 页面骨架与 UI（HUD、层轴导轨、自定义弹窗、结算横幅）
├─ styles.css           # 深色主题界面样式，含移动端响应式布局
├─ engine.js            # Three.js 渲染循环、轨道相机（自由翻转）、光照、星星与撒花粒子
├─ game.js              # 扫雷逻辑、切片状态、导轨投影、指针 / 键盘交互、自定义棋盘
├─ textures.js          # 程序化生成方块贴图（数字 / 旗 / 雷 / 爆炸）并缓存材质
└─ vendor/
   └─ three.min.js      # Three.js r159（UMD，本地内置）
```

### 实现要点

- **切片导轨刚性绑定**：三条轴上的层号按钮是立方体坐标系内的固定点，每帧只做透视投影写入 DOM，不做任何相对求解，因此任意角度（含近极点）都不会出现晃动。
- **程序化贴图**：所有方块纹理由 Canvas 2D 实时绘制（数字、旗子、雷、爆炸、错旗），共享材质缓存，零图片资源。
- **相机自适应**：按棋盘包围球计算取景距离，非立方体棋盘也能完整入画；自由旋转采用展开的极角累积，过极点平滑翻转。

---

## English

### Overview

A 3D take on classic Minesweeper built with Three.js. The board is an N×N×N cube (non-cubic sizes supported too). Each tile shows how many mines (max 26) lie in its surrounding 3×3×3 neighborhood. Reveal every safe tile to win — click a mine and it's over. Three slice rails are rigidly attached to the cube, and the whole game is a single static page with no build step and no network access.

### Features

- **True 3D board** — every number counts mines inside a 3×3×3 box around the tile.
- **Three-axis slicing** — X / Y / Z layer rails hug the cube and rotate with it as one rigid piece. Click a layer number to isolate that slice, click **全** to show all layers. Layer counts follow each axis length automatically.
- **Free camera** — drag to orbit past the poles without sticking, wheel / pinch to zoom, one-click view reset. Rails stay rock-solid relative to the cube even at extreme angles.
- **Four difficulties** — Easy, Normal, Hard, and Custom.
- **Custom boards** — set the X / Y / Z lengths (2–12 each, may differ) and the mine count (1 to total−1). Adjust any time via the **参数** button after starting.
- **First-click safety** — mines are placed only on the first click, keeping the clicked tile and its 26 neighbors mine-free.
- **Chording** — click a revealed number whose adjacent flag count matches to reveal the remaining neighbors.
- **Full game loop** — flag mode (long-press on touch), timer, mine counter, reveal progress, win/lose banners with confetti and screen shake.
- **Fully offline** — Three.js ships locally in `vendor/`; zero external requests. Just open `index.html`.

### Difficulties

| Difficulty | Board | Mines |
| --- | --- | --- |
| Easy | 5 × 5 × 5 | 10 |
| Normal | 7 × 7 × 7 | 32 |
| Hard | 9 × 9 × 9 | 80 |
| Custom | X × Y × Z (2–12 each) | 1 to total−1 |

### Controls

| Input | Action |
| --- | --- |
| Left click | Reveal a tile; click a revealed number to chord |
| Right click | Place / remove a flag |
| Drag | Orbit the camera (flips through the poles) |
| Wheel / pinch | Zoom |
| `↑` / `↓` | Step through slices on the current axis |
| `A` | Show all layers |
| `F` | Toggle flag mode |
| `R` | New game |
| `Esc` | Close dialog |
| Long-press (touch) | Place a flag |
| Click rail number / axis letter | Pick a layer / switch slice axis |

### Run

No install, no build step:

- Open `index.html` directly in a browser; or
- Serve it with any static server, e.g. `python -m http.server`, then visit `http://localhost:8000`.

Works in any modern browser with WebGL (Chrome / Edge / Firefox / Safari), responsive for desktop and mobile.

### Project layout

```
3d-minesweeper/
├─ index.html           # Page shell and UI (HUD, slice rails, custom dialog, result banner)
├─ styles.css           # Dark theme styling with mobile-responsive layout
├─ engine.js            # Three.js render loop, orbit camera (free pole flips), lights, stars & confetti
├─ game.js              # Minesweeper logic, slicing state, rail projection, pointer/keyboard input, custom boards
├─ textures.js          # Procedurally painted tile textures (numbers / flags / mines / blast) with material cache
└─ vendor/
   └─ three.min.js      # Three.js r159 (UMD, bundled locally)
```

### Implementation notes

- **Rigid slice rails**: layer buttons sit at fixed points in cube space and are only perspective-projected into the DOM each frame — no per-frame solving — so they never jitter relative to the cube, even near the poles.
- **Procedural textures**: every tile texture is painted at runtime on a 2D canvas (numbers, flags, mines, explosion, wrong flags), with a shared material cache and zero image assets.
- **Adaptive framing**: camera distance is derived from the board's bounding sphere, so non-cubic boards frame correctly too; orbiting accumulates unwrapped polar angle to flip smoothly through the poles.
