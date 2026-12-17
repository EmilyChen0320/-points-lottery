import test from 'node:test'
import assert from 'node:assert/strict'

import {
  formatInsufficientPointsMessage,
  getDrawResultTitle,
  getPointsShortage,
} from '../src/utils/luckyWheel.js'

test('點數不足時回傳還差的點數', () => {
  assert.equal(getPointsShortage(0, 10), 10)
  assert.equal(getPointsShortage(3, 10), 7)
})

test('點數足夠時差額為 0', () => {
  assert.equal(getPointsShortage(10, 10), 0)
  assert.equal(getPointsShortage(200, 10), 0)
})

test('點數不足提示同時顯示需要與目前點數', () => {
  assert.equal(formatInsufficientPointsMessage(0, 10), '點數不足：需要 10 點，目前 0 點')
})

test('抽中一般獎品時標題為恭喜中獎', () => {
  assert.equal(
    getDrawResultTitle({ drawStatus: 'success', isWon: true, isLost: false, isConsolation: false }),
    '恭喜中獎',
  )
})

test('抽中安慰獎時標題不顯示恭喜中獎', () => {
  assert.equal(
    getDrawResultTitle({ drawStatus: 'success', isWon: true, isLost: false, isConsolation: true }),
    '感謝參與',
  )
})

test('未中獎與失敗時維持原標題', () => {
  assert.equal(
    getDrawResultTitle({ drawStatus: 'success', isWon: false, isLost: true, isConsolation: false }),
    '銘謝惠顧',
  )
  assert.equal(
    getDrawResultTitle({ drawStatus: 'fail', isWon: false, isLost: false, isConsolation: false }),
    '抽獎失敗',
  )
})
