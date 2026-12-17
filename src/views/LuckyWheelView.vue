<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import lottie from 'lottie-web'
import NavBar from '../components/layout/NavBar.vue'
import backgroundImage from '../assets/images/background.png'
import giftGroupImage from '../assets/images/Group.png'
import spinWheelAnimation from '../assets/animations/spin-wheel.json'
import FriendRequiredCard from '../components/FriendRequiredCard.vue'
import {
  getFriendErrorDisplay,
  getTerminalLotteryErrorTitle,
  isFriendRequiredCode,
} from '../constants/errorCode'
import pointActivityService from '../services/pointActivityService'
import { useUserStore } from '../stores/userStore'
import { formatDrawPrizeTitle } from '../utils/rewardDisplay'
import { shouldShowLotteryProbability } from '../utils/lotteryDisplay'
import {
  formatInsufficientPointsMessage,
  getDrawResultTitle,
  getPointsShortage,
} from '../utils/luckyWheel'

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()
const { userId, testMode } = storeToRefs(userStore)

const activityId = computed(() => String(route.params.activityId ?? ''))
const lotteryId = computed(() => String(route.params.lotteryId ?? ''))
const lineUserId = computed(() => {
  if (testMode.value) {
    return userId.value || window.endpoint?.lineUserId || window.endpoint?.testUserId || ''
  }
  return userId.value || ''
})

const wheelContainer = ref(null)
const wheelAnimationReady = ref(false)
let animationInstance = null

const getSanitizedSpinWheelAnimation = () => {
  const animationData = JSON.parse(JSON.stringify(spinWheelAnimation))
  animationData.layers = (animationData.layers ?? []).filter(
    (layer) => layer?.nm !== 'Shape Layer 1',
  )
  return animationData
}

const loading = ref(true)
const drawing = ref(false)
const errorMessage = ref('')
const drawErrorMessage = ref('')
const drawErrorCode = ref('')
const drawStatus = ref('idle')
/** 最近一次 POST redeem/lotteries 的 lottery_record（含 prize） */
const lastLotteryRecord = ref(null)
const lottery = ref(null)
const currentPoints = ref(0)
const remainingCount = ref(0)
const myCouponUrl = ref('')
const myCouponUrlLoading = ref(false)
const myCouponUrlError = ref('')

const drawCost = computed(() => Number(lottery.value?.points_required ?? 0))
const showProbability = computed(() => shouldShowLotteryProbability(lottery.value))
const prizeItems = computed(() =>
  (lottery.value?.prizes ?? []).map((item) => ({
    id: item.id,
    label: item.name || '未命名獎品',
    rate: formatProbability(item.probability),
    image: item.image || '',
    isConsolation: Boolean(item.is_consolation),
  })),
)

const parseLotteryRecordFromRedeemResponse = (response) => {
  const data = response?.result?.data ?? {}
  const record = data?.lottery_record ?? data?.record ?? null
  if (!record || typeof record !== 'object') return null
  return record
}

const extractCouponCodeFromObject = (obj) => {
  if (!obj || typeof obj !== 'object') return ''
  const direct =
    obj.code ||
    obj.coupon_code ||
    obj.redeem_code ||
    obj.promotion_code ||
    obj.serial_number
  if (direct) return String(direct)
  if (obj.user_coupon_code && typeof obj.user_coupon_code === 'object') {
    const nested = extractCouponCodeFromObject(obj.user_coupon_code)
    if (nested) return nested
  }
  return ''
}

const findNestedValue = (obj, matcher, depth = 4) => {
  if (!obj || typeof obj !== 'object' || depth < 0) return ''

  for (const [key, value] of Object.entries(obj)) {
    if (matcher(key, value)) return String(value)
    if (value && typeof value === 'object') {
      const nested = findNestedValue(value, matcher, depth - 1)
      if (nested) return nested
    }
  }

  return ''
}

