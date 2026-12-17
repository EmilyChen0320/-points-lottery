export const getPointsShortage = (currentPoints, drawCost) => {
  const shortage = Number(drawCost ?? 0) - Number(currentPoints ?? 0)
  return shortage > 0 ? shortage : 0
}

export const formatInsufficientPointsMessage = (currentPoints, drawCost) =>
  `點數不足：需要 ${Number(drawCost ?? 0)} 點，目前 ${Number(currentPoints ?? 0)} 點`

// 安慰獎（如「銘謝惠顧」）後端仍以 won 回傳，標題不可顯示成「恭喜中獎」
export const getDrawResultTitle = ({ drawStatus, isWon, isLost, isConsolation }) => {
  if (drawStatus !== 'success') return '抽獎失敗'
  if (isConsolation) return '感謝參與'
  if (isWon) return '恭喜中獎'
  if (isLost) return '銘謝惠顧'
  return '抽獎完成'
}
