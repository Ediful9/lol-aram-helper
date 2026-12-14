// 渲染进程用的纯函数（无 Vue / Electron 依赖，便于单元测试）

/**
 * 在选人会话里找到“轮到自己、尚未完成”的选英雄动作
 * @returns {object | null} action（含 id），没有则为 null
 */
export function findMyPickAction(session) {
  if (!session || !Array.isArray(session.actions)) return null
  const cellId = session.localPlayerCellId
  for (const group of session.actions) {
    if (!Array.isArray(group)) continue
    for (const a of group) {
      if (a.actorCellId === cellId && a.type === 'pick' && !a.completed && a.isInProgress) {
        return a
      }
    }
  }
  return null
}

/** 候选英雄中优先选预设英雄，否则选第一个 */
export function pickFromSubset(subset, preferredId) {
  if (!Array.isArray(subset) || subset.length === 0) return null
  const pref = Number(preferredId)
  if (pref && subset.map(Number).includes(pref)) return pref
  return Number(subset[0])
}

const TIER_NAMES = {
  IRON: '坚韧黑铁',
  BRONZE: '英勇黄铜',
  SILVER: '不屈白银',
  GOLD: '荣耀黄金',
  PLATINUM: '华贵铂金',
  EMERALD: '流光翡翠',
  DIAMOND: '璀璨钻石',
  MASTER: '超凡大师',
  GRANDMASTER: '傲世宗师',
  CHALLENGER: '最强王者',
}
const APEX = ['MASTER', 'GRANDMASTER', 'CHALLENGER']

/**
 * 把 /lol-ranked/v1/current-ranked-stats 的返回转成段位文字（单双排优先，其次灵活组排）
 */
export function tierText(stats) {
  if (!stats) return '-'
  const fromMap = (q) => stats.queueMap?.[q]
  const fromList = (q) => (Array.isArray(stats.queues) ? stats.queues.find((x) => x.queueType === q) : null)
  for (const q of ['RANKED_SOLO_5x5', 'RANKED_FLEX_SR']) {
    const e = fromMap(q) || fromList(q)
    const tier = e?.tier
    if (tier && TIER_NAMES[tier]) {
      const div = e.division && e.division !== 'NA' && !APEX.includes(tier) ? ' ' + e.division : ''
      return TIER_NAMES[tier] + div
    }
  }
  return '未定级'
}

/** 统计真正拥有（非周免/租借）的英雄数量 */
export function countOwned(list) {
  if (!Array.isArray(list)) return 0
  return list.filter((c) => (c.ownership ? c.ownership.owned === true : true)).length
}

/** 统计拥有的非默认皮肤数量（skins-minimal 返回） */
export function countSkins(list) {
  if (!Array.isArray(list)) return 0
  return list.filter((s) => s.ownership?.owned === true && !s.isBase).length
}

/**
 * 英雄展示信息；本地字典没有的新英雄用 ID 兜底，图片走 communitydragon
 */
export function heroView(id, heroAll) {
  const h = heroAll?.[Number(id)]
  if (h) {
    return {
      name: h.name,
      title: h.title,
      imgUrl: 'https://game.gtimg.cn/images/lol/act/img/champion/' + h.alias + '.png',
    }
  }
  return {
    name: '英雄#' + id,
    title: '',
    imgUrl: 'https://cdn.communitydragon.org/latest/champion/' + id + '/square',
  }
}

/**
 * 选人会话中自己当前的英雄
 * @returns {{ id: number, status: 'locked' | 'picked' | 'intent' } | null}
 *   locked：已锁定；picked：已选中未锁定（如大乱斗分配/交换后）；intent：只是预选
 */
export function getMyChampion(session) {
  if (!session || !Array.isArray(session.myTeam)) return null
  const cellId = session.localPlayerCellId
  const me = session.myTeam.find((m) => m.cellId === cellId)
  if (!me) return null
  const lockedAction = (session.actions ?? [])
    .flat()
    .find((a) => a.actorCellId === cellId && a.type === 'pick' && a.completed && a.championId)
  if (lockedAction) return { id: Number(lockedAction.championId), status: 'locked' }
  if (me.championId) return { id: Number(me.championId), status: 'picked' }
  if (me.championPickIntent) return { id: Number(me.championPickIntent), status: 'intent' }
  return null
}
