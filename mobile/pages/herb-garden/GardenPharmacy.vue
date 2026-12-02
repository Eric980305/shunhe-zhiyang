<template>
 <view :class="{'garden-en':isGardenEnglish}" class="pharmacy-overlay" :style="overlayStyle" @click="$emit('close')">
  <view class="pharmacy-frame" :class="{ 'skin-pending': !artwork.pharmacyPanels, 'controls-pending': !artwork.pharmacyControls, 'compact-workshop': layout.compact }" :style="frameStyle" role="dialog" :aria-label="g('本草药坊')" @click.stop>
   <GardenPharmacyArt class="pharmacy-skin" :src="artwork.pharmacyPanels" :index="0" :width="frameWidth" :height="frameHeight" :columns="2" :rows="1" @error="$emit('art-error', 'pharmacyPanels')" />
   <text class="pharmacy-title">{{ g('本草药坊') }}</text><button class="frame-close" :aria-label="g('关闭本草药坊')" @click="$emit('close')"><text v-if="!artwork.pharmacyPanels">{{ g('关闭') }}</text></button>
   <view class="pharmacy-capacity-bar"><text>{{ isGardenEnglish?'Workshop Lv '+stage.level:'药坊'+stage.level+'级' }} · {{ occupied }}/{{ stage.areas }}</text><button v-if="legacyRows.length" @click="legacyOpen=true;legacyPage=0">{{ isGardenEnglish?'Retained '+legacyRows.length:'旧任务 '+legacyRows.length }}</button><button :aria-label="isGardenEnglish?'Open workshop levels':'打开药坊等级说明'" @click="levelsOpen=true">{{ isGardenEnglish?'Levels ›':'等级说明 ›' }}</button></view>
   <text v-if="!pharmacyReady && activeTab !== 'upgrade'" class="pharmacy-service-state" role="status">{{ isGardenEnglish?'Service update required':'药坊服务待更新，已有任务保留。' }}</text>
   <view v-if="activeTab !== 'upgrade'" class="task-stage" :style="taskStyle"><view class="task-grid"><view v-for="zone in zones" :key="zone.kind" class="zone-column" :class="{'material-zone':zone.kind==='material'}" :data-zone="zone.kind"><view class="zone-heading"><text>{{ zone.title }}</text><text>{{ zone.occupied }}/{{ zone.capacity }}</text></view><text v-if="!zone.rows.length" class="zone-empty">{{ isGardenEnglish?'Finish retained tasks to free capacity':'原有任务占用中，领取后可用' }}</text>
    <view v-for="(area,areaIndex) in zone.rows" :key="zone.kind+area.index" class="task-card" :class="{ 'production-card': !!area.job }" :style="{ height: cardHeight + 'px' }" :data-area="area.index">
     <button v-if="!area.job" class="add-task empty-area-button" :aria-label="zone.title+' '+(areaIndex+1)+(isGardenEnglish?', choose output':'，选择产物')" :disabled="blocked || !pharmacyReady" @click="openPicker(area.index,zone.kind)"><GardenPharmacyArt class="card-art" :src="artwork.pharmacyControls" :index="12" :width="cardWidth" :height="cardHeight" :trim-y=".045" :trim-x=".035" @error="$emit('art-error', 'pharmacyControls')" /><GardenPharmacyArt class="add-symbol" :src="artwork.pharmacyControls" :index="7" :width="cardHeight * .8" :height="cardHeight * .8" :style="{ left: (cardWidth - cardHeight * .8) / 2 + 'px' }" /><text class="empty-area-name">{{ isGardenEnglish?'Station '+(areaIndex+1):'工位'+(areaIndex+1) }}</text><text class="empty-area-prompt">{{ zone.kind==='material'?(isGardenEnglish?'Prepare materials':'加工药材'):(isGardenEnglish?'Make medicines':'制作药物') }}</text></button>
     <template v-else>
      <GardenPharmacyArt class="card-art" :src="artwork.pharmacyControls" :index="0" :width="cardWidth" :height="cardHeight" :trim-top=".14" :trim-bottom=".06" :trim-x=".035" />
      <button class="job-main" :aria-label="g('加工区' + (area.index + 1) + '，' + itemName(area.job.item) + '，' + produced(area.job) + '/' + area.job.count + '份，' + (ready(area.job) ? '点击领取' + ready(area.job) + '份' : '正在加工'))" :disabled="blocked" @click="tapJob(area.job)"><text class="task-name">{{ g(itemName(area.job.item)) }}</text><view class="job-portrait"><GardenSprite :src="artwork.sprites" :revision="revision" :index="itemFor(area.job.item).sprite" :size="spriteSize" :label="g(itemName(area.job.item))" @error="$emit('art-error', 'sprites')" /></view><view class="task-timer"><GardenPharmacyArt :src="artwork.pharmacyControls" :index="11" :width="12 * scale" :height="12 * scale" /><text>{{ g(ready(area.job) ? '点击领取' : remaining(area.job) ? time(remaining(area.job)) : '已领取') }}</text></view><view class="task-progress" role="progressbar" :aria-label="g(itemName(area.job.item) + '加工进度')" :aria-valuenow="Math.floor(progress(area.job))" :aria-valuemin="0" :aria-valuemax="100"><view class="task-progress-fill" :style="{ width: progress(area.job) + '%' }"></view><text>{{ g(produced(area.job)) }}/{{ g(area.job.count) }}</text></view></button>
      <button class="cancel-task" :aria-label="g('停止加工区' + (area.index + 1) + '的' + itemName(area.job.item) + '未完成制作')" :disabled="blocked" @click="requestStop(area.job)"><GardenPharmacyArt :src="artwork.pharmacyControls" :index="5" :width="17 * scale" :height="17 * scale" /></button>
      <text v-if="area.legacy" class="legacy-area-label">{{ g('旧任务') }}</text>
     </template>
    </view>
   </view></view></view>
   <template v-if="activeTab !== 'upgrade'">
    <view class="pharmacy-actions"><button class="painted-button" :style="{ height: actionHeight + 'px' }" :disabled="blocked || !readyCount" @click="$emit('collect-all')"><GardenPharmacyArt class="button-art" :src="artwork.pharmacyControls" :index="2" :width="actionWidth" :height="actionHeight" :trim-y=".28" /><text>{{ g('一键领取') }}</text></button><button class="painted-button" :style="{ height: actionHeight + 'px' }" :disabled="blocked || !hasUnfinished" @click="$emit('accelerate')"><GardenPharmacyArt class="button-art" :src="artwork.pharmacyControls" :index="2" :width="actionWidth" :height="actionHeight" :trim-y=".28" /><text>{{ g('生产加速') }}</text></button></view>
   </template>
   <template v-else>
    <scroll-view scroll-y class="upgrade-scroll"><view class="upgrade-body">

     <text class="upgrade-heading">{{ g(nextStage ? '扩建至药坊' + nextStage.level + '级' : '药坊已达最高等级') }}</text>
     <text class="upgrade-areas">{{ g('加工区域 {0}个{1}', [g(stage.areas),g(nextStage ? ' → ' + nextStage.areas + '个' : '')]) }}</text>
     <text v-if="state.pharmacy.retiredUpgrade" class="upgrade-intro">{{ isGardenEnglish?'The retired Lv 6 construction bill was refunded. All original tasks are retained.':'旧6级扩建的建材已返还，原有加工任务保留。' }}</text>
     <button class="appearance-entry" @click="appearanceOpen=true">{{ isGardenEnglish?'Appearance upgrades ›':'查看建筑外观进阶 ›' }}</button>
     <text class="upgrade-intro">{{ g(nextStage ? '备齐以下建材后升级，已有加工任务会继续进行。' : '已开放全部加工区域，可在生产页继续制作。') }}</text>
     <view v-for="row in upgradeMaterials" :key="row.item.id" class="building-material" :class="{ shortage: row.owned < row.needed }"><GardenMaterial :src="artwork.materials" :item="row.item.id" :size="48 * scale" @error="$emit('art-error', 'materials')" /><view class="building-material-copy"><text class="building-material-name">{{ g(row.item.name) }}</text><text>{{ g('拥有 {0} / 需要 {1}', [g(row.owned),g(row.needed)]) }}</text></view><button :disabled="blocked || !pharmacyReady" @click="$emit('materials', row.item.id)">{{ g(row.owned < row.needed ? '去购买' : '已备齐') }}</button></view>
     <text class="upgrade-intro">{{ isGardenEnglish?'Material areas: ':'药材加工区：' }}{{ stage.materialAreas }}{{ nextStage?' → '+nextStage.materialAreas:'' }} · {{ isGardenEnglish?'Medicine areas: ':'药物加工区：' }}{{ stage.medicineAreas }}{{ nextStage?' → '+nextStage.medicineAreas:'' }}</text>
     <text v-if="!pharmacyReady" class="upgrade-intro shortage">{{ g('药坊扩建正在更新，稍后重新进入。') }}</text>
    </view></scroll-view>
    <button v-if="nextStage" class="painted-button upgrade-button" :style="{ height: actionHeight + 'px' }" :disabled="blocked || !pharmacyReady || !canUpgrade" @click="$emit('upgrade')"><GardenPharmacyArt class="button-art" :src="artwork.pharmacyControls" :index="2" :width="actionWidth * 1.5" :height="actionHeight" :trim-y=".28" /><text>{{ g(canUpgrade ? '消耗建材升级' : '建材不足') }}</text></button>
    <button class="building-shop-link" :disabled="blocked || !pharmacyReady" @click="$emit('materials')">{{ g('前往建材商城 ›') }}</button>
   </template>
   <view class="pharmacy-tabs" role="tablist" :aria-label="g('药坊页面')"><button class="hanging-tab" role="tab" :style="{ width: tabWidth + 'px', height: tabHeight + 'px' }" :aria-selected="activeTab !== 'upgrade'" :class="{selected:activeTab!=='upgrade'}" :aria-current="activeTab !== 'upgrade' ? 'page' : false" @click="closePicker();$emit('change-tab', 'produce')"><GardenPharmacyArt :src="artwork.pharmacyControls" :index="activeTab !== 'upgrade' ? 3 : 4" :width="tabWidth" :height="tabHeight" :trim-y=".27" /><text>{{ g('生产') }}</text></button><button class="hanging-tab" role="tab" :style="{ width: tabWidth + 'px', height: tabHeight + 'px' }" :aria-selected="activeTab === 'upgrade'" :class="{ selected: activeTab === 'upgrade' }" :aria-current="activeTab === 'upgrade' ? 'page' : false" @click="$emit('change-tab', 'upgrade')"><GardenPharmacyArt :src="artwork.pharmacyControls" :index="activeTab === 'upgrade' ? 3 : 4" :width="tabWidth" :height="tabHeight" :trim-y=".27" /><text>{{ g('升级') }}</text></button></view>
  </view>
  <view v-if="levelsOpen" class="capacity-overlay" @click.stop="levelsOpen=false"><view class="capacity-dialog" role="dialog" :aria-label="isGardenEnglish?'Workshop level guide':'药坊等级说明'" @click.stop><view class="capacity-dialog-heading"><text>{{ isGardenEnglish?'Workshop levels':'药坊等级说明' }}</text><button :aria-label="isGardenEnglish?'Close level guide':'关闭等级说明'" @click="levelsOpen=false">×</button></view><view class="capacity-guide"><text class="capacity-guide-title">{{ isGardenEnglish?'Workshop levels and stations':'药坊等级与加工区' }}</text><view class="capacity-row capacity-head"><text>{{ isGardenEnglish?'Level':'等级' }}</text><text>{{ isGardenEnglish?'Materials':'药材区' }}</text><text>{{ isGardenEnglish?'Medicines':'药物区' }}</text></view><view v-for="row in levelRows" :key="row.level" class="capacity-row" :class="{'current-capacity':row.level===stage.level}"><text>{{ row.level }}{{ row.level===stage.level?(isGardenEnglish?' · Now':' · 当前'):'' }}</text><text>{{ row.materialAreas }}{{ row.level===1?(isGardenEnglish?' (start)':'（初始）'):'（+'+row.materialGain+'）' }}</text><text>{{ row.medicineAreas }}{{ row.level===1?(isGardenEnglish?' (start)':'（初始）'):'（+'+row.medicineGain+'）' }}</text></view><text class="capacity-limit">{{ isGardenEnglish?'Max Lv 5 · 4 material + 4 medicine stations':'满级5级 · 药材区4个＋药物区4个' }}</text></view><text class="capacity-dialog-note">{{ isGardenEnglish?'Materials stay on the left and medicines on the right. Expansion adds stations only to the listed side; the center divider stays fixed.':'左侧加工药材，右侧加工药物。扩建只增加表中对应工位，中间虚线位置固定。' }}</text></view></view>
  <view v-if="legacyOpen" class="legacy-overlay" @click.stop="legacyOpen=false"><view class="legacy-dialog" @click.stop><view class="legacy-heading"><text>{{ isGardenEnglish?'Retained tasks':'保留的旧加工任务' }}</text><button @click="legacyOpen=false">×</button></view><view v-for="area in legacyPageRows" :key="area.job.id" class="legacy-task"><view><text>{{ g(itemName(area.job.item)) }}</text><text>{{ produced(area.job) }}/{{ area.job.count }} · {{ ready(area.job)?(isGardenEnglish?'Ready ':'可领取 ')+ready(area.job):time(remaining(area.job)) }}</text></view><button :disabled="blocked || !ready(area.job)" @click="tapJob(area.job)">{{ isGardenEnglish?'Collect':'领取' }}</button><button :disabled="blocked" @click="requestStop(area.job)">{{ isGardenEnglish?'Stop':'停止' }}</button></view><view class="legacy-pagination"><button :disabled="legacyPage===0" @click="legacyPage--">‹</button><text>{{ legacyPage+1 }}/{{ legacyPages }}</text><button :disabled="legacyPage+1>=legacyPages" @click="legacyPage++">›</button></view></view></view>
  <view v-if="appearanceOpen" class="appearance-overlay" @click.stop="appearanceOpen=false"><view class="appearance-dialog" @click.stop><button class="appearance-close" @click="appearanceOpen=false">×</button><scroll-view scroll-y :style="{height:Math.max(180,(height-safeTop-safeBottom)*.65)+'px'}"><GardenBuildingsGuide :expanded="true" :level="state.level" :english="isGardenEnglish" :artwork="artwork" /></scroll-view></view></view>
  <view v-if="pickerOpen" class="product-overlay" @click.stop="closePicker"><view class="product-frame" :class="{ 'skin-pending': !artwork.pharmacyPanels, 'controls-pending': !artwork.pharmacyControls }" :style="frameStyle" role="dialog" :aria-label="g('选择产物 · 加工区' + (selectedArea + 1))" @click.stop>
   <GardenPharmacyArt class="pharmacy-skin" :src="artwork.pharmacyPanels" :index="1" :width="frameWidth" :height="frameHeight" :columns="2" :rows="1" />
   <text class="product-title">{{ pickerKind==='medicine'?(isGardenEnglish?'Choose a formula medicine':'药物加工区 · 选择药物'):(isGardenEnglish?'Choose a prepared material':'药材加工区 · 选择药材') }}</text><button class="frame-close" :aria-label="g('关闭选择产物')" :disabled="submitting" @click="closePicker"><text v-if="!artwork.pharmacyPanels">{{ g('关闭') }}</text></button>
   <scroll-view scroll-y class="product-content" :scroll-into-view="recipeScrollTarget" scroll-with-animation>
    <view id="product-options" class="product-search"><input v-model="recipeSearch" :maxlength="30" :placeholder="isGardenEnglish?'Find a material or medicine':'输入药名，找一找'" /></view><view class="product-grid"><button v-for="recipe in recipeRows" :key="recipe.id" class="product-tile named-product" :class="{selected:recipe.id===selectedId,locked:!unlocked(recipe)}" :data-recipe="recipe.id" :disabled="frozen" :aria-label="g(recipe.name)" @click="chooseRecipe(recipe)"><GardenSprite :src="artwork.sprites" :index="recipe.sprite" :size="38" /><text>{{ g(recipe.name) }}</text><text>{{ !unlocked(recipe) ? (recipe.unlock>state.level?recipe.unlock+(isGardenEnglish?' Lv':'级'):(isGardenEnglish?'Unlock ingredients':'需解锁原料')) : (isGardenEnglish?'Owned ':'库存')+(state.items[recipe.id] || 0) }}</text></button></view>
    <view v-if="selected" id="recipe-details" class="recipe-details"><view class="recipe-details-heading"><text>{{ g(selected.name) }}</text><button @click="scrollRecipes('product-options')">{{ isGardenEnglish?'Change':'换一种' }}</button></view><text v-if="selected.purpose" class="recipe-purpose">{{ isGardenEnglish?'Traditional purpose: ':(selected.caseId?'原案功用：':'传统功用：') }}{{ selected.purpose[isGardenEnglish?'en':'zh'] }}</text><text class="recipe-pattern">{{ isGardenEnglish && selected.explanations?.en ? selected.explanations.en : g(selected.explanation) }}</text><text class="recipe-bill-label">{{ isGardenEnglish?'Required / owned':'制作所需 / 背包已有' }} · {{ g(time(selected.seconds*1000)) }}</text>
     <view v-for="material in materials" :key="material.item.id" class="recipe-material"><GardenSprite :src="artwork.sprites" :index="material.item.sprite" :stage="material.item.artStage || 'material'" :size="28" /><view><text>{{ g(material.item.name) }}{{ selected.separateIngredients && selected.separateIngredients.includes(material.item.id) ? (isGardenEnglish?' · separately packed':' · 另包') : '' }}</text><text :class="{shortage:material.owned<material.needed}">{{ material.needed }} / {{ material.owned }}</text></view><button v-if="material.owned<material.needed" @click="requestMaterial(material.item)">{{ material.item.stage==='other'?(isGardenEnglish?'Buy':'购买'):material.item.stage==='raw'?(isGardenEnglish?'Grow':'去种植'):(isGardenEnglish?'Prepare':'去加工') }} ›</button></view>
     <text v-if="requestNotice" class="recipe-request-note" role="status">{{ requestNotice }}</text><text class="recipe-game-note">{{ isGardenEnglish?'Game resource units, not a prescription dose. Ingredient specifications follow the linked reading.':'数量为游戏资源份，不是服药剂量；饮片规格对应读案。' }}</text><button v-if="selected.caseId" class="recipe-reading" @click="$emit('reading',selected.caseId)">{{ isGardenEnglish?'Read this case ›':'回读案看原案 ›' }}</button>
    </view>
   </scroll-view>
   <view class="quantity-controls"><text class="production-quantity">{{ g('数量') }}<text>{{ g(quantity) }}</text>/{{ g(maximum) }}</text><view class="production-stepper"><button :disabled="frozen || !maximum || Number(quantity) <= 1" :aria-label="g('减少制作数量')" @click="step(-1)"><GardenPharmacyArt :src="artwork.pharmacyControls" :index="6" :width="31 * scale" :height="31 * scale" /></button><slider class="production-slider" :min="1" :max="Math.max(2, maximum)" :value="Number(quantity) || 1" :disabled="frozen || maximum < 2" :step="1" activeColor="#f6b549" backgroundColor="#a49b80" :block-size="22" block-color="#fff8dc" @changing="slide" @change="slide" /><button :disabled="frozen || !maximum || Number(quantity) >= maximum" :aria-label="g('增加制作数量')" @click="step(1)"><GardenPharmacyArt :src="artwork.pharmacyControls" :index="7" :width="31 * scale" :height="31 * scale" /></button><button :disabled="frozen || !maximum || Number(quantity) >= maximum" :aria-label="g('设为最大制作数量')" @click="quantity = maximum"><GardenPharmacyArt :src="artwork.pharmacyControls" :index="8" :width="31 * scale" :height="31 * scale" /></button></view></view>
   <button class="painted-button start-button" :style="{ height: actionHeight + 'px' }" :disabled="frozen || !quote.valid || !pharmacyReady || !selectedAreaFree" @click="produce"><GardenPharmacyArt class="button-art" :src="artwork.pharmacyControls" :index="2" :width="actionWidth" :height="actionHeight" :trim-y=".28" /><text>{{ g(submitting ? '制作中…' : '开始制作') }}</text></button><text class="production-note">{{ g(selectionNote) }}</text>
  </view></view>
  <view v-if="stopJob" class="stop-overlay" @click.stop="stopJob = null"><view class="stop-dialog" @click.stop><text class="stop-title">{{ g('停止{0}制作？', [g(itemName(stopJob.item))]) }}</text><text>{{ g(cancelReady ? '未完成部分的原料与铜钱将退回，已完成药物仍可领取。' : '停止制作正在更新，现有任务会继续加工。') }}</text><view class="stop-actions"><button @click="stopJob = null">{{ g('继续加工') }}</button><button :disabled="blocked || !cancelReady" @click="$emit('cancel-job', stopJob.id); stopJob = null">{{ g('停止制作') }}</button></view></view></view>
 </view>
