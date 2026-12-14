<template>
  <div class="app-wrap">
    <!-- 外层霓虹边框容器 -->
    <div class="neon-frame">
      <div class="container">
        <!-- 顶部头像区域 -->
        <div class="avatar-wrap">
          <div class="avatar-ring">
            <img class="avatar" :src="avatarUrl" alt="avatar" />
          </div>
          <div class="name-row">
            <span class="name">{{ info?.gameName ?? '未登录游戏' }}</span>
            <span v-if="gamezt" style="font-size:14px;color: #ffff00;">{{ gamezt }}</span>
          </div>
          <div class="stat-row">
            <div class="stat-item">
              等级
              <span style="color: #00ff00; font-size: 14px"><b>{{ info?.summonerLevel ?? '-' }}</b></span>
            </div>
            <div class="stat-item">
              段位
              <span style="color: #ffff00; font-size: 14px"><b>{{ rankText }}</b></span>
            </div>
            <div class="stat-item">
              英雄
              <span style="color: #775599; font-size: 14px"><b>{{ ownedCount }}</b></span>
            </div>
            <div class="stat-item">
              皮肤
              <span style="color: #ff0000; font-size: 14px"><b>{{ skinCount }}</b></span>
            </div>
          </div>
        </div>
        <!-- 设置面板 -->
        <div class="setting-panel">
          <div class="setting-grid">

            <div class="setting-item">
              <span class="setting-label">匹配锁定英雄</span>

              <el-select v-model="selectedHeroId" filterable :filter-method="soYingxiong" placeholder="搜索" clearable
                @clear="soYingxiongDel" style="width:72px">
                <!-- 这里循环 filterList，不是 this.$heroAll -->
                <el-option v-for="item in filterList" :key="item.heroId" :label="`${item.name}（${item.title}）`"
                  :value="item.heroId" />
              </el-select>

            </div>

            <div class="setting-item">
              <span class="setting-label">自动接受对局</span>
              <el-switch v-model="autoAccept" />
            </div>

            <div class="setting-item">
              <span class="setting-label">随机英雄秒选</span>
              <el-switch v-model="autoSubset" />
            </div>

            <div class="setting-item">
              <span class="setting-label">开局最小人数</span>
              <el-select v-model="startPlayerCount" filterable allow-create style="width: 72px;  " placeholder="人数"
                @change="kaijuChange">
                <el-option label="1/5" :value="1" />
                <el-option label="2/5" :value="2" />
                <el-option label="3/5" :value="3" />
                <el-option label="4/5" :value="4" />
                <el-option label="5/5" :value="5" />
              </el-select>
            </div>

            <div class="setting-item">
              <span class="setting-label">满人自动开局</span>
              <el-switch v-model="autoKaiju" @change="kaijuChangeBtn" />
            </div>

          </div>
        </div>
        <!-- 英雄头像网格：已选中的英雄排第一并加框，其余依次排列 -->
        <div class="hero-grid-wrap">
          <div v-if="session" class="section-label">
            <template v-if="!heroList.length">尚未选择英雄</template>
            <template v-else-if="heroList.length > 1">
              {{ heroList[1].source === 'bench' ? '点击其他英雄交换' : '点击其他英雄选择' }}
            </template>
          </div>
          <el-empty v-if="!session" description="未进入选英雄页面" style="color: #00ff00" :image-size="50" />

          <div class="hero-grid" v-else-if="heroList.length">
            <div v-for="hero in heroList" :key="hero.source + hero.id" class="hero-card"
              :class="[{ locked: !hero.zt, current: hero.current }, hero.current ? 'st-' + hero.status : '']"
              :title="hero.title" @click="btnHero(hero)">
              <span v-if="hero.current" class="current-tag">{{ hero.statusText }}</span>
              <img class="hero-img" :src="hero.imgUrl" :alt="hero.name" />
              <div class="hero-label">{{ hero.name }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { ElMessage } from 'element-plus'
import { findMyPickAction, pickFromSubset, tierText, countOwned, countSkins, heroView, getMyChampion } from './utils.mjs'

const CHAMP_STATUS_TEXT = { locked: '已锁定', picked: '当前英雄', intent: '预选' }

const lcu = window.lcu // preload.js 暴露的 IPC 桥
const SETTING_KEY = 'lolSetting'
const DEFAULT_AVATAR = 'https://game.gtimg.cn/images/lol/act/img/champion/Kaisa.png'

const PHASE_TEXT = {
  None: '主页',
  Lobby: '大厅/房间',
  Matchmaking: '排队中',
  ReadyCheck: '找到对局',
  ChampSelect: '选人界面',
  GameStart: '进入游戏中..',
  InProgress: '游戏中',
  Reconnect: '重新连接',
  WaitingForStats: '等待结算',
  PreEndOfGame: '结算中',
  EndOfGame: '游戏结束',
}

// 与客户端连接相关的状态（断开时重置），不包含用户设置
function gameState() {
  return {
    info: null,
    phase: null,
    gamezt: null,
    avatarUrl: DEFAULT_AVATAR,
    rankText: '-',
    ownedCount: '-',
    skinCount: '-',
    ownedIds: [],
    pickableIds: [],
    session: null,
    subset: [],
  }
}

export default {
  data() {
    return {
      ...gameState(),
      // 用户设置（持久化）
      autoAccept: false,
      autoKaiju: false,
      autoSubset: false,
      startPlayerCount: 5,
      selectedHeroId: '',
      // 搜索下拉
      filterList: [],
    }
  },

  computed: {
    // 自己当前的英雄（已锁定 / 已选中 / 预选）
    myChampion() {
      const mine = getMyChampion(this.session)
      if (!mine) return null
      return { ...mine, ...heroView(mine.id, this.$heroAll), statusText: CHAMP_STATUS_TEXT[mine.status] }
    },

    // 选人界面要展示的英雄：自己当前的英雄排第一，后面是板凳席（没有板凳席时为随机候选英雄）
    heroList() {
      const s = this.session
      const bench = s?.benchEnabled ? (s.benchChampions ?? []).map((b) => b.championId) : []
      const source = bench.length ? 'bench' : 'subset'
      const ids = bench.length ? bench : this.subset
      const mine = this.myChampion
      const others = ids
        .map(Number)
        .filter((id) => id !== mine?.id)
        .map((id) => ({
          id,
          source,
          ...heroView(id, this.$heroAll),
          zt: source === 'subset' || this.canPlay(id),
        }))
      if (!mine) return others
      return [{ ...mine, source: 'current', current: true, zt: true }, ...others]
    },
  },

  watch: {
    autoAccept() { this.save() },
    autoKaiju() { this.save() },
    autoSubset() { this.save() },
    startPlayerCount() { this.save() },
    selectedHeroId() { this.save() },
  },

  created() {
    this.attemptedActions = new Set() // 已尝试过的选人动作，避免重复请求
    this.pickableRequested = false
    this.unsubs = []

    this.filterList = Object.values(this.$heroAll || {})

    // 读取设置
    try {
      const obj = JSON.parse(localStorage.getItem(SETTING_KEY) || '{}')
      if (typeof obj.autoAccept === 'boolean') this.autoAccept = obj.autoAccept
      if (typeof obj.autoKaiju === 'boolean') this.autoKaiju = obj.autoKaiju
      if (typeof obj.autoSubset === 'boolean') this.autoSubset = obj.autoSubset
      if (obj.startPlayerCount) this.startPlayerCount = obj.startPlayerCount
      if (obj.selectedHeroId) this.selectedHeroId = obj.selectedHeroId
    } catch {
      localStorage.removeItem(SETTING_KEY)
    }
  },

  mounted() {
    if (!lcu) {
      console.warn('未检测到 window.lcu，请在 Electron 中运行')
      return
    }
    const on = (channel, cb) => this.unsubs.push(lcu.on(channel, cb))

    // 连接断开：重置游戏相关状态，保留设置
    on('wsClose', () => {
      Object.assign(this.$data, gameState())
      this.resetChampSelect()
    })

    on('loginGame', (res) => {
      this.info = res.data
      if (this.info?.profileIconId != null) {
        this.avatarUrl = 'https://cdn.communitydragon.org/latest/profile-icon/' + this.info.profileIconId
      }
    })

    on('ownedChampions', (res) => {
      if (!Array.isArray(res?.data)) return
      this.ownedIds = res.data.map((c) => Number(c.id))
      this.ownedCount = countOwned(res.data)
    })

    on('rankedStats', (res) => {
      this.rankText = tierText(res?.data)
    })

    on('skinList', (res) => {
      this.skinCount = Array.isArray(res?.data) ? countSkins(res.data) : '-'
    })

    on('gameZt', (res) => {
      const phase = res?.data
      this.phase = phase
      this.gamezt = PHASE_TEXT[phase] ?? phase ?? null
      if (phase !== 'ChampSelect') this.resetChampSelect()
      if (phase === 'ReadyCheck' && this.autoAccept) {
        lcu.invoke('acceptMatch')
      }
      if (phase === 'Lobby') this.checkAutoStart()
    })

    on('gameYes', (res) => {
      if (res?.eventType === 'Update') this.tryAutoStart(res.data)
    })

    on('champSession', (res) => {
      if (res?.eventType === 'Delete' || !res?.data) {
        this.resetChampSelect()
        return
      }
      this.session = res.data
      if (!this.pickableRequested) {
        this.pickableRequested = true
        lcu.invoke('getPickable').then((r) => {
          if (r.status && Array.isArray(r.data)) this.pickableIds = r.data.map(Number)
        })
      }
      this.tryAutoPick()
    })

    on('subsetChampions', (res) => {
      this.subset = res?.eventType !== 'Delete' && Array.isArray(res?.data) ? res.data.map(Number) : []
      this.tryAutoPick()
    })
  },

  beforeUnmount() {
    this.unsubs.forEach((off) => off())
  },

  methods: {
    canPlay(id) {
      id = Number(id)
      if (this.pickableIds.length) return this.pickableIds.includes(id)
      if (this.ownedIds.length) return this.ownedIds.includes(id)
      return true // 数据未知时不加锁
    },

    resetChampSelect() {
      this.session = null
      this.subset = []
      this.pickableIds = []
      this.pickableRequested = false
      this.attemptedActions.clear()
    },

    // 自动锁定 / 随机秒选：只在轮到自己时、对每个动作只尝试一次
    tryAutoPick() {
      const action = findMyPickAction(this.session)
      if (!action || this.attemptedActions.has(action.id)) return

      let championId = null
      if (this.subset.length) {
        if (this.autoSubset) championId = pickFromSubset(this.subset, this.selectedHeroId)
      } else if (!this.session.benchEnabled && this.selectedHeroId) {
        championId = Number(this.selectedHeroId)
      }
      if (!championId) return

      this.attemptedActions.add(action.id)
      lcu.invoke('pickChampion', { actionId: action.id, championId }).then((r) => {
        if (!r.status) ElMessage.warning('自动选择英雄失败：' + r.data)
      })
    },

    // 点击英雄头像
    async btnHero(hero) {
      if (!lcu || hero.current) return
      if (hero.source === 'bench') {
        const r = await lcu.invoke('swapBench', { championId: hero.id })
        if (!r.status) ElMessage.warning('交换失败：' + r.data)
        return
      }
      const action = findMyPickAction(this.session)
      if (!action) {
        ElMessage.info('还没轮到你选英雄')
        return
      }
      this.attemptedActions.add(action.id)
      const r = await lcu.invoke('pickChampion', { actionId: action.id, championId: hero.id })
      if (!r.status) ElMessage.warning('选择失败：' + r.data)
    },

    // 满足人数条件时自动开始排队（只在房间阶段触发，避免排队中重复请求）
    tryAutoStart(lobby) {
      if (!this.autoKaiju || this.phase !== 'Lobby' || !lobby) return
      if (lobby.canStartActivity && (lobby.members?.length ?? 0) >= this.startPlayerCount) {
        lcu.invoke('startSearch')
      }
    },

    async checkAutoStart() {
      if (!lcu || !this.autoKaiju) return
      const r = await lcu.invoke('getLobby')
      if (r.status) this.tryAutoStart(r.data)
    },

    kaijuChange() {
      this.checkAutoStart()
    },

    kaijuChangeBtn() {
      if (!lcu) return
      if (this.autoKaiju) {
        this.checkAutoStart()
      } else if (this.phase === 'Matchmaking') {
        lcu.invoke('stopSearch') // 关闭自动开局时停止排队
      }
    },

    soYingxiong(queryStr) {
      const heroArr = Object.values(this.$heroAll || {})
      if (!queryStr) {
        this.filterList = heroArr
        return
      }
      const q = queryStr.toLowerCase()
      this.filterList = heroArr.filter((item) =>
        [item.name, item.title, item.alias, item.keywords, item.heroId]
          .some((v) => String(v ?? '').toLowerCase().includes(q)),
      )
    },

    soYingxiongDel() {
      this.selectedHeroId = ''
      this.filterList = Object.values(this.$heroAll || {})
    },

    save() {
      localStorage.setItem(SETTING_KEY, JSON.stringify({
        autoAccept: this.autoAccept,
        autoKaiju: this.autoKaiju,
        autoSubset: this.autoSubset,
        startPlayerCount: this.startPlayerCount,
        selectedHeroId: this.selectedHeroId,
      }))
    },
  },
}
</script>

<style scoped>
/* 关键：app-wrap占满整个electron视口 */
.app-wrap {
  width: 100%;
  height: 100vh;
  display: flex;
  align-items: stretch;
  justify-content: stretch;
  background: radial-gradient(circle at top, #1b2438, #070b12 75%);
  background-image: radial-gradient(rgba(255, 255, 255, 0.08) 1px,
      transparent 1px);
  background-size: 24px 24px;
  padding: 0;
  box-sizing: border-box;
}

/* 霓虹炫彩边框 */
.neon-frame {
  flex: 1;
  position: relative;
  min-width: 320px;
  border-radius: 0;
  padding: 0;
  /* background: linear-gradient(135deg, #1b2438, #1b2438, #070b12, #070b12); */
  background-size: 300% 300%;
  animation: neonFlow 6s ease infinite;
  overflow: hidden;
}

@keyframes neonFlow {
  0% {
    background-position: 0% 50%;
  }

  50% {
    background-position: 100% 50%;
  }

  100% {
    background-position: 0% 50%;
  }
}

.container {
  height: 100%;
  display: flex;
  flex-direction: column;
  /* border-radius: 24px; */
  overflow: hidden;
  background: linear-gradient(160deg, #162032, #0b111b);
  padding: 20px 16px;
  box-sizing: border-box;
}

/* 顶部头像光环 */
.avatar-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 16px;
  flex-shrink: 0;
}

.avatar-ring {
  position: relative;
  width: min(144px, 25vw);
  height: min(144px, 25vw);
  margin-bottom: 12px;
}

.avatar-ring::after {
  content: '';
  position: absolute;
  inset: -6px;
  border-radius: 999px;
  background: conic-gradient(from 0deg,
      #20fffc,
      #9f4eff,
      #ff4ec9,
      #4effb8,
      #20fffc);
  animation: ringSpin 4s linear infinite;
  filter: blur(1px);
  z-index: 0;
}

@keyframes ringSpin {
  from {
    transform: rotate(0deg);
  }

  to {
    transform: rotate(360deg);
  }
}

.avatar {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  border-radius: 999px;
  object-fit: cover;
  border: 3px solid #111827;
}

.name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: clamp(18px, 3vw, 24px);
  color: #3ea2ca;
  font-weight: 700;
  margin-bottom: 8px;
}

.level-badge {
  color: #f8b84e;
  font-size: clamp(16px, 2.5vw, 20px);
}

.rank-tag {
  color: #d88bff;
  font-size: clamp(16px, 2.5vw, 20px);
}

.stat-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  width: 100%;
  margin-top: 6px;
}

.stat-item {
  text-align: center;
  color: #cbd5e1;
  font-size: clamp(12px, 2vw, 14px);
}

/* 设置面板 */
.setting-panel {
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: rgba(20, 30, 48, 0.62);
  padding: 14px 16px;
  margin-bottom: 16px;
}

.panel-title {
  color: #ffffff;
  font-size: clamp(16px, 2.5vw, 18px);
  font-weight: 600;
  margin-bottom: 12px;
}

.setting-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 12px;
}