const resolveLotteryUserCouponCodeId = (record) => {
  const nested = record?.user_coupon_code
  const candidates = [
    nested?.id,
    nested?.user_coupon_code_id,
    record?.user_coupon_code_id,
  ]
  const hit = candidates.find((value) => value !== undefined && value !== null && value !== '')
  if (hit) return String(hit)

  return findNestedValue(
    record,
    (key, value) =>
      key === 'user_coupon_code_id' &&
      value !== undefined &&
      value !== null &&
      value !== '',
  )
}

const drawRecordStatus = computed(() => String(lastLotteryRecord.value?.status ?? '').toLowerCase())
const drawPrize = computed(() => lastLotteryRecord.value?.prize ?? null)
const isDrawCouponPrize = computed(() => {
  const p = drawPrize.value
  const prizeType = String(p?.type ?? p?.prize_type ?? '').toLowerCase()
  return (
    prizeType === 'coupon' ||
    Boolean(resolveLotteryUserCouponCodeId(lastLotteryRecord.value)) ||
    Boolean(extractCouponCodeFromObject(lastLotteryRecord.value?.user_coupon_code))
  )
})
const drawCouponName = computed(() => {
  return String(drawPrize.value?.name ?? '').trim()
})
const drawCouponDescription = computed(() => {
  return String(drawPrize.value?.description || drawPrize.value?.instructions || '').trim()
})
const drawPrizeTitle = computed(() => {
  const p = drawPrize.value
  if (!p || typeof p !== 'object') return ''
  if (isDrawCouponPrize.value) return drawCouponName.value || '優惠券'
  return formatDrawPrizeTitle(p)
})
const drawPrizeSubtitle = computed(() => {
  const p = drawPrize.value
  if (isDrawCouponPrize.value) return drawCouponDescription.value
  if (!p?.content) return ''
  const title = drawPrizeTitle.value
  const content = String(p.content).trim()
  if (!content || content === title) return ''
  return content
})
const drawIsConsolation = computed(() => Boolean(drawPrize.value?.is_consolation))
const isDrawWon = computed(() => drawRecordStatus.value === 'won')
const isDrawLost = computed(() => ['lost', 'lose', 'missed', 'no_win'].includes(drawRecordStatus.value))

const pickImageUrl = (obj) => {
  if (!obj || typeof obj !== 'object') return ''
  const candidates = [obj.image, obj.image_url, obj.cover_image, obj.cover_url, obj.thumbnail]
  const hit = candidates.find((v) => typeof v === 'string' && v.trim())
  return hit ? hit.trim() : ''
}

/** 兌獎回應的 prize 圖，或從活動獎品清單依 id 補上（後端常在 redeem 的 prize 省略 image） */
const drawPrizeImageUrl = computed(() => {
  const p = drawPrize.value
  if (!p || typeof p !== 'object') return ''
  const fromPrize = pickImageUrl(p)
  if (fromPrize) return fromPrize
  const prizeId = p.id
  if (!prizeId || !Array.isArray(lottery.value?.prizes)) return ''
  const match = lottery.value.prizes.find((row) => row?.id === prizeId)
  return pickImageUrl(match || {})
})

const drawPrizeImageError = ref(false)

watch(
  () => [drawPrize.value?.id, drawPrizeImageUrl.value],
  () => {
    drawPrizeImageError.value = false
  },
)

const shouldShowDrawPrizeImage = computed(
  () => Boolean(drawPrizeImageUrl.value) && !drawPrizeImageError.value,
)

const onDrawPrizeImageError = () => {
  drawPrizeImageError.value = true
}

const resultTitle = computed(() =>
  getDrawResultTitle({
    drawStatus: drawStatus.value,
    isWon: isDrawWon.value,
    isLost: isDrawLost.value,
    isConsolation: drawIsConsolation.value,
  }),
)

const friendError = computed(() => getFriendErrorDisplay(drawErrorCode.value))
const isFriendRequired = computed(() => isFriendRequiredCode(drawErrorCode.value))
const drawFailMessage = computed(
  () => friendError.value?.message || drawErrorMessage.value || '抽獎失敗，請稍後再試',
)

const drawResultTitle = computed(() => {
  if (drawStatus.value === 'success') return resultTitle.value
  return friendError.value?.title || getTerminalLotteryErrorTitle(drawErrorCode.value) || resultTitle.value
})

