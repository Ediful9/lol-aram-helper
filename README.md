# LOL 大乱斗助手（lol-aram-helper）

一个基于 **Electron + Vue 3 + Element Plus** 的英雄联盟客户端小工具。它通过官方客户端本地开放的 **LCU API**（HTTP + WebSocket）读取客户端状态，并在大乱斗 / 匹配流程中自动完成一些重复操作。

> ⚠️ 仅供学习、研究 LCU API 使用。本项目只调用客户端本地接口，不读写游戏内存、不注入游戏进程。使用第三方工具存在账号风险，请自行评估。

---

## 功能

| 功能 | 说明 | 状态 |
| --- | --- | --- |
| 自动连接客户端 | 轮询 `LeagueClientUx.exe` 进程，从启动参数中读取端口和 token；无论先开客户端还是先开助手都会同步完整状态；客户端关闭或连接失败后自动重新等待 | ✅ |
| 账号信息展示 | 头像、召唤师名、等级、段位（单双排优先，其次灵活组排）、已拥有英雄数、已拥有皮肤数 | ✅ |
| 游戏状态显示 | 主页 / 房间 / 排队中 / 找到对局 / 选人 / 游戏中 / 结算 | ✅ |
| 自动接受对局 | 进入 ReadyCheck 时自动点“接受” | ✅ |
| 满人自动开局 | 在房间阶段、人数 ≥ 设定人数且可开始时自动排队；排队中关闭开关会取消排队 | ✅ |
| 大乱斗抢英雄 | 选人阶段显示板凳席英雄，点击头像即交换；本局不可用的英雄（含周免判断）显示锁标记 | ✅ |
| 随机英雄秒选 | 开关控制；收到候选英雄列表且轮到自己时自动选择，候选中有“锁定英雄”则优先选它，否则选第一个；也可手动点击候选英雄 | ✅ |
| 匹配锁定英雄 | 非板凳模式下轮到自己选人时自动选择并锁定指定英雄，每个选人动作只尝试一次 | ✅ |
| 窗口自动管理 | 选人时置顶并还原窗口，进入游戏后最小化 | ✅ |
| 设置持久化 | 全部开关、开局人数、锁定英雄保存在 localStorage | ✅ |

## 技术栈

- **主进程**：Electron 33、`ws`（LCU WebSocket）、`axios`（LCU HTTP）、PowerShell `Get-CimInstance`（进程检测）
- **安全**：页面关闭 Node 集成并开启上下文隔离，只能通过 `preload.js` 暴露的白名单 IPC 通道与主进程通信
- **渲染进程**：Vue 3（Options API）、Element Plus、Vite
- **数据**：`src-render/assets/heroAll.json` 本地英雄字典（英雄 ID → 名称 / 称号 / 别名）
- **图片**：英雄头像来自 `game.gtimg.cn`，召唤师头像来自 `cdn.communitydragon.org`（需联网）

## 目录结构

```
├─ main.js                 # Electron 主进程：建窗口、轮询客户端进程、取端口/token
├─ hook.js                 # LCU 通讯层：WebSocket 订阅事件、HTTP 调用、IPC 处理
├─ lcu-utils.js            # 主进程纯函数（命令行解析、认证头）
├─ preload.js              # 预加载脚本：白名单 IPC 桥（window.lcu）
├─ vite.config.js          # Vite 配置（root = src-render）
├─ package.json
├─ test/                   # 单元测试（node:test）
└─ src-render/
   ├─ index.html
   ├─ main.js              # Vue 入口，挂载 Element Plus 和 $heroAll 英雄字典
   ├─ App.vue              # 界面与业务逻辑
   ├─ utils.mjs            # 渲染进程纯函数（找选人动作、段位文字、英雄展示等）
   ├─ assets/
   │  ├─ heroAll.json      # 英雄数据
   │  └─ ico.ico           # 图标
   └─ dist-render/         # Vite 构建产物（打包后加载）
```

## 工作原理