.setting-item {
  display: flex;
  align-items: center;
  /* 删除 justify-content: space-between; 不再两端对齐 */
  color: #e2e8f0;
  font-size: clamp(13px, 2vw, 15px);
  padding: 7px 0;
  gap: 10px;
  /* 文字和控件之间固定间隙 */
}

/* 标签固定统一宽度，所有文字对齐 */
.setting-label {
  width: 88px;
  /* 统一标签宽度，可以自行调大/调小 */
  flex-shrink: 0;
}

.value-text {
  color: #93c5fd;
}

/* 已选中的英雄：排第一，加发光边框 */
.hero-card.current {
  cursor: default;
  border-color: #20fffc;
  box-shadow: 0 0 10px rgba(32, 255, 252, 0.55);
  background: rgba(32, 255, 252, 0.12);
}

.hero-card.current:hover {
  transform: none;
}

.hero-card.current.st-locked {
  border-color: #4effb8;
  box-shadow: 0 0 10px rgba(78, 255, 184, 0.6);
  background: rgba(78, 255, 184, 0.12);
}

.hero-card.current.st-intent {
  border-style: dashed;
  box-shadow: none;
}

.current-tag {
  position: absolute;
  top: 2px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  color: #0b111b;
  background: #20fffc;
}

.st-locked .current-tag {
  background: #4effb8;
}