const resultChipText = computed(() => {
  if (drawStatus.value === 'success') {
    return `已扣除 ${drawCost.value} 點，剩餘 ${currentPoints.value} 點`
  }

  return drawFailMessage.value
})

const resetMyCouponUrl = () => {
  myCouponUrl.value = ''
  myCouponUrlLoading.value = false
  myCouponUrlError.value = ''
}

const fetchMyCouponUrl = async () => {
  resetMyCouponUrl()
  if (!isDrawCouponPrize.value) return

  myCouponUrlLoading.value = true
  try {
    const response = await pointActivityService.getLiffApps()
    const apps = response?.result?.data ?? response?.data ?? {}
    const url = String(apps?.my_coupon?.actions?.index?.url ?? '').trim()
    if (!url) {
      throw new Error('找不到票券夾連結')
    }
    myCouponUrl.value = url
  } catch (error) {
    myCouponUrl.value = ''
    myCouponUrlError.value = '票券夾連結讀取失敗，請稍後再試'
    console.error('取得票券夾 LIFF 連結失敗:', error)
  } finally {
    myCouponUrlLoading.value = false
  }
}

const goToMyCoupon = () => {
  if (!myCouponUrl.value) return
  window.location.href = myCouponUrl.value
}

const drawResultCardHeadline = computed(() => {
  if (isDrawWon.value && drawPrizeTitle.value) return '您獲得'
  if (isDrawLost.value) return '本次未中獎'
  return '抽獎已完成'
})

const hasEnoughPoints = computed(() => currentPoints.value >= drawCost.value)
const isUnlimitedDailyEntries = computed(() => Number(lottery.value?.daily_limit ?? 0) === -1)
const hasRemainingEntries = computed(
  () => isUnlimitedDailyEntries.value || remainingCount.value > 0,
)
const remainingCountText = computed(() =>
  isUnlimitedDailyEntries.value ? '今日不限次數' : `今日剩餘 ${remainingCount.value} 次`,
)
const canDraw = computed(() => hasEnoughPoints.value && hasRemainingEntries.value)
const drawButtonDisabled = computed(() => drawing.value || !canDraw.value)
const pointsShortage = computed(() => getPointsShortage(currentPoints.value, drawCost.value))
const insufficientPointsMessage = computed(() =>
  formatInsufficientPointsMessage(currentPoints.value, drawCost.value),
)
const drawButtonText = computed(() => {
  if (drawing.value) return '抽獎中...'
  if (!hasEnoughPoints.value) return '點數不足，無法抽獎'
  if (!hasRemainingEntries.value) return '今日抽獎次數已用完'
  return `抽獎（消耗 ${drawCost.value} 點）`
})

const formatProbability = (value) => {
  const numericValue = Number(value ?? 0)
  if (Number.isNaN(numericValue)) return '--'
  if (numericValue >= 0 && numericValue <= 1) {
    return `${(numericValue * 100).toFixed(2)}%`
  }
  return `${numericValue.toFixed(2)}%`
}

const applyLotteryDetail = (data) => {
  lottery.value = data ?? null
  currentPoints.value = Number(data?.line_user?.points ?? 0)
  remainingCount.value = Number(data?.line_user?.remaining_entries_today ?? 0)
}

const fetchLotteryInfo = async () => {
  if (!activityId.value || !lotteryId.value) {
    errorMessage.value = '缺少活動或抽獎參數'
    loading.value = false
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const response = await pointActivityService.getLotteryInfo(activityId.value, lotteryId.value, {
      line_user_id: lineUserId.value,
    })

    applyLotteryDetail(response?.result?.data ?? null)
  } catch (error) {
    console.error('取得幸運大轉盤資料失敗:', error)
    errorMessage.value = error?.message || '取得抽獎資料失敗，請稍後再試'
  } finally {
    loading.value = false
  }
}

