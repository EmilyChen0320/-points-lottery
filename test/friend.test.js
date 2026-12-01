import assert from 'node:assert/strict'
import test from 'node:test'

import {
  ErrorCode,
  getFriendErrorDisplay,
  getTerminalLotteryErrorTitle,
  isFriendRequiredCode,
} from '../src/constants/errorCode.js'
import { getAddFriendUrl } from '../src/utils/friend.js'

test('basic ID 組出加好友連結，缺 @ 時自動補上', () => {
  assert.equal(getAddFriendUrl('@abc1234'), 'https://line.me/R/ti/p/%40abc1234')
  assert.equal(getAddFriendUrl('abc1234'), 'https://line.me/R/ti/p/%40abc1234')
  assert.equal(getAddFriendUrl(' @abc1234 '), 'https://line.me/R/ti/p/%40abc1234')
})

test('沒有 basic ID 時不產生連結', () => {
  assert.equal(getAddFriendUrl(''), '')
  assert.equal(getAddFriendUrl(undefined), '')
  assert.equal(getAddFriendUrl(null), '')
})

test('非好友錯誤顯示加好友文案並開啟引導', () => {
  const display = getFriendErrorDisplay(ErrorCode.MEMBER_FRIEND_REQUIRED)

  assert.equal(display.title, '加入好友後即可參與')
  assert.equal(isFriendRequiredCode(ErrorCode.MEMBER_FRIEND_REQUIRED), true)
})

test('暫時無法確認好友狀態時請使用者稍後再試，不顯示加好友引導', () => {
  const display = getFriendErrorDisplay(ErrorCode.MEMBER_FRIEND_CHECK_UNAVAILABLE)

  assert.equal(display.title, '暫時無法確認好友狀態')
  assert.equal(display.message, '請稍後再試一次')
  assert.equal(isFriendRequiredCode(ErrorCode.MEMBER_FRIEND_CHECK_UNAVAILABLE), false)
})

test('其他錯誤碼維持原本的處理', () => {
  assert.equal(getFriendErrorDisplay(''), null)
  assert.equal(getFriendErrorDisplay('CONFLICT'), null)
  assert.equal(getFriendErrorDisplay(ErrorCode.LOTTERY_NO_AVAILABLE_PRIZE), null)
  assert.equal(getTerminalLotteryErrorTitle(ErrorCode.MEMBER_FRIEND_REQUIRED), '')
})