```
 LeagueClientUx.exe ──启动参数──▶ main.js  (--app-port / --remoting-auth-token)
          ▲                          │
          │ HTTPS / WSS (127.0.0.1)  ▼
          └─────────────────────  hook.js ──IPC (send / invoke)──▶ App.vue
```

1. `main.js` 每 2 秒用 PowerShell 查询 `LeagueClientUx.exe` 的命令行，解析出端口和 token。
2. `hook.js` 用 `riot:<token>` 的 Basic 认证连接 `wss://127.0.0.1:<port>`，发送 `[5,"OnJsonApiEvent"]` 订阅全部事件，并主动拉取一次账号、游戏状态、房间、选人会话。
3. 关心的事件推给前端；前端通过 `window.lcu.invoke` 让主进程调用 LCU HTTP 接口。
4. 自动选人时从选人会话的 `actions` 中找到“自己的、进行中的 pick 动作”，用它的 `action.id` 调用接口。
5. WebSocket 断开（或连接失败）时清空界面状态（保留设置），并重新开始轮询客户端进程。

### 用到的 LCU 接口

| 类型 | 接口 | 用途 |
| --- | --- | --- |
| 事件 | `/lol-summoner/v1/current-summoner` | 登录账号信息 |
| 事件 | `/lol-gameflow/v1/gameflow-phase` | 游戏流程状态 |
| 事件 | `/lol-lobby/v2/lobby` | 房间人数变化 |
| 事件 | `/lol-champ-select/v1/session` | 选人会话（板凳英雄、楼层） |
| 事件 | `/lol-lobby-team-builder/champ-select/v1/subset-champion-list` | 候选英雄 |
| GET | `/lol-champions/v1/owned-champions-minimal` | 已拥有英雄 |
| GET | `/lol-ranked/v1/current-ranked-stats` | 段位 |
| GET | `/lol-champions/v1/inventories/{summonerId}/skins-minimal` | 皮肤数量 |
| GET | `/lol-champ-select/v1/pickable-champion-ids` | 本局可选英雄（含周免） |
| POST | `/lol-matchmaking/v1/ready-check/accept` | 接受对局 |
| POST / DELETE | `/lol-lobby/v2/lobby/matchmaking/search` | 开始 / 取消排队 |
| POST | `/lol-champ-select/v1/session/bench/swap/{championId}` | 与板凳英雄交换 |
| PATCH | `/lol-champ-select/v1/session/actions/{id}` | 选择并锁定英雄 |

## 开发与运行

环境：Windows、Node.js 18+、已安装英雄联盟客户端。

```bash
npm install

# 开发：一条命令同时启动 Vite 和 Electron
npm run dev
```

`npm run dev` 会先启动 Vite 开发服务器，再启动 Electron 并加载它（端口被占用时会自动换端口）。关闭窗口会同时停止 Vite，`Ctrl+C` 会同时关闭两者。修改 `src-render/` 下的页面代码会热更新；修改 `main.js`、`hook.js`、`preload.js` 等主进程代码需要重新运行 `npm run dev`。

其他命令：`npm run dev:web` 只启动 Vite；`npm start` 只启动 Electron（需要 Vite 已在运行）。打包后加载的是 `src-render/dist-render/index.html`。

### 打包

```bash
npm run build        # vite build + electron-builder --win --dir（输出免安装目录）
npm run build:win    # vite build + 生成 NSIS 安装包
```

安装包只包含运行所需文件（见 `package.json` 的 `build.files`），不会带上调试日志。

### 测试

```bash
npm test             # node:test 运行 test/ 下的单元测试（不需要启动客户端）
```

## 说明与限制

- `heroAll.json` 中没有的新英雄会显示为 `英雄#ID`，头像改用 communitydragon，不影响使用；更新该文件即可显示中文名。
- 段位、皮肤数量依赖的 LCU 接口在不同客户端版本中可能变化，请求失败时显示 `-`。
- 自动选人每个选人动作只尝试一次；若因英雄不可用等原因失败，会弹出提示，需要手动选择。

## 许可

MIT