const initWheelAnimation = () => {
  if (!wheelContainer.value) return
  if (animationInstance) return

  animationInstance = lottie.loadAnimation({
    container: wheelContainer.value,
    renderer: 'svg',
    loop: true,
    autoplay: false,
    animationData: getSanitizedSpinWheelAnimation(),
  })

  wheelContainer.value.style.background = 'transparent'
  wheelAnimationReady.value = true
  syncWheelAnimation()
}

// 不能抽獎時停住轉盤，避免會員以為正在抽獎或頁面卡住
const syncWheelAnimation = () => {
  if (!animationInstance) return
  if (canDraw.value) {
    animationInstance.play()
  } else {
    animationInstance.goToAndStop(0, true)
  }
}

watch(canDraw, syncWheelAnimation)

const destroyWheelAnimation = () => {
  if (animationInstance) {
    animationInstance.destroy()
    animationInstance = null
  }
  wheelAnimationReady.value = false
}

const handleDraw = async () => {
  if (drawing.value) return

  if (!lineUserId.value) {
    drawStatus.value = 'fail'
    drawErrorMessage.value = '缺少 LINE 使用者資訊，請重新開啟頁面'
    return
  }

  if (!hasEnoughPoints.value) {
    drawStatus.value = 'fail'
    drawErrorMessage.value = insufficientPointsMessage.value
    return
  }

  if (!hasRemainingEntries.value) {
    drawStatus.value = 'fail'
    drawErrorMessage.value = '今日抽獎次數已用完'
    return
  }

  drawing.value = true
  drawErrorMessage.value = ''
  drawErrorCode.value = ''

  try {
    const redeemResponse = await pointActivityService.redeemLottery(activityId.value, {
      lotteryId: lotteryId.value,
      lineUserId: lineUserId.value,
    })

    lastLotteryRecord.value = parseLotteryRecordFromRedeemResponse(redeemResponse)
    await fetchMyCouponUrl()

    const detailResponse = await pointActivityService.getLotteryInfo(activityId.value, lotteryId.value, {
      line_user_id: lineUserId.value,
    })
    applyLotteryDetail(detailResponse?.result?.data ?? null)
    drawStatus.value = 'success'
  } catch (error) {
    drawStatus.value = 'fail'
    drawErrorCode.value = error?.code || ''
    drawErrorMessage.value = error?.message || '抽獎失敗，請稍後再試'
  } finally {
    drawing.value = false
  }
}

watch(
  () => loading.value,
  async (isLoading) => {
    if (!isLoading && drawStatus.value === 'idle') {
      await nextTick()
      initWheelAnimation()
    }
  },
)

watch(
  () => drawStatus.value,
  async (status) => {
    if (status === 'idle' && !loading.value) {
      await nextTick()
      initWheelAnimation()
      return
    }

    if (status !== 'idle') {
      destroyWheelAnimation()
    }
  },
)

const drawAgain = () => {
  lastLotteryRecord.value = null
  drawErrorCode.value = ''
  resetMyCouponUrl()
  drawStatus.value = 'idle'
}

const backToRedeemHome = () => {
  if (!activityId.value) {
    router.push('/')
    return
  }
  router.push({ name: 'redeem-home', params: { activityId: activityId.value } })
}

onMounted(async () => {
  await fetchLotteryInfo()
})

onBeforeUnmount(() => {
  destroyWheelAnimation()
})
</script>

