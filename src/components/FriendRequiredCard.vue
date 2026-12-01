<script setup>
import liffService from '../services/liffService'
import { getAddFriendUrl } from '../utils/friend'

const addFriendUrl = getAddFriendUrl(liffService.getEnvironment().basicId)
</script>

<template>
  <article class="rounded-lg border border-[#E8E8E8] bg-white p-4 shadow-[0_0_6px_rgba(0,0,0,0.10)]">
    <h2 class="text-[17px] font-bold leading-5 text-[#495057]">加入官方帳號好友</h2>
    <!-- 加好友後 LINE 會關閉目前的 LIFF 視窗，只能請使用者重新開啟 -->
    <p class="mt-2 text-[14px] leading-5 text-[#757575]">
      加入好友後，請重新開啟活動頁面即可參與。
    </p>
    <a
      v-if="addFriendUrl"
      :href="addFriendUrl"
      class="mt-4 flex w-full items-center justify-center rounded-md bg-[#06C755] py-3 text-[15px] font-bold text-white"
    >
      加入好友
    </a>
    <p v-else class="mt-3 text-xs leading-4 text-[#d35b5b]">
      暫時無法開啟加好友頁面，請在 LINE 搜尋官方帳號加入好友。
    </p>
  </article>
</template>
