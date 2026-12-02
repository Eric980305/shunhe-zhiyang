<template>
 <view :class="{'garden-en':isGardenEnglish}" class="ingot-mask" @click.self="$emit('close')"><view class="ingot-dialog" role="dialog" :aria-label="g('铜钱元宝双向兑换')" @click.stop>
  <view class="ingot-heading"><text class="ingot-title">{{ g('货币兑换') }}</text><button class="exchange-close" :disabled="blocked" :aria-label="g('关闭货币兑换')" @click="$emit('close')"><GardenActionIcon type="close" :size="22" /></button></view>
  <text class="exchange-rate">{{ g('20 铜钱 = 1 元宝') }}</text><text class="exchange-help">{{ g('两种货币可按相同比例互换，不收取手续费。') }}</text><text class="exchange-balance">{{ g('铜钱 {0} · 元宝 {1}', [g(coins.toLocaleString()),g(ingots.toLocaleString())]) }}</text>
  <view class="exchange-directions" role="tablist"><button class="exchange-direction" :class="{active:!reverse}" role="tab" :aria-selected="!reverse" :disabled="blocked" :aria-label="g('切换为铜钱兑元宝')" @click="$emit('direction','ingots')">{{ g('铜钱兑元宝') }}</button><button class="exchange-direction" :class="{active:reverse}" role="tab" :aria-selected="reverse" :disabled="blocked" :aria-label="g('切换为元宝兑铜钱')" @click="$emit('direction','coins')">{{ g('元宝兑铜钱') }}</button></view>
  <text class="exchange-quantity-label">{{ g(reverse?'花费的元宝数量':'获得的元宝数量') }}</text>
  <view class="exchange-controls"><button class="exchange-step" :aria-label="g('减少兑换数量')" :disabled="blocked || !quote.valid || quote.count<=1" @click="$emit('quantity',String(quote.count-1))">−</button><input class="exchange-input" type="number" :value="quantity" :disabled="blocked" :aria-label="g(reverse?'输入要花费的元宝数量':'输入要获得的元宝数量')" :maxlength="16" @input="$emit('quantity',$event.detail.value)" /><button class="exchange-step" :aria-label="g('增加兑换数量')" :disabled="blocked || !quote.valid || quote.count>=quote.maximum" @click="$emit('quantity',String(quote.count+1))">＋</button><button class="exchange-max" :disabled="blocked || quote.maximum<1" @click="$emit('quantity',String(quote.maximum))">{{ g('最大') }}</button></view>
  <text v-if="!quote.valid" class="exchange-error" role="alert">{{ g(quote.error) }}</text><text v-else class="exchange-total">{{ g('花费 {0} {1}，获得 {2} {3}', [g(reverse?quote.count:quote.coins),g(reverse?'元宝':'铜钱'),g(reverse?quote.coins:quote.count),g(reverse?'铜钱':'元宝')]) }}</text>
  <view class="exchange-actions"><button class="exchange-cancel" :disabled="blocked" @click="$emit('close')">{{ g('取消') }}</button><button class="exchange-confirm" :disabled="blocked || !quote.valid" @click="$emit('confirm')">{{ g(blocked?'正在确认…':'确认兑换') }}</button></view>
 </view></view>
</template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
import GardenActionIcon from './GardenActionIcon.vue'
export default {
 mixins:[gardenCopyMixin],components:{GardenActionIcon},emits:['quantity','close','confirm','direction'],props:{coins:Number,ingots:Number,quantity:String,quote:Object,blocked:Boolean,direction:String},computed:{reverse(){return this.direction==='coins'}}}
</script>
<style scoped>
.ingot-mask {position:fixed;inset:0;z-index:210;background:#17251a88;display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;}.ingot-dialog {width:100%;max-width:380px;box-sizing:border-box;padding:18px;border:3px solid #c6a258;border-radius:20px;background:#fff5d9;color:#795b35;}.ingot-heading {display:flex;justify-content:space-between;align-items:center;gap:10px;}.ingot-title {font-size:21px;font-weight:750;}.ingot-dialog .exchange-close {display:flex;align-items:center;justify-content:center;background:#b68d47;color:#fff8dc;width:31px;height:31px;padding:0;margin:0;border-radius:50%;line-height:1;flex-shrink:0;}.exchange-rate,.exchange-help,.exchange-balance,.exchange-error,.exchange-total {display:block;line-height:1.7;font-size:12px;margin-top:10px;}.exchange-rate {font-size:16px;font-weight:700;color:#987433;}.exchange-help {color:#97805c;}.exchange-controls {display:flex;align-items:center;gap:7px;margin:15px 0;}.ingot-dialog .exchange-step {width:30px;height:33px;padding:0;background:#ead7a7;color:#886537;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:20px;}.exchange-input {flex:1;min-width:0;text-align:center;background:#fffaf0;border:1px solid #c9ac72;border-radius:7px;height:34px;font-size:16px;}.ingot-dialog .exchange-max {padding:0 8px;height:33px;line-height:33px;background:#ebc67d;color:#76572c;font-size:12px;border-radius:7px;}.exchange-error {color:#a45638;}.exchange-total {color:#6c804b;}.exchange-actions {display:flex;gap:9px;margin-top:17px;}.ingot-dialog .exchange-cancel,.ingot-dialog .exchange-confirm {flex:1;margin:0;padding:8px 5px;border-radius:9px;font-size:14px;}.exchange-confirm {background:#859d57;color:#fffbe9;}.exchange-cancel {background:#e8d5a9;color:#886a42;}
</style>
<style scoped>
.exchange-directions {display:flex;gap:7px;margin-top:14px;}.ingot-dialog .exchange-direction {flex:1;margin:0;padding:7px 3px;font-size:12px;line-height:20px;background:#eadcb7;color:#8a7148;border-radius:8px;}.ingot-dialog .exchange-direction.active {background:#819953;color:#fff9df;font-weight:700;}.exchange-quantity-label {display:block;margin-top:12px;font-size:11px;color:#927a55;}
</style>

<style scoped>
.garden-en .ingot-title {font-family:Georgia,serif;font-size:20px;line-height:1.2;}
.garden-en .exchange-direction {font-size:11px;}
.garden-en .exchange-confirm,.garden-en .exchange-cancel {font-size:12px;line-height:1.4;}
</style>