</template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
import GardenBuildingsGuide from './GardenBuildingsGuide.vue'
import GardenSprite from './GardenSprite.vue'
import GardenPharmacyArt from './GardenPharmacyArt.vue'
import GardenMaterial from './GardenMaterial.vue'
import { herbUnlocked } from './growth.js'
import { itemFor } from './catalog.js'
import { jobProgress } from './presentation.js'
import { jobProduced, jobReady, jobEnd } from './workshop.js'
import { productionMaximum, productionQuote, productionRecipes, productionMaterials, pharmacyTime } from './pharmacy-ui.js'
import { pharmacyStage, nextPharmacyStage, occupiedPharmacyAreas, pharmacyCanStart, pharmacyUpgradeMaterials, pharmacyCanUpgrade, pharmacyLimit, pharmacyAreaRows, pharmacyAreaFree, pharmacyZoneRows, pharmacyZoneCapacity, pharmacyZoneCount } from './pharmacy-building.js'
import { PHARMACY_RULES } from './pharmacy-rules.js'
import { pharmacyLayout } from './pharmacy-layout.js'
export default {
 mixins:[gardenCopyMixin],
 components: { GardenBuildingsGuide, GardenSprite, GardenPharmacyArt, GardenMaterial },
 emits: ['close', 'produce', 'collect', 'collect-all', 'accelerate', 'upgrade', 'materials', 'change-tab', 'cancel-job', 'art-error','supplies','reading','seed-shop'],
 props: { state: { type: Object, required: true }, jobs: { type: Array, default: () => [] }, now: { type: Number, required: true }, artwork: { type: Object, required: true }, revision: { type: Number, default: 0 }, blocked: Boolean, workshopReady: Boolean, pharmacyReady: Boolean, cancelReady: Boolean, activeTab: { type: String, default: 'produce' }, success: { type: Number, default: 0 }, width: { type: Number, default: 390 }, height: { type: Number, default: 844 }, safeTop: { type: Number, default: 0 }, safeBottom: { type: Number, default: 0 }, identity: { type: String, default: '' } },
 data() { return { levelsOpen:false,legacyOpen:false,legacyPage:0,pickerKind:'material',requestNotice:'',recipeSearch:'',pendingRecipe:'',recipeScrollTarget:'',appearanceOpen:false, pickerOpen: false, selectedArea: -1, selectedId: '', quantity: 1, submitting: false, stopJob: null } },
 computed: {
  layout(){return pharmacyLayout(this.width,this.height,this.safeTop,this.safeBottom)},
  frameWidth() { return this.layout.frameWidth },
  frameHeight() { return this.layout.frameHeight },
  scale() { return this.frameWidth / 365 },
  frameStyle() { return { width: this.frameWidth + 'px', height: this.frameHeight + 'px', '--pharmacy-scale': this.scale, '--pharmacy-font': 15 * this.scale + 'px' } },
  overlayStyle() { return { paddingTop: this.safeTop + 'px', paddingBottom: this.safeBottom + 50 + 'px' } },
  cardWidth() { return this.layout.cardWidth }, cardHeight() { return this.layout.cardHeight },
  spriteSize() { return this.layout.spriteSize },
  taskStyle(){return{top:this.layout.taskTop+'px',height:this.layout.taskHeight+'px'}},
  actionWidth() { return this.frameWidth * .29 }, actionHeight() { return this.actionWidth / 2.85 },
  tabWidth() { return this.frameWidth * .35 }, tabHeight() { return this.tabWidth / 2.65 },
  summaryWidth() { return this.frameWidth * .86 }, summaryHeight() { return this.frameHeight * .226 },
  portraitSize() { return Math.min(this.summaryWidth * .205, this.summaryHeight * (this.materials.length > 2 ? .46 : .6)) }, productSize() { return this.frameWidth * .152 },
  recipeRows() { return productionRecipes(this.state).filter(r=>r.stage===(this.pickerKind==='medicine'?'medicine':'prepared') && (!this.recipeSearch.trim() || this.g(r.name).toLowerCase().includes(this.recipeSearch.trim().toLowerCase()))) }, selected() { return this.recipeRows.find(r=>r.id===this.selectedId) },
  maximum() { return productionMaximum(this.state, this.selected) }, quote() { return productionQuote(this.state, this.selected, this.quantity) },
  materials() { return productionMaterials(this.state, this.selected, this.quantity) },
  stage() { return pharmacyStage(this.state) }, nextStage() { return nextPharmacyStage(this.state) },
  occupied() { return occupiedPharmacyAreas(this.state) }, hasStation() { return pharmacyCanStart(this.state) },
  zones(){return ['material','medicine'].map(kind=>{const capacity=pharmacyZoneCapacity(this.state,kind),all=pharmacyZoneRows(this.state,this.jobs,kind);return{kind,title:kind==='material'?(this.isGardenEnglish?'Materials':'药材加工区'):(this.isGardenEnglish?'Medicines':'药物加工区'),rows:all.slice(0,capacity),overflow:all.slice(capacity).filter(r=>r.job),capacity,occupied:pharmacyZoneCount(this.state,kind)}})},
  legacyRows(){return this.zones.reduce((rows,zone)=>rows.concat(zone.overflow),[])},
  legacyPages(){return Math.max(1,Math.ceil(this.legacyRows.length/4))},
  legacyPageRows(){return this.legacyRows.slice(this.legacyPage*4,(this.legacyPage+1)*4)},
  levelRows(){return PHARMACY_RULES.levels.map((stage,index)=>({...stage,materialGain:stage.materialAreas-(PHARMACY_RULES.levels[index-1]?.materialAreas || 0),medicineGain:stage.medicineAreas-(PHARMACY_RULES.levels[index-1]?.medicineAreas || 0)}))},
  areaRows() { return pharmacyAreaRows(this.state, this.jobs) }, selectedAreaFree() { return pharmacyAreaFree(this.state, this.selectedArea) && pharmacyCanStart(this.state,this.pickerKind) },
  upgradeMaterials() { return pharmacyUpgradeMaterials(this.state) }, canUpgrade() { return pharmacyCanUpgrade(this.state) },
  frozen() { return this.blocked || this.submitting },
  readyCount() { return this.jobs.reduce((sum, job) => sum + jobReady(job, this.now), 0) },
  hasUnfinished() { return this.jobs.some(job => jobEnd(job) > this.now) },
  selectionNote() { return !this.pharmacyReady ? '药坊扩建正在更新' : !this.selected ? (this.isGardenEnglish?'Choose an item from the list first':'请先点选上方一种产物') : this.selected && !this.unlocked(this.selected) ? (this.selected.unlock>this.state.level && !this.state.growth?.learned?.includes(this.selected.herbId)?this.selected.unlock+'级起 · 还需解锁原料':'请先解锁所需原料') : !this.selectedAreaFree ? '该加工区已被占用，请重新选择空区' : !this.maximum ? '原料或铜钱不足 · 本品每区上限' + pharmacyLimit(this.selected) + '份' : '加工费' + this.quote.coins + '铜钱 · 本品每区上限' + pharmacyLimit(this.selected) + '份' }
 },
 watch: {legacyPages(value){this.legacyPage=Math.min(this.legacyPage,value-1)},legacyRows(value){if(!value.length)this.legacyOpen=false},activeTab(){this.closePicker();this.recipeSearch='';this.selectedId='';this.$nextTick(()=>this.openRequestedRecipe())}, success() { this.pickerOpen = false; this.submitting = false }, blocked(value) { if (!value) this.submitting = false }, identity() { this.closeInner(); this.legacyOpen=false; this.pickerOpen = false; this.submitting = false; this.stopJob = null }, maximum(value) { if (!this.frozen) this.quantity = Math.max(1, Math.min(this.quantity, value)) } },
 methods: {
  requestRecipe(id){
   const recipe=productionRecipes(this.state).find(r=>r.id===id);if(!recipe)return
   const kind=recipe.stage==='medicine'?'medicine':'material',area=pharmacyZoneRows(this.state,this.jobs,kind).find(r=>!r.job)
   if(area){this.openPicker(area.index,kind);this.chooseRecipe(recipe)}
  },
  requestMaterial(item){
   if(item.stage==='other'){this.$emit('supplies',item.id);return}
   if(item.stage==='raw'){this.$emit('seed-shop',item.herbId || item.id);return}
   this.recipeSearch='';this.pendingRecipe=item.id;this.$nextTick(()=>this.openRequestedRecipe())
  },
  openRequestedRecipe(){
   if(!this.pendingRecipe)return
   const area=pharmacyZoneRows(this.state,this.jobs,'material').find(r=>!r.job)
   if(!area){this.requestNotice=this.isGardenEnglish?'The material areas are busy. Collect or finish a task first.':'药材加工区已占用，请先领取或完成当前任务。';return}
   this.pickerKind='material';const recipe=productionRecipes(this.state).find(r=>r.id===this.pendingRecipe)
   if(!recipe)return
   this.openPicker(area.index,'material');this.chooseRecipe(recipe);this.pendingRecipe=''
  },
  unlocked(recipe){return herbUnlocked(recipe,this.state)},
  itemFor, itemName(id) { return itemFor(id)?.name || id }, time: pharmacyTime,
  progress(job) { return jobProgress(job, this.now) }, remaining(job) { return Math.max(0, jobEnd(job) - this.now) }, produced(job) { return jobProduced(job, this.now) }, ready(job) { return jobReady(job, this.now) },
  openPicker(area,kind='material') { if (this.blocked || !this.pharmacyReady || !pharmacyAreaFree(this.state, area) || !pharmacyCanStart(this.state,kind)) return; this.pickerKind=kind;this.requestNotice='';this.selectedArea = area; this.recipeSearch='';this.selectedId = this.recipeRows.find(recipe => herbUnlocked(recipe,this.state))?.id || ''; this.quantity = 1; this.recipeScrollTarget='';this.pickerOpen = true;this.scrollRecipes('product-options') },
  closePicker() { if (!this.submitting) this.pickerOpen = false },
  closeInner() { if(this.levelsOpen){this.levelsOpen=false;return true} if (this.stopJob) { this.stopJob = null; return true } if(this.legacyOpen){this.legacyOpen=false;return true} if(this.appearanceOpen){this.appearanceOpen=false;return true} if (this.pickerOpen) { this.closePicker(); return true } return false },
  chooseRecipe(recipe) { if (this.frozen) return; this.selectedId = recipe.id; this.quantity = 1;this.scrollRecipes('recipe-details') },
  scrollRecipes(id){this.recipeScrollTarget='';this.$nextTick(()=>{this.recipeScrollTarget=id})},
  step(direction) { if (!this.frozen && this.maximum) this.quantity = Math.max(1, Math.min(this.maximum, Number(this.quantity) + direction)) },
  slide(event) { if (!this.frozen && this.maximum) this.quantity = Math.max(1, Math.min(this.maximum, Math.trunc(Number(event.detail.value)) || 1)) },
  produce() { if (this.frozen || !this.quote.valid || !this.selectedAreaFree || !this.pharmacyReady) return; this.submitting = true; this.$emit('produce', this.selected, this.quote.count, this.selectedArea) },
  tapJob(job) { if (!this.blocked && this.ready(job)) this.$emit('collect', job.id) },
  requestStop(job) { if (!this.blocked) this.stopJob = job }
 }
}
</script>
<style scoped>
.pharmacy-overlay,.product-overlay,.stop-overlay { position: absolute; inset: 0; z-index: 220; box-sizing: border-box; display: flex; align-items: center; justify-content: center; background: #0009; }
.pharmacy-frame,.product-frame { position: relative; flex-shrink: 0; font-family: 'Kaiti SC','STKaiti','KaiTi','Songti SC',serif; color: #95703f; font-size: var(--pharmacy-font); }
.pharmacy-skin { position: absolute !important; inset: 0; }.pharmacy-title,.product-title { position: absolute; z-index: 2; left: 24%; right: 24%; top: 5.5%; text-align: center; font-size: calc(var(--pharmacy-font) * 1.35); line-height: 1.2; color: #fff9dd; letter-spacing: 2px; }.frame-close { position: absolute; z-index: 5; right: 2.3%; top: 2%; width: 13%; height: 10%; padding: 0; background: transparent; }
.pharmacy-frame button,.product-frame button { margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; line-height: normal; font: inherit; color: inherit; overflow: visible; }.pharmacy-frame button::after,.product-frame button::after { border: 0; }.pharmacy-frame button[disabled],.product-frame button[disabled] { opacity: .57; }
.task-scroll { position: absolute; left: 7%; top: 18%; width: 86%; height: 64%; }.task-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); column-gap: 2%; row-gap: calc(var(--pharmacy-font) * .75); padding-bottom: 8px; }.task-card { position: relative; width: 100%; aspect-ratio: 1.82; min-width: 0; }.card-art { position: absolute !important; inset: 0; }.add-symbol { position: absolute !important; top: 2%; opacity: .27; }.add-task>.empty-area-prompt { position: absolute; left: 0; right: 0; bottom: 14%; text-align: center; font-size: calc(var(--pharmacy-font) * .9); }.job-main { position: absolute; inset: 0; width: 100%; height: 100%; display: flex; align-items: center; flex-direction: column; }.task-name { margin-top: 7%; max-width: 76%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--pharmacy-font); }.job-main>.garden-sprite { margin-top: 2%; }.cancel-task { position: absolute; right: 2%; top: 2%; width: 23%; height: 30%; display: flex; align-items: center; justify-content: center; }.task-timer { position: absolute; left: 3%; bottom: 12%; display: flex; gap: 2px; align-items: center; padding: 1px 4px; border-radius: 12px; background: #fff0bd; font-size: calc(var(--pharmacy-font) * .82); color: #ad733d; white-space: nowrap; }.task-progress { position: absolute; left: 2%; right: 2%; bottom: 1.5%; height: 12%; background: #9e7034; border-radius: 20px; overflow: hidden; }.task-progress-fill { position: absolute; inset: 0 auto 0 0; background: #89c24c; transition: width 850ms linear; }.task-progress>text { position: absolute; inset: 0; text-align: center; color: #fff8d4; font-family: Georgia,serif; font-size: calc(var(--pharmacy-font) * .6); line-height: 1.1; }
.pharmacy-actions { position: absolute; left: 12%; right: 12%; bottom: 6.8%; display: flex; justify-content: space-around; }.painted-button { position: relative; display: flex; align-items: center; justify-content: center; width: 38%; aspect-ratio: 2.85; white-space: nowrap; }.button-art { position: absolute !important; inset: 0; }.painted-button>text { position: relative; z-index: 1; font-size: calc(var(--pharmacy-font) * 1.18); color: #fff9dd; text-shadow: 0 1px #c28b43; }.pharmacy-tabs { position: absolute; left: 3%; right: 0; top: 96%; display: flex; gap: 3%; }.hanging-tab { position: relative; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }.hanging-tab>text { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: calc(var(--pharmacy-font) * 1.3); color: #844325; }.hanging-tab:last-child>text { color: #844325; }.pharmacy-status { position: absolute; left: 10%; right: 10%; bottom: 16%; font-size: 11px; text-align: center; }
.product-overlay { z-index: 240; background: #0009; }.product-title { top: 7.2%; color: #876431; font-size: calc(var(--pharmacy-font) * 1.15); letter-spacing: 0; }.product-frame>.frame-close { right: 2%; top: 1%; }.product-summary { position: absolute; left: 7%; right: 7%; top: 15%; height: 22.6%; }.summary-art { position: absolute !important; inset: 0; }.product-copy { position: absolute; inset: 6% 4% 40%; display: flex; align-items: center; gap: 4%; }.product-portrait { position: relative; display: flex; align-items: center; justify-content: center; width: 22%; aspect-ratio: 1; }.selection-art { position: absolute !important; inset: 0; }.product-portrait>text { position: absolute; right: 6%; bottom: 4%; font-family: Georgia,serif; font-size: calc(var(--pharmacy-font) * .78); color: #94724a; }.product-description { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; }.product-name { font-size: calc(var(--pharmacy-font) * 1.2); color: #ad6d36; }.duration-line { display: flex; align-items: center; gap: 3px; font-size: calc(var(--pharmacy-font) * .9); white-space: nowrap; }.material-line { position: absolute; bottom: 4%; left: 4%; right: 3%; min-height: 20%; display: flex; flex-wrap: wrap; align-items: center; column-gap: 4%; row-gap: 1px; font-size: calc(var(--pharmacy-font) * .85); }.material-item { display: flex; align-items: center; gap: 2px; }.owned { color: #56a76c; }.shortage .owned { color: #b76547; }
.product-scroll { position: absolute; left: 7.2%; top: 40.5%; width: 85.6%; height: 29%; }.product-grid { display: grid; grid-template-columns: repeat(5,minmax(0,1fr)); gap: 7px 2.4%; padding-bottom: 5px; }.product-tile { position: relative; width: 100%; aspect-ratio: 1; display: flex; align-items: center; justify-content: center; }.product-tile.locked { opacity: .55; }.product-stock { position: absolute; bottom: 5%; right: 3%; font-family: Georgia,serif; font-size: calc(var(--pharmacy-font) * .9); white-space: nowrap; }.quantity-controls { position: absolute; top: 71%; left: 17%; right: 7%; height: 10%; }.production-quantity { display: block; text-align: center; margin-bottom: 3px; font-size: calc(var(--pharmacy-font) * .93); }.production-quantity>text { color: #c97d43; }.production-stepper { display: flex; align-items: center; gap: 5px; }.production-stepper>button { display: flex; flex-shrink: 0; }.production-slider { flex: 1; min-width: 0; margin: 0 5px; }.start-button { position: absolute; left: 35.5%; bottom: 7.5%; width: 29%; }.production-note { position: absolute; left: 10%; right: 10%; bottom: 3.7%; text-align: center; font-family: sans-serif; font-size: calc(var(--pharmacy-font) * .61); color: #aa8b59; }.stop-overlay { z-index: 260; }.stop-dialog { width: 72%; max-width: 360px; padding: 22px; border: 2px solid #c69b56; border-radius: 12px; background: #fff5d8; color: #876439; font-size: 14px; line-height: 1.8; }.stop-dialog>text { display: block; }.stop-title { font-size: 20px; margin-bottom: 12px; font-family: 'Kaiti SC',serif; }.stop-actions { display: flex; gap: 10px; margin-top: 18px; }.stop-actions>button { flex: 1; padding: 7px; font-size: 13px; background: #ecc879; color: #79572d; border-radius: 8px; }
@media(max-width:350px) { .duration-line { font-size: calc(var(--pharmacy-font) * .82); }.product-description { gap: 5px; }.product-grid { row-gap: 5px; }.production-note { bottom: 4.4%; } }
.skin-pending { background: #fff4d7; border: 2px solid #bf9557; border-radius: 12px; }.skin-pending .pharmacy-title { color: #886330; }.skin-pending .frame-close { color: #886330; font-family: sans-serif; font-size: 11px; }.controls-pending .task-card,.controls-pending .product-tile { border: 1px solid #d6b777; border-radius: 10px; background: #f8cf7a; }.controls-pending .add-task { background: #fff8e3; }.controls-pending .painted-button,.controls-pending .hanging-tab { border: 1px solid #c28d3e; border-radius: 8px; background: #edb958; }
.pharmacy-area-status { position: absolute; left: 10%; right: 10%; top: 13.9%; text-align: center; font-size: calc(var(--pharmacy-font) * .63); color: #967444; }
.upgrade-scroll { position: absolute; left: 10%; top: 19%; width: 80%; height: 57%; }.upgrade-body { padding: 0 8px 10px 0; box-sizing: border-box; }.upgrade-heading,.upgrade-areas,.upgrade-intro { display: block; }.upgrade-heading { text-align: center; font-size: calc(var(--pharmacy-font) * 1.12); color: #89572d; }.upgrade-areas { text-align: center; font-size: calc(var(--pharmacy-font) * 1.1); color: #788b42; margin: 8px 0 12px; }.upgrade-intro { font-size: calc(var(--pharmacy-font) * .72); line-height: 1.65; margin: 8px 0; }.building-material { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 0; border-bottom: 1px solid #dfc78f; }.building-material-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; font-size: calc(var(--pharmacy-font) * .77); }.building-material-name { font-size: var(--pharmacy-font); }.building-material>button { flex-shrink: 0; font-size: calc(var(--pharmacy-font) * .8); color: #6a8a4f; min-height: 32px; padding: 3px 0 3px 12px; }.building-material.shortage .building-material-copy>text:last-child,.upgrade-intro.shortage { color: #b76841; }.upgrade-button { position: absolute; bottom: 12%; left: 28.25%; width: 43.5%; }.upgrade-button>text { font-size: var(--pharmacy-font); }.building-shop-link { position: absolute; left: 20%; width: 60%; bottom: 5.8%; text-align: center; color: #718549 !important; font-size: calc(var(--pharmacy-font) * .8) !important; min-height: 28px; }.hanging-tab.selected>text { color: #fff2c3; font-weight: 700; text-shadow: 0 1px #8d4128; }
.controls-pending .hanging-tab { background: #f4cf83; border-color: #c28d3e; }
.controls-pending .hanging-tab.selected { background: #b85c32; border-color: #8f3f27; }
.empty-area-button { position: absolute; inset: 0; width: 100%; height: 100%; }.add-task>.empty-area-name { position: absolute; left: 8%; top: 8%; font-size: calc(var(--pharmacy-font) * .58); color: #a98c5c; }.legacy-area-label { position: absolute; left: 7%; top: 4%; font-size: calc(var(--pharmacy-font) * .5); color: #9b7040; }.product-title { white-space: nowrap; }
</style>

<style scoped>
.garden-en .pharmacy-title {font-family:Georgia,serif;font-size:calc(22px * var(--pharmacy-scale,1));letter-spacing:0;}
.garden-en .task-name {font-size:calc(11px * var(--pharmacy-scale,1));line-height:1.2;white-space:normal;}
.garden-en .empty-area-name {font-size:10px;}
.garden-en .empty-area-prompt {font-size:11px;line-height:1.3;}
.garden-en .painted-button>text {font-size:calc(16px * var(--pharmacy-scale,1));line-height:1.2;}
.garden-en .pharmacy-status {font-size:calc(10px * var(--pharmacy-scale,1));line-height:1.4;}
.garden-en .product-title {font-family:Georgia,serif;font-size:calc(18px * var(--pharmacy-scale,1));letter-spacing:0;}
.garden-en .product-name {font-size:calc(15px * var(--pharmacy-scale,1));line-height:1.25;}
.garden-en .upgrade-heading {font-size:calc(16px * var(--pharmacy-scale,1));}
.garden-en .production-quantity>text {margin-left:5px;}
.garden-en .production-note {font-size:calc(9px * var(--pharmacy-scale,1));}
</style>

<style scoped>
.appearance-entry{position:absolute;top:10%;left:10%;min-height:44px;padding:6px 9px;border:1px solid #c3a46a;border-radius:10px;background:#fff7dbe8;color:#7e6033;font-size:12px;z-index:5;}.appearance-overlay{position:fixed;inset:0;z-index:270;background:#0009;display:flex;align-items:center;justify-content:center;}.appearance-dialog{width:88%;max-height:75%;overflow:auto;background:#fff6df;padding:10px;border-radius:15px;}.appearance-close{margin-left:auto;min-height:44px;width:44px;background:transparent;}.appearance-dialog .building-guide{margin-top:0;}
</style>

<style scoped>
.product-content{position:absolute;left:8%;right:8%;top:15%;width:84%;height:54%;}.product-content .product-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;}.product-content .named-product{display:flex;flex-direction:column;gap:3px;min-height:92px;height:auto;padding:6px 3px;aspect-ratio:auto;border:1px solid #ccb58b;border-radius:7px;background:#fff5de;box-sizing:border-box;}.named-product.selected{border-color:#547246;background:#e9f0dc;}.named-product>text{font-size:11px;line-height:1.35;text-align:center;}.named-product>text:last-child{font-size:10px;color:#93774d;}.recipe-details{padding:12px 3px 6px;}.recipe-details-heading{display:flex;gap:8px;align-items:center;justify-content:space-between;font-size:16px;color:#76542b;font-weight:700;}.recipe-details-heading button,.recipe-material button,.recipe-reading{min-height:44px;padding:5px;background:transparent;color:#4e734a;font-size:12px;line-height:1.5;}.recipe-pattern{display:block;font-size:12px;line-height:1.7;margin:8px 0;color:#7f6846;}.recipe-bill-label{display:block;font-size:12px;margin:8px 0;color:#866a42;}.recipe-material{display:flex;align-items:center;gap:7px;padding:5px 0;border-top:1px solid #dfd0ac;}.recipe-material>view:nth-child(2){flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;font-size:12px;line-height:1.4;}.recipe-material .shortage{color:#a85735;}.recipe-game-note{display:block;font-size:10px;line-height:1.6;color:#988260;margin-top:8px;}.recipe-reading{width:100%;margin:7px 0;}.product-title{font-size:15px;}.product-description{overflow:hidden;}
</style>

<style scoped>
.product-content{font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;}.recipe-pattern{font-size:14px;line-height:1.7;}.recipe-material>view:nth-child(2){font-size:14px;}.recipe-details-heading{font-size:17px;}.named-product>text{font-size:12px;}.recipe-bill-label{font-size:13px;}.recipe-game-note{font-size:11px;}.recipe-details-heading button,.recipe-material button,.recipe-reading{font-size:14px;}
</style>



<style scoped>.product-search{padding:3px 0 10px;}.product-search input{box-sizing:border-box;height:38px;border:1px solid #c9b88f;border-radius:7px;background:#fffaf0;padding:6px 9px;font-size:14px;color:#6c5d42;}</style>

<style scoped>
.task-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:2%;}.zone-column{display:flex;flex-direction:column;min-width:0;gap:9px;}.zone-heading{display:flex;flex-direction:column;align-items:center;gap:2px;color:#79603d;font-size:13px;line-height:1.4;padding:0 0 5px;}.zone-heading>text:first-child{font-weight:700;}.zone-heading>text:last-child{font-size:11px;color:#9a865d;}.zone-empty{font-size:12px;line-height:1.6;padding:10px 4px;color:#9a8053;}.task-grid .task-card{width:100%;}.appearance-entry{left:auto;right:9%;top:9%;min-height:28px;padding:2px 5px;font-size:11px;max-width:62%;}.task-scroll{top:20%;height:54%;}.pharmacy-status{font-size:11px;line-height:1.5;bottom:16%;}.recipe-purpose{display:block;padding:8px;border-radius:7px;background:#e8eddb;color:#52734d;font-size:14px;line-height:1.7;}.recipe-request-note{display:block;color:#a26535;font-size:13px;padding:8px 0;line-height:1.5;}.hanging-tab{background:transparent;border:0;border-radius:0;}.pharmacy-tabs{left:10%;right:10%;justify-content:space-between;gap:0;}
</style>

<style scoped>.upgrade-body .appearance-entry{position:static;display:block;width:100%;max-width:none;min-height:38px;margin:8px 0;padding:6px;border:1px solid #c7b480;border-radius:8px;background:#f1ebd4;color:#63784e;font-size:13px;line-height:1.5;}</style>

<style scoped>
.pharmacy-capacity-bar{position:absolute;top:13.4%;left:9%;right:9%;height:22px;display:flex;align-items:center;justify-content:space-between;gap:5px;color:#80653d;font-size:12px;line-height:1.4;}
.pharmacy-capacity-bar button{font-size:12px;min-height:22px;line-height:22px;color:#667c4e;padding:0 3px;}
.pharmacy-service-state{position:absolute;top:17.6%;left:8%;right:8%;font-size:10px;line-height:12px;text-align:center;color:#97633a;}
.task-stage{position:absolute;left:8%;width:84%;overflow:hidden;}
.task-stage .task-grid{position:relative;height:100%;grid-template-columns:repeat(2,minmax(0,1fr));gap:0;padding:0;}
.task-stage .task-grid::after{content:'';position:absolute;left:50%;top:0;bottom:0;border-left:1px dashed #b4a078;pointer-events:none;}
.task-stage .zone-column{box-sizing:border-box;gap:5px;padding:0 0 0 10px;min-width:0;}
.task-stage .material-zone{padding:0 10px 0 0;}
.task-stage .zone-heading{box-sizing:border-box;height:30px;min-height:30px;flex-shrink:0;padding:0;font-size:13px;line-height:15px;}
.task-stage .zone-heading>text:last-child{font-size:10px;line-height:13px;}
.task-stage .task-card{flex-shrink:0;aspect-ratio:auto;min-width:0;}
.task-stage .job-portrait{position:absolute;left:4%;top:45%;transform:translateY(-50%);}
.task-stage .task-name{position:absolute;left:35%;right:25px;top:12%;margin:0;max-width:none;text-align:left;font-size:13px;line-height:1.25;white-space:nowrap;}
.task-stage .task-timer{left:35%;bottom:23%;gap:1px;padding:0 1px;font-size:11px;line-height:13px;}
.task-stage .task-progress{left:4%;right:4%;bottom:5%;height:9px;}
.task-stage .task-progress>text{font-size:9px;line-height:9px;}
.task-stage .cancel-task{right:0;top:0;width:27px;height:27px;}
.task-stage .empty-area-name{top:4%;left:5%;font-size:9px;}
.task-stage .empty-area-prompt{bottom:13%;font-size:13px;line-height:1.2;}
.task-stage .legacy-area-label{top:1%;left:4%;font-size:8px;}
.compact-workshop .task-name{font-size:11px;}
.compact-workshop .task-timer{font-size:10px;}
.compact-workshop .empty-area-prompt{font-size:11px;}
.capacity-guide{border:1px solid #c9b57f;border-radius:8px;overflow:hidden;background:#fbf4df;margin:9px 0 12px;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;}
.capacity-guide-title{display:block;padding:5px;font-size:13px;color:#6e633e;font-weight:700;}
.capacity-row{display:flex;align-items:center;min-height:25px;border-top:1px solid #dfd0ac;font-size:11px;line-height:1.3;box-sizing:border-box;}
.capacity-row>text{flex:1;min-width:0;text-align:center;padding:3px 1px;}
.capacity-head{background:#eee5c9;color:#88734d;}
.current-capacity{background:#e3ead2;color:#4f7045;font-weight:700;}
.capacity-limit{display:block;padding:5px 3px;font-size:10px;line-height:1.3;color:#64764e;text-align:center;border-top:1px solid #dfd0ac;}
.legacy-overlay{position:absolute;inset:0;z-index:250;background:#0009;display:flex;align-items:center;justify-content:center;}
.legacy-dialog{width:88%;padding:12px;box-sizing:border-box;border:2px solid #c5aa72;border-radius:12px;background:#fff5d9;color:#79643e;font-size:13px;}
.legacy-heading,.legacy-task,.legacy-pagination{display:flex;align-items:center;gap:8px;}
.legacy-heading{justify-content:space-between;font-size:16px;font-weight:700;}
.legacy-heading button,.legacy-pagination button{width:44px;min-height:44px;background:transparent;color:#7d7045;}
.legacy-task{min-height:60px;border-top:1px solid #d9c498;}
.legacy-task>view{flex:1;min-width:0;}
.legacy-task>view>text{display:block;line-height:1.6;}
.legacy-task button{min-width:44px;min-height:44px;padding:4px;background:#dfdfa8;color:#5b754e;font-size:12px;border-radius:7px;}
.legacy-task button[disabled]{opacity:.5;}
.legacy-pagination{justify-content:center;}
</style>

<style scoped>
.capacity-overlay{position:absolute;inset:0;z-index:280;display:flex;align-items:center;justify-content:center;background:#0009;padding:18px;box-sizing:border-box;}.capacity-dialog{width:100%;max-width:420px;box-sizing:border-box;border:2px solid #b9a16b;border-radius:15px;background:#fff6df;color:#76613a;padding:12px;box-shadow:0 10px 28px #0003;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;}.capacity-dialog-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:17px;font-weight:700;}.capacity-dialog-heading button{width:44px;height:44px;min-height:44px;padding:0;margin:0;line-height:44px;border:0;background:transparent;color:#78633f;font-size:27px;}.capacity-dialog-heading button::after{border:0;}.capacity-dialog .capacity-guide{margin:0 0 9px;}.capacity-dialog-note{display:block;font-size:12px;line-height:1.6;color:#84704d;}
</style>
