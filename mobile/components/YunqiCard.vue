<template>
 <view class="yunqi-card">
  <text class="yunqi-title">{{ title || tr('出生运气背景', 'Birth Yunqi context') }}</text>
  <text v-if="context.boundaryDay" class="yunqi-boundary" role="status">{{ tr('生日在交节当天，出生时刻未知，前后两种可能均保留。', 'The birth date falls on a transition. With no birth time, both possibilities remain.') }}</text>
  <view v-for="(item, index) in context.candidates" :key="item.year + ':' + item.phase" class="yunqi-candidate">
   <text class="yunqi-year">{{ context.boundaryDay ? (index === 0 ? tr('交节前 · ', 'Before · ') : tr('交节后 · ', 'After · ')) : '' }}{{ item.year }} · {{ item.ganzhi }}{{ tr('运气年', ' Yunqi year') }}</text>
   <text>{{ tr('岁运：', 'Annual movement: ') }}{{ item.annualMovement }}{{ item.movementStrength }}</text>
   <text>{{ tr('司天：', 'Governing qi: ') }}{{ item.governingQi }}</text>
   <text>{{ tr('在泉：', 'Earth qi: ') }}{{ item.earthQi }}</text>
   <text>{{ item.phase }} · {{ item.startDate }}{{ tr(' 至 ', ' to ') }}{{ item.endDate }}</text>
   <text>{{ tr('主气：', 'Main qi: ') }}{{ item.mainQi }} · {{ tr('客气：', 'Guest qi: ') }}{{ item.guestQi }}</text>
  </view>
  <text class="yunqi-footnote">{{ tr('按大寒交运、北京时间计算。末日为下一段开始日。传统理论背景，不等于个人体质或疾病结论。', 'Great Cold year boundary, UTC+8. The end date begins the next interval. Traditional background, not a personal diagnosis or constitution.') }}</text>
 </view>
</template>
<script>
 import { tr } from '../common/i18n.js'
 export default { props: { context: { type: Object, required: true }, title: { type: String, default: '' } }, methods: { tr } }
</script>
<style scoped>
 .yunqi-card { padding: 18px; border: 1px solid #b7c7a7; border-radius: 14px; background: #eff4e8; color: #354c32; font-size: 18px; line-height: 1.7; }
 .yunqi-title, .yunqi-year { display: block; font-weight: 700; }
 .yunqi-candidate { display: flex; flex-direction: column; gap: 6px; margin-top: 14px; padding-top: 12px; border-top: 1px solid #b7c7a7; }
 .yunqi-boundary, .yunqi-footnote { display: block; margin-top: 12px; overflow-wrap: anywhere; }
 .yunqi-boundary { color: #71451e; }
</style>