<template>
  <main
    class="mx-auto min-h-screen w-full max-w-[393px] bg-cover bg-top bg-no-repeat"
    :style="{ backgroundImage: `url(${backgroundImage})` }"
  >
    <NavBar :title="drawStatus === 'idle' ? (lottery?.name || '幸運大轉盤') : '抽獎結果'" />

    <template v-if="loading">
      <section class="px-4 pt-6">
        <div class="rounded-lg bg-white px-4 py-10 text-center text-sm text-[#757575] shadow-[0_0_6px_rgba(0,0,0,0.10)]">
          抽獎資料載入中...
        </div>
      </section>
    </template>

    <template v-else-if="errorMessage">
      <section class="px-4 pt-6">
        <div class="rounded-lg bg-[#fff4f4] px-4 py-10 text-center text-sm text-[#d35b5b] shadow-[0_0_6px_rgba(0,0,0,0.10)]">
          {{ errorMessage }}
        </div>
      </section>
    </template>

    <section v-else-if="drawStatus === 'idle'" class="px-4 pb-6 pt-8">
      <div class="flex flex-col items-center">
        <p class="text-[14px] font-medium text-white">
          我的點數 <span class="text-[20px] font-bold">{{ currentPoints }}</span> 點
          <span class="mx-1 opacity-60">|</span>
          {{ remainingCountText }}
        </p>
        <div class="relative mt-3 flex h-[250px] w-[250px] items-center justify-center">
          <div
            ref="wheelContainer"
            class="relative z-10 h-[220px] w-[220px] overflow-hidden rounded-full transition [&_svg]:h-full [&_svg]:w-full [&_svg]:!bg-transparent"
            :class="{ 'opacity-50 grayscale': !canDraw }"
          ></div>
          <div
            v-if="!wheelAnimationReady"
            class="absolute inset-0 z-0 flex items-center justify-center text-sm font-medium text-white/75"
          >
            載入轉盤中...
          </div>
        </div>
      </div>

      <button
        type="button"
        class="mt-6 w-full rounded-md bg-[#A660A3] py-3 text-[17px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
        :disabled="drawButtonDisabled"
        @click="handleDraw"
      >
        {{ drawButtonText }}
      </button>

      <template v-if="!hasEnoughPoints">
        <p class="mt-3 rounded-md bg-[#fff4f4] px-3 py-2 text-center text-[14px] font-medium text-[#d35b5b]">
          {{ insufficientPointsMessage }}，還差 {{ pointsShortage }} 點
        </p>
        <article class="mt-4 rounded-md bg-white px-4 py-3 shadow-[0_0_4px_rgba(0,0,0,0.12)]">
          <h2 class="text-[17px] font-bold leading-5 text-[#495057]">如何獲得更多點數？</h2>
          <p class="mt-2 text-[14px] leading-5 text-[#757575]">
            回到活動首頁查看這個活動的集點方式
          </p>
          <button
            type="button"
            class="mt-3 w-full rounded-md border border-[#A660A3] bg-white py-2.5 text-[15px] font-bold text-[#A660A3]"
            @click="backToRedeemHome"
          >
            前往活動首頁
          </button>
        </article>
      </template>

      <article
        class="relative mt-6 rounded-md bg-gradient-to-b from-white to-[rgba(166,96,163,0.08)] p-4 shadow-[0_0_6px_rgba(0,0,0,0.10)]"
      >
        <h2 class="text-[14px] font-semibold text-[#A660A3]">獎品清單</h2>
        <ul class="mt-3 space-y-2 pr-[96px]">
          <li v-for="item in prizeItems" :key="item.id" class="text-[12px] text-[#757575]">
            <div class="min-w-0">
              <span class="block truncate">{{ item.label }}</span>
              <span
                v-if="item.isConsolation"
                class="mt-1 inline-flex rounded-sm bg-[rgba(244,159,37,0.12)] px-2 py-0.5 text-[10px] text-[#F49F25]"
              >
                安慰獎
              </span>
              <span v-if="showProbability" class="mt-1 block font-medium">{{ item.rate }}</span>
            </div>
          </li>
        </ul>
        <img
          :src="giftGroupImage"
          alt="gift decoration"
          class="pointer-events-none absolute bottom-[-9px] right-5 h-24 w-24 object-contain"
        />
      </article>
    </section>

    <section v-else class="px-4 pb-6 pt-8">
      <div class="flex flex-col items-center">
        <div class="flex h-[42px] w-[42px] items-center justify-center rounded-full border-2 border-white text-xl font-bold text-white">
          {{ drawStatus === 'success' ? '✓' : '✕' }}
        </div>
        <h1 class="mt-3 text-[20px] font-bold text-white">{{ drawResultTitle }}</h1>
        <p
          class="mt-2 inline-flex items-center justify-center rounded-[24px] border border-white bg-[#A660A3] px-8 py-2 text-[14px] font-medium leading-6 text-white"
        >
          {{ resultChipText }}
        </p>
      </div>

      <article
        v-if="drawStatus === 'success'"
        class="mt-10 rounded-lg border border-[#E8E8E8] bg-white px-6 py-8 shadow-[0_0_6px_rgba(0,0,0,0.10)]"
      >
        <h2 class="text-center text-[17px] font-bold leading-5 text-[#495057]">{{ drawResultCardHeadline }}</h2>
        <template v-if="isDrawWon && drawPrizeTitle">
          <div v-if="shouldShowDrawPrizeImage" class="mt-5 flex justify-center">
            <div
              class="flex h-40 w-40 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[rgba(166,96,163,0.06)] ring-1 ring-[rgba(166,96,163,0.12)]"
            >
              <img
                :src="drawPrizeImageUrl"
                :alt="drawPrizeTitle"
                class="max-h-full max-w-full object-contain"
                @error="onDrawPrizeImageError"
              />
            </div>
          </div>
          <p
            class="text-center text-[22px] font-bold leading-7 text-[#A660A3]"
            :class="shouldShowDrawPrizeImage ? 'mt-4' : 'mt-3'"
          >
            {{ drawPrizeTitle }}
          </p>
          <p v-if="drawPrizeSubtitle" class="mt-2 text-center text-sm leading-5 text-[#757575]">
            {{ drawPrizeSubtitle }}
          </p>
          <div v-if="isDrawCouponPrize" class="mt-5 rounded-md bg-[#faf9fc] px-4 py-4 text-center">
            <p class="text-sm font-medium text-[#495057]">
              已自動加入您的票券夾
            </p>
            <button
              type="button"
              class="mt-3 w-full rounded-md bg-[#A660A3] py-3 text-[15px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
              :disabled="myCouponUrlLoading || !myCouponUrl"
              @click="goToMyCoupon"
            >
              {{ myCouponUrlLoading ? '票券夾連結讀取中...' : '前往票券夾' }}
            </button>
            <p v-if="myCouponUrlError" class="mt-2 text-xs leading-4 text-[#d35b5b]">
              {{ myCouponUrlError }}
            </p>
          </div>
          <div v-if="drawIsConsolation" class="mt-3 flex justify-center">
            <span class="inline-flex rounded-sm bg-[rgba(244,159,37,0.12)] px-2 py-1 text-xs font-medium text-[#F49F25]">
              安慰獎
            </span>
          </div>
        </template>
        <p v-else-if="isDrawLost" class="mt-3 text-center text-sm leading-5 text-[#757575]">
          感謝參與，歡迎下次再試手氣。
        </p>
        <p v-else class="mt-3 text-center text-sm leading-5 text-[#757575]">
          本次抽獎已處理完成。若為定期開獎，請至活動頁或會員中心查看抽獎券與開獎結果。
        </p>
        <p class="mt-5 text-center text-sm leading-5 text-[#757575]">
          {{ remainingCountText }}。
        </p>
      </article>

      <FriendRequiredCard v-else-if="isFriendRequired" class="mt-10" />

      <article
        v-else
        class="mt-10 flex items-center justify-center rounded-lg border border-[#A660A3] bg-white px-6 py-8 shadow-[0_0_6px_rgba(0,0,0,0.10)]"
        style="border-width: 0.2px"
      >
        <p class="text-center text-sm font-medium leading-4 text-[#757575]">
          {{ drawFailMessage }}
        </p>
      </article>

      <section class="mt-10 space-y-4">
        <!-- 抽獎失敗（含獎品抽完、活動未設定）重送不會改變結果，故不提供重試入口 -->
        <button
          v-if="drawStatus === 'success'"
          type="button"
          class="w-full rounded-md bg-[#A660A3] py-3 text-[17px] font-bold text-white"
          @click="drawAgain"
        >
          再抽一次
        </button>
        <button
          type="button"
          class="w-full rounded-md bg-[#E8E8E8] py-3 text-[17px] font-medium text-[#757575]"
          @click="backToRedeemHome"
        >
          返回兌換首頁
        </button>
      </section>
    </section>
  </main>
</template>
