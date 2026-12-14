import test from 'node:test'
import assert from 'node:assert/strict'
import {
  findMyPickAction,
  pickFromSubset,
  tierText,
  countOwned,
  countSkins,
  heroView,
} from '../src-render/utils.mjs'

test('findMyPickAction 返回自己正在进行的 pick 动作（action.id 而非 cellId）', () => {
  const session = {
    localPlayerCellId: 2,
    actions: [
      [{ id: 10, actorCellId: 2, type: 'ban', completed: false, isInProgress: true }],
      [
        { id: 11, actorCellId: 1, type: 'pick', completed: false, isInProgress: true },
        { id: 12, actorCellId: 2, type: 'pick', completed: false, isInProgress: true },
      ],
    ],
  }
  assert.equal(findMyPickAction(session).id, 12)
})

test('findMyPickAction 未轮到 / 已完成 / 无数据时返回 null', () => {
  assert.equal(findMyPickAction(null), null)
  assert.equal(findMyPickAction({ localPlayerCellId: 0, actions: [] }), null)
  assert.equal(
    findMyPickAction({
      localPlayerCellId: 0,
      actions: [[{ id: 1, actorCellId: 0, type: 'pick', completed: false, isInProgress: false }]],
    }),
    null,
  )
  assert.equal(
    findMyPickAction({
      localPlayerCellId: 0,
      actions: [[{ id: 1, actorCellId: 0, type: 'pick', completed: true, isInProgress: true }]],
    }),
    null,
  )
})

test('pickFromSubset 优先预设英雄', () => {
  assert.equal(pickFromSubset([1, 2, 3], '2'), 2)
  assert.equal(pickFromSubset([1, 2, 3], '99'), 1)
  assert.equal(pickFromSubset([1, 2, 3], ''), 1)
  assert.equal(pickFromSubset([], '1'), null)
})

test('tierText', () => {
  assert.equal(tierText({ queueMap: { RANKED_SOLO_5x5: { tier: 'GOLD', division: 'II' } } }), '荣耀黄金 II')
  assert.equal(tierText({ queueMap: { RANKED_SOLO_5x5: { tier: 'MASTER', division: 'NA' } } }), '超凡大师')
  assert.equal(
    tierText({ queueMap: { RANKED_SOLO_5x5: { tier: '' }, RANKED_FLEX_SR: { tier: 'SILVER', division: 'IV' } } }),
    '不屈白银 IV',
  )
  assert.equal(tierText({ queues: [{ queueType: 'RANKED_SOLO_5x5', tier: 'IRON', division: 'I' }] }), '坚韧黑铁 I')
  assert.equal(tierText({ queueMap: {} }), '未定级')
  assert.equal(tierText(null), '-')
})

test('countOwned 排除周免/租借', () => {
  const list = [
    { id: 1, ownership: { owned: true } },
    { id: 2, ownership: { owned: false } },
    { id: 3 },
  ]
  assert.equal(countOwned(list), 2)
  assert.equal(countOwned(null), 0)
})

test('countSkins 只统计拥有的非默认皮肤', () => {
  const list = [
    { isBase: true, ownership: { owned: true } },
    { isBase: false, ownership: { owned: true } },
    { isBase: false, ownership: { owned: false } },
  ]
  assert.equal(countSkins(list), 1)
})

test('heroView 字典缺失时兜底', () => {
  const dict = { 145: { name: '卡莎', title: '虚空之女', alias: 'Kaisa' } }
  assert.equal(heroView(145, dict).name, '卡莎')
  assert.match(heroView('145', dict).imgUrl, /Kaisa\.png$/)
  const unknown = heroView(9999, dict)
  assert.equal(unknown.name, '英雄#9999')
  assert.match(unknown.imgUrl, /champion\/9999\/square$/)
})

test('getMyChampion 区分已锁定 / 已选中 / 预选', async () => {
  const { getMyChampion } = await import('../src-render/utils.mjs')
  const base = { localPlayerCellId: 1, myTeam: [{ cellId: 0, championId: 5 }, { cellId: 1, championId: 0, championPickIntent: 0 }] }
  assert.equal(getMyChampion(null), null)
  assert.equal(getMyChampion(base), null)
  assert.deepEqual(
    getMyChampion({ ...base, myTeam: [{ cellId: 1, championId: 0, championPickIntent: 22 }] }),
    { id: 22, status: 'intent' },
  )
  assert.deepEqual(getMyChampion({ ...base, myTeam: [{ cellId: 1, championId: 62 }] }), { id: 62, status: 'picked' })
  assert.deepEqual(
    getMyChampion({
      ...base,
      myTeam: [{ cellId: 1, championId: 62 }],
      actions: [[{ actorCellId: 1, type: 'pick', completed: true, championId: 62 }]],
    }),
    { id: 62, status: 'locked' },
  )
})