.st-intent .current-tag {
  background: #cbd5e1;
}

.section-label {
  color: #94a3b8;
  font-size: 12px;
  margin-bottom: 6px;
  min-height: 16px;
}

/* 英雄网格容器：吃掉剩下全部高度，溢出内部滚动 */
.hero-grid-wrap {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 2px 0;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
}

.hero-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 8px 6px;
}

.hero-card {
  position: relative;
  border-radius: 12px;
  overflow: hidden;
  border: 2px solid transparent;
  background: rgba(255, 255, 255, 0.06);
  cursor: pointer;
  transition: all 0.22s ease;
}

.hero-card:hover {
  transform: scale(1.03);
  z-index: 99;
  border-color: rgba(32, 255, 252, 0.35);
}

/* .hero-card.active {
  border-color: #20fffc;
  box-shadow: 0 0 12px rgba(32, 255, 252, 0.45);
} */
.hero-img {
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: contain;
}

.hero-img.locked::after {
  content: "";
  position: absolute;
  bottom: 6px;
  left: 50%;
  transform: translateX(-50%);
  width: 32px;
  height: 32px;
  /* 锁图标，你可以用自己的锁图片，也可以用svg */
  /* 或者用svg内联，不用图片文件 */
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='white'%3E%3Cpath d='M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z'/%3E%3C/svg%3E");
  opacity: 0.85;
  pointer-events: none;
}

/* 锁定后禁止点击 */
.hero-img.locked {
  pointer-events: none;
}


/* ========= 追加锁定样式，不影响原有 ========= */
.hero-card.locked {
  position: relative;
  /* pointer-events: none; */
  /* cursor: not-allowed; */
}





.hero-card.locked::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: 30px;
  transform: translateX(-50%);
  width: 20px;
  height: 20px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23ffffff'%3E%3Cpath d='M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-size: contain;
  opacity: 0.9;
  pointer-events: none;
}


.hero-label {
  text-align: center;
  padding: 3px 2px 4px;
  color: #cbd5e1;
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
