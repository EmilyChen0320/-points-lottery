export const ErrorCode = Object.freeze({
  LOTTERY_NO_AVAILABLE_PRIZE: 'LOTTERY_NO_AVAILABLE_PRIZE',
  LOTTERY_NOT_CONFIGURED: 'LOTTERY_NOT_CONFIGURED',
  MEMBER_FRIEND_REQUIRED: 'MEMBER_FRIEND_REQUIRED',
  MEMBER_FRIEND_CHECK_UNAVAILABLE: 'MEMBER_FRIEND_CHECK_UNAVAILABLE',
})

/**
 * 抽獎分類 code 對應的結果標題。
 * 這兩種情境重送不會改變結果，結果頁不提供重試入口。
 */
export const getTerminalLotteryErrorTitle = (code) => {
  if (code === ErrorCode.LOTTERY_NO_AVAILABLE_PRIZE) return '獎品已抽完'
  if (code === ErrorCode.LOTTERY_NOT_CONFIGURED) return '活動準備中'
  return ''
}

export const isFriendRequiredCode = (code) => code === ErrorCode.MEMBER_FRIEND_REQUIRED

/**
 * 集點、打卡、兌換因好友狀態被拒絕時的結果文案
 * @param {string} code - 後端回應的 code
 * @returns {{ title: string, message: string } | null} 不是好友相關錯誤時回 null
 */
export const getFriendErrorDisplay = (code) => {
  if (code === ErrorCode.MEMBER_FRIEND_REQUIRED) {
    return { title: '加入好友後即可參與', message: '本活動限官方帳號好友參加' }
  }
  if (code === ErrorCode.MEMBER_FRIEND_CHECK_UNAVAILABLE) {
    return { title: '暫時無法確認好友狀態', message: '請稍後再試一次' }
  }
  return null
}
