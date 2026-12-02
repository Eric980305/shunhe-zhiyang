<template>
 <view class="garden-page" :class="[{ 'mini-surface': capsuleSpace > 0 }, {'garden-en':isGardenEnglish}]" :style="surfaceStyle">
  <view v-if="user" class="game-surface" :class="{'game-surface-ready':entryReady}" :aria-hidden="!entryReady || guideOpen">
  <view class="garden-world" :style="worldStyle">
   <view class="scene-viewport" :style="worldStyle" @touchstart="sceneTouchStart" @touchmove.stop.prevent="sceneTouchMove" @touchend="sceneTouchEnd" @touchcancel="sceneTouchEnd"><view class="scene-map" :style="sceneStyle">
    <image v-for="scene in entrySceneSources" :key="scene.token+':'+scene.src" class="garden-scene" :src="scene.src" mode="scaleToFill" :style="mapStyle" aria-hidden="true" @load="decodedEntryScene(scene.src,scene.token)" @error="failedEntryScene(scene.src,scene.token)" />
    <view v-for="building in skinBuildings" :key="'skin-'+building.id" class="building-skin-placement" :style="buildingStyle(building)" aria-hidden="true"><GardenBuildingSkin :kind="building.id" :level="displayLevel" :width="building.width*mapSize.width" :height="building.height*mapSize.height" :english="isGardenEnglish" /></view>
    <button v-for="building in activeBuildings" :key="building.id" class="building-hitbox" :class="{'guide-pharmacy-target':building.id==='pharmacy','guide-orders-target':building.id==='clinic'}" :style="buildingStyle(building)" :aria-label="g('打开' + building.name)" @click="openBuilding(building)"><view v-if="building.panel === 'pharmacy' && readyProducts" class="building-ready-dot"></view></button>
    <view v-if="editingGarden" class="placement-grid" aria-hidden="true"><view v-for="cell in placementGrid" :key="cell.x+':'+cell.y" class="placement-cell" :style="placementCellStyle(cell)"></view><view v-for="cell in draftCells" :key="'draft-'+cell.x+':'+cell.y" class="placement-cell draft-cell" :class="{invalid:!decorationValid}" :style="placementCellStyle(cell)"></view></view>
    <view class="decoration-layer"><button v-for="placed in sceneDecorations" v-show="!editingGarden || !decorationDraft || decorationDraft.id !== placed.id" :key="'decor-'+placed.id" class="placed-decoration" :class="{editable:editingGarden}" :style="decorationStyle(placed)" :aria-label="g((editingGarden?'选择':'查看')+decorationFor(placed.item).name)" @click.stop="selectPlacedDecoration(placed)"><GardenDecoration :item="decorationFor(placed.item)" :src="artwork.decorationsFront" :back="artwork.decorationsBack" :rotation="placed.rotation" :size="decorationSize(placed)" @error="artworkError" /></button>
    <button v-if="!guideOpen && !editingGarden && pondPlacement && pondBadgeVisible" class="pond-flower-badge" :class="{gifted:visiting && visiting.flowers && visiting.flowers.giftedToday}" :style="pondBadgeStyle" :aria-label="g(visiting?'向这家药园赠送桃花，已收'+flowerCount+'朵':'我的桃花潭，累计收到'+flowerCount+'朵桃花')" @click.stop="openPeach"><image v-if="artwork.peachBlossom" :src="artwork.peachBlossom" mode="aspectFit" @error="artworkError('peachBlossom')" /><text>{{ g(flowerCount) }}</text><text v-if="visiting" class="pond-gift-label">{{ g(visiting.flowers && visiting.flowers.giftedToday?'今日已赠':'赠桃花 +1') }}</text></button></view>
    <button v-if="editingGarden && decorationDraft" class="placed-decoration draft-decoration" :style="decorationStyle(decorationDraft)" :aria-label="g('拖动这件装饰')" @touchstart.stop="beginDecorationDrag" @touchmove.stop.prevent="moveDecorationDrag" @touchend.stop="endDecorationDrag" @touchcancel.stop="endDecorationDrag"><GardenDecoration :item="decorationFor(decorationDraft.item)" :src="artwork.decorationsFront" :back="artwork.decorationsBack" :rotation="decorationDraft.rotation" :size="decorationSize(decorationDraft)" @error="artworkError" /></button>
   <view v-for="(plot, index) in scenePlots" :key="index" class="plot-slot" :class="{ locked: !plotUnlocked(index, displayLevel) && !plot.crop, ready: plot.crop && plotStatus(plot) !== 'growing', stolen: plotStatus(plot) === 'stolen' }" :data-state="plotStatus(plot)" :style="plotPosition(index)">
    <button class="land-tile" :style="soilStyle(index)" :data-plot="index" :aria-label="g(plotLabel(plot, index))" @click="tapPlot(index)"><image v-if="artwork.ground" class="soil-image" :src="artwork.ground" mode="scaleToFill" :style="groundImageStyle(index)" aria-hidden="true" @error="artworkError('ground')" /></button>
    <template v-if="!plotUnlocked(index, displayLevel) && !plot.crop"><button class="lock-level" :aria-label="g(plotLabel(plot, index))" @click="tapPlot(index)">{{ g('{0}级', [g(plotUnlockLevel(index))]) }}</button></template>
    <template v-else-if="plot.crop">
     <view class="crop-scenery" :class="plotStatus(plot)"><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="cropFor(plot.crop).sprite" :stage="plotStatus(plot)==='growing'?'seedling':'mature'" :size="plantSize(index)" :label="g(cropFor(plot.crop).name)" /></view>
     <button class="crop-touch" :class="{'guide-plot-target':index===guidePlotIndex}" :style="cropTouchStyle(index)" :aria-label="g(plotLabel(plot, index))" @click="tapPlot(index)"></button>
     <button v-if="plotStatus(plot) !== 'growing'" class="harvest-bubble" :class="{ 'visitor-bubble': !!visiting, 'stolen-bubble': plotStatus(plot) === 'stolen' }" :style="cropLabelStyle(index)" :aria-label="g(plotLabel(plot, index))" :disabled="blocked || !!visiting && (plotStatus(plot) === 'stolen' || visitLoading || visitStale)" @click="tapPlot(index)"><template v-if="visiting"><text v-if="plotStatus(plot) !== 'stolen'" class="visitor-crop-tag">{{ g('可偷取') }}</text><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="cropFor(plot.crop).sprite" stage="mature" :size="26" /><view class="visitor-status-dot"></view></template><template v-else>{{ g(cropFor(plot.crop).name) }} ×{{ g(plot.harvestLeft) }}{{ g(plotStatus(plot) === 'stolen' ? ' · 已被偷' : '') }}</template></button>
     <text v-else class="growth-clock" :style="cropLabelStyle(index)" :aria-label="g(cropFor(plot.crop).name + '距成熟' + clock(plot.readyAt - now))">{{ g('还剩{0}', [g(clock(plot.readyAt - now))]) }}</text>
    </template>
    <template v-else-if="!visiting"><button class="plant-mark" :class="{'guide-plot-target':index===guidePlotIndex}" :aria-label="g(plotLabel(plot, index))" @click="tapPlot(index)">＋</button></template>
   </view>
   </view></view>
   <view class="world-shade"></view>
   <template v-if="!hiddenGardenUI && !editingGarden">
   <view class="garden-top safe-top"><button class="back-button" :aria-label="g(visiting ? '回到自己的药园' : returnToProfile ? '返回个人中心' : '返回知养小馆')" @click="back">‹</button><view class="garden-brand"><text class="garden-title">{{ g('本草药园') }}</text><text class="garden-subtitle">{{ g(visiting ? '正在邻里药园做客' : '一畦药草，一点本草') }}</text></view><view class="garden-currencies"><button class="money-pill coin-pill" :disabled="blocked || !lifeReady || !!visiting" :aria-label="g('铜钱'+state.coins+'，用元宝兑换铜钱')" @click="openIngotExchange('coins')"><text class="money-label">{{ g('铜钱') }}</text><text class="money-value">{{ g(currencyText(state.coins)) }}</text></button><button class="money-pill ingot-pill" :disabled="blocked || !lifeReady || !!visiting" :aria-label="g('元宝'+(state.ingots || 0)+'，用铜钱兑换元宝')" @click="openIngotExchange('ingots')"><text class="money-label">{{ g('元宝') }}</text><text class="money-value">{{ g(currencyText(state.ingots)) }}</text></button></view></view>
   <view class="left-hud"><view class="garden-owner"><image v-if="!visiting && ownerAvatar" class="garden-owner-avatar" :src="ownerAvatar" mode="aspectFill" @error="ownerAvatar=''" /><view v-else class="garden-owner-avatar garden-owner-initial">{{ displayedOwnerInitial }}</view><text class="garden-owner-name">{{ displayedOwner }}</text><button v-if="!visiting || displayedBadge" class="owner-badge-button" :aria-label="badgeName(displayedBadge)" :disabled="blocked" @click="openAchievements"><text v-if="!displayedBadge" class="badge-entry-label">{{ isGardenEnglish?'Badges':'徽章' }}</text><GardenBadge v-else :badge="displayedBadge" :size="44" :english="isGardenEnglish" :label="badgeName(displayedBadge)" /></button></view><button v-if="!visiting" class="level-entry" :class="currentGardenTier.id" :aria-label="g('当前' + tier.name + '，' + state.level + '级，查看药园等级')" @click="openPanel('levels')"><GardenTier :src="artwork.tiers" :level="state.level" :width="54" :height="36" :revision="assetRetry" @error="artworkError('tiers')" /><view class="home-tier-copy"><text class="home-tier-name">{{ g(tier.name) }}</text><text class="home-tier-caption">{{ g('当前药园 · {0}级 ›', [g(state.level)]) }}</text></view></button><button class="energy-entry" @click="panel = 'energy'"><text>{{ g('体力 {0}/120', [g(viewState.energy)]) }}</text><text class="energy-plus">＋</text></button></view>
   <view v-if="!visiting" class="right-hud"><button :aria-label="g('打开药园商城')" @click="openPanel('shop')"><GardenIcon :src="artwork.icons" :revision="assetRetry" @error="artworkError('icons')" :index="0" :size="36" :label="g('商城')" /><text>{{ g('商城') }}</text></button><button @click="openPanel('atlas')"><GardenIcon :src="artwork.icons" :revision="assetRetry" @error="artworkError('icons')" :index="2" :size="36" :label="g('图鉴')" /><text>{{ g('本草图鉴') }}</text></button><button @click="openPanel('manual')"><GardenIcon :src="artwork.icons" :index="3" :size="32" :label="g('手册')" /><text>{{ g('种植手册') }}</text></button><button class="field-home" :aria-label="g('回到药田')" @click="centerScene"><text class="field-home-icon">⌖</text><text>{{ g('回到药田') }}</text></button></view>
   <view v-if="visiting" class="visitor-nameplate"><text>{{ g('{0}的药园', [gardenAlias(visiting.alias)]) }}</text><text>{{ g('{0}级 · {1}', [g(displayLevel),g(visitLoading ? '正在前往下一家…' : visitStale ? '正在重新连接…' : '可偷' + visitAvailable + '畦')]) }}</text></view>
   <template v-if="seedPickerOpen">
    <view class="seed-picker-dismiss" :aria-label="g('收起选苗')" @click="closeSeedPicker"></view>
    <view class="seed-popover" :class="seedPicker.placement" :style="seedPickerStyle" role="dialog" :aria-label="g('选择这畦要种的药材苗')" @click.stop>
     <view class="seed-popover-heading"><text>{{ g('第{0}畦 · 选苗种下', [g(plotNumber(selectedPlot))]) }}</text><button :aria-label="g('收起选苗')" @click="closeSeedPicker">×</button></view>
     <scroll-view scroll-y class="seed-options" :style="{ height: seedPicker.listHeight + 'px' }"><view v-if="!plantableSeeds.length" class="seed-empty">{{ g('暂无可种药苗，先去补充。') }}</view><button v-for="crop in plantableSeeds" :key="crop.id" class="seed-option" :disabled="blocked" :data-seed="crop.id" @click="plantFromPicker(crop.id)"><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="crop.sprite" stage="seedling" :size="40" /><view class="seed-option-copy"><text class="seed-option-name">{{ g(seedTitle(crop)) }}</text><text>{{ g('{0}成熟 · 余{1}{2}', [g(clock(crop.seconds * 1000)),g(state.seeds[crop.id]),g(crop.seedUnit || '株')]) }}</text></view><text class="seed-option-action">{{ g('种下') }}</text></button></scroll-view>
     <button class="seed-restock" @click="openSeedBag">{{ g('去商城补充药苗 ›') }}</button><view class="seed-popover-tail" :style="{ left: seedPicker.arrowLeft + 'px' }"></view>
    </view>
   </template>
   <button v-if="growthSyncError && !visiting" class="growth-sync-retry" @click="syncGardenKnowledge()">{{ growthSyncError }}</button>
   <view v-if="sceneNotice" class="garden-message" role="status"><view class="scene-notice"><button v-if="assetIssue" class="notice-retry" @click="retryImages">{{ g(sceneNotice) }}</button><text v-else class="notice-copy">{{ g(sceneNotice) }}</text></view></view>
   <view v-if="visiting" class="garden-footer visitor-footer"><button :aria-label="g('回家')" @click="returnHome()"><GardenIcon :src="artwork.icons" :revision="assetRetry" @error="artworkError('icons')" :index="0" :size="37" :label="g('家')" /><text>{{ g('回家') }}</text></button><button :aria-label="g('继续偷药')" :disabled="blocked || visitLoading || neighborsLoading" @click="continueVisit"><GardenIcon :src="artwork.icons" :revision="assetRetry" @error="artworkError('icons')" :index="1" :size="38" :label="g('偷药')" /><text>{{ g(visitLoading || neighborsLoading ? '正在前往…' : '继续偷药') }}</text></button></view>
   <view v-else class="garden-footer"><button class="guide-edit-target" :disabled="blocked || !lifeReady || !artwork.decorationsFront || !artwork.decorationsBack" @click="startGardenEdit"><GardenActionIcon type="edit" :size="34" /><text>{{ g('编辑') }}</text></button><button class="guide-neighbors-target" @click="openPanel('neighbors')"><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="4" :size="35" :legacy="true" /><text>{{ g('邻里偷药') }}</text></button><button @click="openPanel('bag')"><GardenIcon :src="artwork.icons" :revision="assetRetry" @error="artworkError('icons')" :index="1" :size="40" :label="g('背包')" /><text>{{ g('背包') }}</text></button><button class="guide-harvest-target" @click="harvestAll" :disabled="blocked || !readyCrops"><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="0" :size="35" /><text>{{ g('一键收获') }}</text><view v-if="readyCrops" class="harvest-dot" :aria-label="g(readyCrops + '畦药材可收获')"></view></button></view>
   </template>
   <button v-if="!guideOpen && !editingGarden" class="garden-visibility" :class="{viewing:hiddenGardenUI}" :style="{bottom:(safeBottom+(hiddenGardenUI?24:112))+'px'}" :aria-label="g(hiddenGardenUI?'恢复界面按钮':'隐藏其他界面按钮，欣赏药园')" @click="toggleGardenUI"><GardenActionIcon :type="hiddenGardenUI?'eye':'hide'" :size="25" /></button>
   <button v-if="!guideOpen && !editingGarden && (!pondPlacement || !pondBadgeVisible)" class="pond-fallback" :style="{bottom:(safeBottom+105)+'px'}" @click="openPeach"><image v-if="artwork.peachBlossom" :src="artwork.peachBlossom" mode="aspectFit" /><text>{{ g('桃花潭 {0}', [g(flowerCount)]) }}</text></button>
   <template v-if="editingGarden"><view class="editing-caption" :style="{top:(overlayTop+8)+'px'}"><text>{{ g('编辑模式中') }}</text><text>{{ g(decorationDraft?(decorationValid?'绿色区域可放置，确认后保存':'红色区域不可放置，请移到空地'):'从编辑包选择装饰，或点选药园中的装饰') }}</text></view><view v-if="decorationDraft" class="decoration-toolbar" :style="decorationToolbarStyle"><button :aria-label="g('取消此次摆放')" :disabled="blocked" @click="cancelDecoration"><GardenActionIcon type="close" :size="26" /></button><button v-if="decorationDraft.id" :aria-label="g('收回这件装饰到编辑包')" :disabled="blocked" @click="recallDecoration"><GardenActionIcon type="recall" :size="25" /></button><button :aria-label="g('装饰旋转90度')" :disabled="blocked" @click="rotateDecoration"><GardenActionIcon type="rotate" :size="25" /><text>90°</text></button><button :aria-label="g('确认放置装饰')" :disabled="blocked || !decorationValid" @click="confirmDecoration"><GardenActionIcon type="check" :size="28" /></button></view><GardenEditor :ingots="state.ingots || 0" :ready="lifeReady" @exchange="openIngotExchange" :width="worldWidth" :safe-bottom="safeBottom" :coins="state.coins" :blocked="blocked" :active="decorationTab" :items="decorationCatalog" :bag="decorationLayout.bag" :placements="decorationLayout.placed" :artwork="artwork" @tab="decorationTab=$event" @select="selectDecoration" @buy="buyDecoration" @recall-all="recallAllDecorations" @close="finishGardenEdit" @art-error="artworkError" /></template>
  </view>
  <view v-if="error || (pendingCommand && !busy)" class="game-error" role="alert"><text>{{ g(error) }}</text><button v-if="pendingCommand" @click="retryCommand" :disabled="busy">{{ g('重新确认本次操作') }}</button><button v-else @click="error = ''">{{ g('关闭') }}</button></view>

  <GardenPharmacy v-if="panel === 'pharmacy'" ref="pharmacy" :state="state" :jobs="workshopJobs" :now="now" :artwork="artwork" :revision="assetRetry" :blocked="blocked" :workshop-ready="workshopReady" :pharmacy-ready="pharmacyReady" :active-tab="pharmacyTab" :cancel-ready="mode !== 'online' || serverWorkshopCancelReady" :success="pharmacySuccess" :width="worldWidth" :height="worldHeight" :safe-top="overlayTop" :safe-bottom="safeBottom" :identity="owner" @close="closePanel" @produce="startProduction" @collect="collectPharmacyJob" @collect-all="act({ type: 'collect_all' })" @accelerate="openPharmacyAcceleration" @change-tab="pharmacyTab = $event" @upgrade="upgradePharmacy" @materials="openPharmacyMaterials" @supplies="openFormulaSupplies" @seed-shop="goSeedShop" @reading="detailNavigate({caseId:$event})" @cancel-job="cancelPharmacyJob" @art-error="artworkError" />
  <GardenClinicInterior v-if="panel==='clinic-interior'" :key="owner+':'+epoch+':'+(visiting?.id || '')" ref="clinicInterior" :friend="!!visiting" :host-name="visiting?displayedOwner:''" :target="visiting?.id || ''" :orders="orders" :artwork="artwork" :revision="assetRetry" :coins="state.coins" :ingots="state.ingots || 0" :energy="viewState.energy" :fulfilled="state.fulfilled" :level="displayLevel" :width="worldWidth" :height="worldHeight" :safe-top="overlayTop" :safe-bottom="safeBottom" :active="visible" :blocked="blocked" :ready="ordersReady" :pending-offer-id="clinicPendingOfferId" :error="error" :delivery="deliverClinicOrder" @close="closeClinicInterior" @refresh="refreshOrders" @detail="showDetail" @prepare="prepareClinicStock" @settled="finishClinicDelivery" @art-error="artworkError" />
  <GardenProgression v-if="panel === 'levels' || panel === 'rewards'" :view="panel" :state="state" :artwork="artwork" :revision="assetRetry" :blocked="blocked" :ready="plantingReady" :width="worldWidth" :height="worldHeight" :safe-top="overlayTop" :safe-bottom="safeBottom" :legacy-plots="legacyPlots" @close="closePanel" @back="closePanel" @rewards="panel = 'rewards'" @upgrade="act({ type: 'upgrade' })" @activity="progressionActivity" @art-error="artworkError" />
  <GardenRecallDialog v-if="recallDialog" :dialog="recallDialog" @decide="confirmRecallDecision" />
  <GardenPeach v-if="panel === 'peach'" :width="worldWidth" :height="worldHeight" :safe-top="overlayTop" :safe-bottom="safeBottom" :tab="peachTab" :received="state.peach ? state.peach.received : 0" :claimed="state.peach ? state.peach.claimed : []" :rewards="flowerRewards" :visitors="peachVisitors" :total="peachTotal" :page="peachPage" :pages="peachPages" :now="now" :loading="peachLoading" :error="peachError" :blocked="blocked" :ready="lifeReady" :artwork="artwork" @close="peachTab==='rewards' ? peachTab='visitors' : closePanel()" @page="loadPeachVisitors" @visit="visitGarden" @claim="claimFlowerReward" @rewards="peachTab='rewards'; refreshOwnGarden()" @visitors="peachTab='visitors'" @art-error="artworkError" />
  <view v-if="panel && !['pharmacy', 'levels', 'rewards', 'peach', 'clinic-interior'].includes(panel)" class="garden-overlay" :style="overlayStyle" @click="closePanel"><view class="garden-sheet" :style="sheetStyle" :class="{ 'detail-sheet': panel === 'detail', 'wide-sheet': panel === 'bag' || panel === 'plant' }" @click.stop>
   <view class="sheet-heading" :class="{ 'orders-heading': panel === 'patients' }"><view><text class="sheet-kicker">{{ g('本草药园') }}</text><view class="sheet-title-row"><text class="sheet-title">{{ g(panelTitle) }}</text></view></view><view class="heading-actions"><button v-if="panel==='patients'" class="clinic-enter" :disabled="blocked || !ordersReady" :aria-label="isGardenEnglish?'Enter the medicine hall':'进入药堂内部'" @click="openClinicInterior"><text class="order-button-label">{{ isGardenEnglish?'Enter':'入馆' }} ›</text></button><button v-if="panel === 'patients' && !visiting" class="refresh-orders" :aria-label="g('免费刷新全部订单')" :disabled="blocked || !ordersReady" hover-class="refresh-orders-pressed" @click="refreshOrders"><text class="order-button-label">{{ g('刷新订单') }}</text></button><button class="sheet-close" :aria-label="detailHasParent?detailBackLabel:g('关闭面板')" @click="closePanel">{{ detailHasParent?'‹':'×' }}</button></view></view>
   <view v-if="panel === 'bag' || panel === 'plant'" class="inventory-body" :style="inventoryHeight">
    <view v-if="panel === 'bag'" class="panel-tabs inventory-tabs"><button v-for="tab in bagTabs" :key="tab.id" :class="{ active: bagTab === tab.id }" @click="selectBagTab(tab.id)">{{ g(tab.label) }}</button></view>
    <view v-if="selectedItem" class="inventory-selection">
     <view class="inventory-summary"><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="selectedItem.sprite" :stage="panel==='plant' || bagTab==='seeds'?'seedling':selectedItem.artStage || 'material'" :size="48" :label="g(selectedItem.name)" /><view class="selected-copy"><text class="item-name">{{ g(panel === 'plant' || bagTab === 'seeds' ? seedTitle(selectedItem) : selectedItem.name) }}</text><text>{{ g('拥有{0}{1} · {2}', [g(itemQuantity(selectedId)),g(panel === 'plant' || bagTab === 'seeds' ? selectedItem.seedUnit || '株' : '份'),unlockCaption(selectedItem)]) }}</text><text>{{ g(panel === 'plant' || bagTab === 'seeds' ? clock(selectedItem.seconds * 1000) + '成熟 · 每畦5份' : '出售单价 ' + selectedItem.price + '铜钱') }}</text></view></view>
     <view class="inventory-actions"><button class="minor" @click="showDetail(selectedItem)">{{ g('用途') }}</button><template v-if="panel === 'plant' || bagTab === 'seeds'"><button class="secondary" @click="goSeedShop(selectedId)">{{ g('去商城购买') }}</button><button v-if="panel === 'plant' && selectedPlot !== -1" class="primary" :disabled="blocked || !plantingReady || !herbUnlocked(selectedItem) || !itemQuantity(selectedId)" @click="plantSelected">{{ g('种植') }}</button></template><button v-else class="primary" :disabled="blocked || !saleMaximum(selectedId)" @click="openSale(selectedId)">{{ g('出售') }}</button></view>
    </view>
    <scroll-view scroll-y class="inventory-scroll"><view class="inventory-grid"><button v-for="item in bagItems" :key="item.id" class="inventory-cell" :class="{ chosen: selectedId === item.id, unavailable: !herbUnlocked(item) }" :data-item="item.id" @click="selectedId = item.id"><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="item.sprite" :stage="panel==='plant' || bagTab==='seeds'?'seedling':item.artStage || 'material'" :size="inventorySpriteSize" :label="g(item.name)" /><text class="inventory-count">{{ g(!herbUnlocked(item) ? item.unlock + '级' : '×' + itemQuantity(item.id)) }}</text><text class="inventory-name">{{ g(panel === 'plant' || bagTab === 'seeds' ? seedTitle(item) : item.name) }}</text></button></view></scroll-view>
    <view v-if="panel === 'plant' || bagTab === 'seeds'" class="inventory-footer"><button class="primary" :disabled="!canPlantAll" @click="plantAll">{{ g('一键种植') }}</button><text>{{ g(!autoPlantReady ? '一键种植正在更新，稍后重新进入。' : !emptyPlantablePlots ? '暂无空地，采收后可继续种植' : !plantableSeeds.length ? '没有可种药苗，去商城补充' : '已有药苗按购买单价从高到低种入空地') }}</text></view>
   </view>
   <scroll-view v-else class="sheet-scroll" :style="scrollStyle" scroll-y :scroll-top="panel==='shop'?shopScrollRequest:0" @scroll="onSheetScroll" :scroll-into-view="panel === 'shop' ? shopFocusId : panel === 'patients' ? ordersScrollTarget : ''" :scroll-with-animation="true"><view class="sheet-content">
    <template v-if="panel === 'shop'">
     <view class="panel-tabs"><button :class="{ active: shopTab === 'seeds' }" @click="shopTab = 'seeds'">{{ g('药苗') }}</button><button :class="{ active: shopTab === 'tools' }" @click="shopTab = 'tools'">{{ g('道具') }}</button><button :class="{active:shopTab==='supplies'}" @click="shopTab='supplies'">{{ isGardenEnglish?'Other materials':'其他药材' }}</button><button :class="{ active: shopTab === 'materials' }" @click="shopTab = 'materials'">{{ g('建材') }}</button></view>
     <button v-if="previousPanel === 'pharmacy'" class="text-link full-width" @click="closePanel">{{ g('返回药坊升级 ›') }}</button>
     <view class="shop-balance">{{ g('铜钱 {0}', [g(state.coins)]) }}<text>{{ g('选择商品后，自定购买数量') }}</text></view><text v-if="!purchaseReady" class="panel-intro">{{ g('商城正在更新，稍后重新进入即可购买。') }}</text>
     <template v-if="shopTab === 'seeds'"><view class="seed-search-row"><input v-model="seedSearch" :maxlength="40" :placeholder="isGardenEnglish?'Search herb names':'按本草名称找一找'" /></view><view class="seed-filter-row"><button :class="{active:seedFilter==='unlocked'}" @click="seedFilter='unlocked';seedSearch=''">{{ isGardenEnglish?'Unlocked':'已解锁' }}</button><button :class="{active:seedFilter==='all'}" @click="seedFilter='all';seedSearch=''">{{ isGardenEnglish?'All':'全部本草' }}</button></view></template>
     <text v-if="shopTab==='supplies'" class="panel-intro">{{ isGardenEnglish?'Buy noncultivated materials such as animal and mineral medicines. Cultivable herbs come from seedlings.':'购买不能种植获得的其他药材，如动物、矿物来源药材。山药等可种植药草，请到“药苗”购买后种植。' }}</text>
     <text v-if="shopTab==='supplies'" class="raw-sort-note">{{ isGardenEnglish?'Unlocked: high to low level · Locked: low to high':'已解锁按等级从高到低 · 未解锁从低到高' }}</text>
     <view class="compact-item-grid"><button v-for="tile in shopTiles" :key="tile.id" :id="tile.focus" class="compact-item" :class="[tile.rarity || 'common',{unavailable:!tile.unlocked,focused:shopFocusId===tile.focus}]" :data-shop-item="tile.id" :aria-label="tile.title" @click="tapShopTile(tile)"><GardenMaterial v-if="tile.kind==='materials'" :src="artwork.materials" :item="tile.id" :size="inventorySpriteSize" @error="artworkError('materials')" /><view v-else-if="tile.kind==='tools'" class="compact-tool">{{ g(tile.icon) }}</view><GardenSprite v-else :src="artwork.sprites" :revision="assetRetry" :index="tile.sprite" :stage="tile.kind==='seeds'?'seedling':tile.artStage || 'material'" :size="inventorySpriteSize" :label="g(tile.title)" /><text class="compact-name">{{ g(tile.title) }}</text><text class="compact-cost">{{ tile.kind==='supplies'?(isGardenEnglish?'Lv '+tile.unlock:tile.unlock+'级')+' · '+tile.price+(isGardenEnglish?' Coins':'钱'):!tile.unlocked?tile.unlock+(isGardenEnglish?' Lv':'级'):tile.price+(isGardenEnglish?' Coins':'钱') }}</text><text class="compact-stock">×{{ g(tile.owned) }}</text><text v-if="tile.kind==='supplies'" class="raw-purchase-label">{{ tile.unlocked?(isGardenEnglish?'Buy':'购买'):(isGardenEnglish?'Unlock at Lv '+tile.unlock:tile.unlock+'级解锁购买') }}</text></button></view>
     <text v-if="!shopTiles.length" class="empty-state">{{ isGardenEnglish?'No matches.':'没有找到，换个名称试试。' }}</text>
    </template>
    <template v-else-if="panel === 'toolUse' && selectedToolItem">
     <view class="selected-item"><view class="tool-icon">{{ g(selectedToolItem.icon) }}</view><view class="shop-copy"><text class="item-name">{{ g(selectedToolItem.name) }} ×{{ g((state.tools || {})[selectedTool] || 0) }}</text><text>{{ g(selectedToolItem.description) }}</text></view></view><text v-if="!toolTargets.length" class="empty-state">{{ g(selectedToolItem.target === 'plot' ? '没有正在生长的药材。' : '没有尚未完成的加工任务。') }}</text><view v-for="target in toolTargets" :key="target.id" class="tool-target"><view><text>{{ g(target.name) }}</text><text class="muted">{{ g('还剩{0}', [g(clock(target.remaining))]) }}</text></view><button class="primary small-button" :disabled="blocked || !toolShopReady || !(state.tools || {})[selectedTool]" @click="useTool(target)">{{ g('使用1份') }}</button></view><button class="text-link full-width" @click="openPanel('shop'); shopTab = 'tools'">{{ g('返回道具商城 ›') }}</button>
    </template>

    <template v-else-if="panel === 'patients'">
     <view id="clinic-orders-top"></view><GardenOrders :currency-ready="lifeReady" :orders="orders" :artwork="artwork" :revision="assetRetry" :blocked="blocked" :ready="ordersReady" :level="displayLevel" :availability="visiting ? [] : orderTiers" :friend="!!visiting" @detail="showDetail" @deliver="deliverOrder" @art-error="artworkError" />
    </template>

    <template v-else-if="panel === 'neighbors'">
     <view class="panel-tabs"><button :class="{ active: neighborTab === 'gardens' }" @click="neighborTab = 'gardens'">{{ g('邻里药园') }}</button><button :class="{ active: neighborTab === 'taken' }" @click="neighborTab = 'taken'">{{ g('我偷的') }}</button><button :class="{ active: neighborTab === 'stolen' }" @click="neighborTab = 'stolen'">{{ g('被偷的') }}</button></view>
     <template v-if="neighborTab !== 'gardens'"><view v-if="!neighborLogs.length" class="empty-state"><text>{{ g(neighborTab === 'taken' ? '还没有偷药的记录。' : '还没有被偷的记录。') }}</text></view><view v-for="(log, index) in neighborLogs" :key="index" class="visit-log"><text>{{ g(log.type === 'stolen' ? '被偷' : '偷药') }}</text><view><text>{{ g(log.text) }}</text><text class="muted">{{ g(dateLabel(log.at)) }}</text></view></view></template>
     <template v-else><text class="panel-intro">{{ g('每畦每轮仅可被偷1份，消耗20体力；被偷后其他人也不能再偷。剩余药材留给主人。') }}</text><view v-if="mode !== 'online'" class="empty-state"><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="15" :size="80" /><text>{{ g('邻里互偷需要云端药园') }}</text><text class="muted">{{ g('登录后进入其他真实药友的药园。') }}</text><button class="primary" @click="panel = user ? 'connection' : 'account'">{{ g(user ? '连接云端药园' : '登录云存档') }}</button></view><template v-else><button class="secondary full-width" :disabled="blocked" @click="togglePublic">{{ g(state.public ? '已开放互访 · 点击关闭' : '加入邻里互动，允许互偷成熟药材') }}</button><template v-if="state.public"><text v-if="!neighborReady" class="workstation-note neighbor-update">{{ g('邻里做客正在更新，稍后重新进入。') }}</text><button class="text-link refresh-neighbors" :disabled="neighborsLoading" @click="loadNeighbors">{{ g(neighborsLoading ? '正在刷新…' : '刷新邻里') }}</button><text v-if="!neighbors.length && !neighborsLoading" class="empty-state">{{ g('暂时还没有其他已加入互动的药园。') }}</text><view v-for="neighbor in neighborRows" :key="neighbor.id" class="neighbor-card neighbor-entry"><GardenSprite v-if="neighbor.summary.crop" :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="cropFor(neighbor.summary.crop).sprite" stage="mature" :size="52" /><GardenIcon v-else :src="artwork.icons" :revision="assetRetry" @error="artworkError('icons')" :index="0" :size="47" :label="g('药园')" /><view class="neighbor-entry-copy"><text class="item-name">{{ gardenAlias(neighbor.alias) }}</text><text>{{ g('{0}{1}级药园', [neighbor.summary.crop ? g(cropFor(neighbor.summary.crop).name) + ' · ' : '',g(neighbor.level)]) }}</text><text class="neighbor-availability" :class="{ exhausted: !neighbor.summary.stealable }">{{ g(neighbor.summary.stealable ? '可偷' + neighbor.summary.stealable + '畦' : neighbor.summary.growing ? neighbor.summary.growing + '畦生长中' : neighbor.summary.stolen ? '成熟药材已被偷过' : '正在准备下一轮种植') }}</text></view><button class="primary small-button" :disabled="blocked || visitLoading || !neighborReady" :data-neighbor="neighbor.id" @click="visitGarden(neighbor)">{{ g(visitLoading ? '前往中' : neighbor.summary.stealable ? '偷他' : '拜访') }}</button></view></template></template></template>
    </template>

    <template v-else-if="panel === 'energy'">
     <view class="energy-total"><text>{{ g(viewState.energy) }}</text><text>{{ g('/120 体力') }}</text></view><text class="panel-intro">{{ g('每张订单交付或偷取一畦均消耗20体力。每3分钟自然恢复1点，满120点后停止累积。') }}</text><view class="reward-card"><text>{{ g('下次恢复：{0}', [g(viewState.energy >= 120 ? '体力已满' : clock(energyWait(viewState, now)))]) }}</text><text>{{ g('全部恢复：{0}', [g(clock((120 - viewState.energy) * 180000 - (180000 - energyWait(viewState, now))))]) }}</text></view><view class="ad-card"><text class="section-title">{{ g('看广告补充体力') }}</text><text>{{ g('完整观看一次 +10体力') }}</text><text class="muted">{{ g('今日剩余 {0}次', [g(Math.max(0, 10 - viewState.adsToday))]) }}</text><button class="primary full-width" :disabled="busy || viewState.energy >= 120 || !adAvailable || viewState.adsToday >= 10" @click="watchAd">{{ g(viewState.energy >= 120 ? '体力已满' : adAvailable ? '观看广告 +10体力' : '广告暂未开通') }}</button><text class="footnote">{{ g(adAvailable ? '奖励以完整观看后的确认结果为准。' : '暂时可以等待自然恢复，种植、采收、加工与普通出售不消耗体力。') }}</text></view>
    </template>

    <template v-else-if="panel === 'atlas'">
     <view class="panel-tabs"><button :class="{ active: atlasTab === 'crops' }" @click="atlasTab = 'crops'">{{ isGardenEnglish?'Mature herbs':'成熟药草' }}</button><button :class="{active:atlasTab==='materials'}" @click="atlasTab='materials'">{{ isGardenEnglish?'Prepared materials':'药材饮片' }}</button><button :class="{active:atlasTab==='other'}" @click="atlasTab='other'">{{ isGardenEnglish?'Other materials':'其他药材' }}</button><button :class="{ active: atlasTab === 'medicines' }" @click="atlasTab = 'medicines'">{{ g('药物图鉴') }}</button></view><input class="atlas-search" v-model="search" :placeholder="g('搜索药材或药物')" :maxlength="30" /><view class="atlas-grid"><button v-for="item in atlasItems" :key="item.id" class="atlas-entry" :class="[item.rarity || 'common', { unavailable: !herbUnlocked(item) }]" @click="showDetail(item)"><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="item.sprite" :stage="item.artStage || 'material'" :size="inventorySpriteSize" /><text class="item-name">{{ g(item.shortName || item.name) }}</text><text>{{ herbUnlocked(item) ? (isGardenEnglish?'Read':'查看') : item.unlock+(isGardenEnglish?' Lv':'级') }}</text></button></view><text v-if="!atlasItems.length" class="empty-state">{{ g('没有找到，换个名称试试。') }}</text>
    </template>

    <template v-else-if="panel === 'detail' && detailItem">
     <GardenItemDetail :item="detailItem" :src="artwork.sprites" :revision="assetRetry" :owned="state.items[detailItem.id] || 0" @error="artworkError('sprites')" @source="openSource" @navigate="detailNavigate" />
    </template>

    <template v-else-if="panel === 'achievements'">
     <GardenAchievements :badges="badgeRows" :filter="badgeFilter" :count="earnedBadgeCount" :english="isGardenEnglish" :available="growthAvailable" :blocked="blocked" @filter="badgeFilter=$event" @wear="wearBadge" />
    </template>
    <template v-else-if="panel === 'badge-info'"><view class="visitor-badge-info"><GardenBadge :badge="displayedBadge" :size="84" :english="isGardenEnglish" :label="badgeName(displayedBadge)" /><text class="section-title">{{ badgeName(displayedBadge) }}</text><text>{{ displayedBadge ? badgeCondition(displayedBadge) : (isGardenEnglish?'This gardener has not selected a badge.':'园主暂未佩戴徽章。') }}</text></view></template>

    <template v-else-if="panel === 'manual'">
     <view class="manual-sound"><view class="sound-copy"><text class="sound-title">{{ g('音效') }} · {{ g(soundEnabled ? '音效已开启' : '音效已关闭') }}</text><text class="sound-description">{{ g('收获与领奖时播放轻音效') }}</text></view><switch class="sound-switch" :checked="soundEnabled" color="#819858" :aria-label="g('切换药园音效')" @change="setSoundEnabled($event.detail.value)" /></view>
     <view class="sound-previews"><button class="secondary" :disabled="!soundEnabled" @click="previewGardenSound('harvest')">{{ g('试听采收声') }}</button><button class="secondary" :disabled="!soundEnabled" @click="previewGardenSound('reward')">{{ g('试听领奖声') }}</button></view>
     <text class="panel-intro">{{ g('种下一株药苗，认识采收的部位；在药坊分清原料、饮片与方剂。') }}</text><button class="secondary full-width guide-replay" @click="openGuide">{{ g('重新查看操作指引') }}</button><view v-for="(step, index) in manual" :key="step.title" class="manual-step"><view class="manual-heading"><text class="step-number">{{ g(index + 1) }}</text><text class="section-title">{{ g(step.title) }}</text></view><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="step.sprite" :size="78" /><text>{{ g(step.text) }}</text><button class="secondary full-width" @click="openPanel(step.panel)">{{ g(step.button) }}</button></view><view class="detail-section"><text class="section-title">{{ g('游戏与现实的区别') }}</text><text>{{ g('成熟时间与制作份数经过游戏化处理。现实药材需正确鉴定、规范加工；病人订单是虚构课堂，不应据此给自己或他人选药。') }}</text></view>
    </template>

    <template v-else-if="panel === 'account'"><text class="panel-intro">{{ g('登录已有账号，使用独立的云端药园存档与邻里互动。') }}</text><input class="account-input" v-model="username" :placeholder="g('账号')" :maxlength="80" /><input class="account-input" v-model="password" :placeholder="g('密码')" password :maxlength="128" /><button class="primary full-width" :disabled="busy || !username || !password" @click="login(false)">{{ g('登录') }}</button><button class="text-link full-width" :disabled="busy || !username || !password" @click="login(true)">{{ g('注册新账号') }}</button><text class="footnote">{{ g('本机试玩与云端药园分别保存，不会将本机资源兑换为联网物品。') }}</text></template>
    <template v-else-if="panel === 'connection'"><view class="empty-state"><GardenSprite :src="artwork.sprites" :revision="assetRetry" @error="artworkError('sprites')" :index="15" :size="90" /><text>{{ g('当前使用本机药园存档') }}</text><text class="muted">{{ g(connectionNotice || '连接云端后，可使用独立存档并参与邻里互动。') }}</text><button class="primary" :disabled="busy" @click="loadGame">{{ g('重新连接云端') }}</button></view></template>
   </view></scroll-view>
  </view></view>
  <view v-if="usageItem" class="sale-overlay usage-overlay" :style="overlayStyle" @click="closeUsageDetail"><view class="sale-dialog usage-dialog" role="dialog" :aria-label="g('物品用途详情')" @click.stop><view class="sale-heading"><text>{{ g('用途详情') }}</text><button :aria-label="purchaseDetailContext?(isGardenEnglish?'Back to purchase':'返回购买'):g('关闭用途详情')" @click="closeUsageDetail">{{ purchaseDetailContext?'‹':'×' }}</button></view><scroll-view scroll-y class="usage-scroll" :style="{ maxHeight: Math.max(160, sheetHeight - 100) + 'px' }"><GardenItemDetail :item="usageItem" :src="artwork.sprites" :revision="assetRetry" :owned="(usageSeedMode ? state.seeds : state.items)[usageItem.id] || 0" :seed-mode="usageSeedMode" @error="artworkError('sprites')" @source="openSource" @navigate="detailNavigate" /></scroll-view></view></view>
  <GardenArrivalNotice :height="windowHeight" v-if="growthNoticeOpen && arrivalNotice" :herbs="arrivalHerbs" :english="isGardenEnglish" @acknowledge="acknowledgeGrowthNotice" />
  <GardenExchange v-if="exchangeOpen" :direction="exchangeDirection" @direction="setExchangeDirection" :coins="state.coins" :ingots="state.ingots || 0" :quantity="exchangeQuantity" :quote="ingotQuote" :blocked="blocked" @quantity="exchangeQuantity=$event" @close="closeIngotExchange" @confirm="confirmIngotExchange" />
  <view v-if="purchaseItem" class="sale-overlay" :style="overlayStyle" @click="closePurchase"><view class="sale-dialog purchase-dialog" role="dialog" :aria-label="g('确认购买数量')" @click.stop>
   <view class="sale-heading"><text>{{ g('购买{0}', [g(purchaseKind === 'seeds' ? seedTitle(purchaseItem) : purchaseItem.name)]) }}</text><button :aria-label="g('取消购买')" :disabled="busy" @click="closePurchase">×</button></view>
   <view v-if="purchaseKind === 'materials'" class="purchase-material-summary"><GardenMaterial :src="artwork.materials" :item="purchaseItem.id" :size="66" @error="artworkError('materials')" /><view><text class="sale-stock">{{ g('单价{0}铜钱 · 当前{1}铜钱', [g(purchasePrice),g(state.coins)]) }}</text><text class="sale-stock">{{ g(purchaseItem.description) }}</text></view></view>
   <template v-else><text class="sale-stock">{{ g('单价{0}铜钱 · 当前{1}铜钱', [g(purchasePrice),g(state.coins)]) }}</text><text v-if="purchaseKind === 'tools'" class="sale-stock">{{ g(purchaseItem.description) }}</text></template>
   <button v-if="purchaseKind==='seeds' || purchaseKind==='supplies'" class="text-link full-width" @click="showPurchaseDetail">{{ isGardenEnglish?'Uses and source ›':'来源与用途 ›' }}</button>
   <button v-if="purchaseKind==='tools' && (state.tools[purchaseItem.id] || 0)>0" class="text-link full-width" @click="selectedTool=purchaseItem.id;closePurchase();panel='toolUse'">{{ isGardenEnglish?'Use owned tool ›':'使用已有道具 ›' }}</button>
   <view class="sale-input-label"><text>{{ g('购买数量') }}</text><text>{{ g('最多可买{0}份', [g(purchaseMaximum)]) }}</text></view>
   <view class="sale-quantity-controls"><button class="sale-step" :aria-label="g('减少购买数量')" :disabled="!canDecreasePurchase" @click="stepPurchaseQuantity(-1)"><view class="sale-step-symbol"></view></button><input class="sale-input" type="number" :value="purchaseQuantity" :maxlength="16" :disabled="purchaseFrozen" :adjust-position="true" :aria-label="g('输入购买数量')" @input="purchaseQuantity = $event.detail.value" /><button class="sale-step" :aria-label="g('增加购买数量')" :disabled="!canIncreasePurchase" @click="stepPurchaseQuantity(1)"><view class="sale-step-symbol plus"></view></button><button class="sale-max" :aria-label="g('设为最大可买数量')" :disabled="!canIncreasePurchase" @click="maximizePurchaseQuantity">{{ g('最大') }}</button></view>
   <slider v-if="purchaseMaximum > 1" class="purchase-slider" :min="1" :max="purchaseMaximum" :step="1" :value="purchaseQuote.valid ? purchaseQuote.count : 1" :disabled="purchaseFrozen" activeColor="#8aa15d" backgroundColor="#d9c8a1" :block-size="22" @changing="slidePurchaseQuantity" @change="slidePurchaseQuantity" />
   <text v-if="!purchaseQuote.valid" class="sale-validation" role="alert">{{ g(purchaseQuote.error) }}</text><view class="sale-total"><text>{{ g('合计花费') }}</text><text>{{ g('{0} 铜钱', [g(purchaseQuote.total)]) }}</text></view><view class="button-row"><button class="minor" :disabled="busy" @click="closePurchase">{{ g('取消') }}</button><button class="primary" :disabled="purchaseFrozen || !purchaseQuote.valid" @click="confirmPurchase">{{ g(busy ? '购买中…' : '确认购买') }}</button></view>
  </view></view>
  <view v-if="saleItem" class="sale-overlay" :style="overlayStyle" @click="closeSale"><view class="sale-dialog" role="dialog" :aria-label="g('确认出售数量')" @click.stop><view class="sale-heading"><text>{{ g('出售{0}', [g(saleItem.name)]) }}</text><button :aria-label="g('取消出售')" :disabled="busy" @click="closeSale">×</button></view><text class="sale-stock">{{ g('库存{0}份 · 单价{1}铜钱', [g(saleStock.stock),g(saleItem.price)]) }}</text><text v-if="saleStock.protectedCount" class="sale-stock">{{ g('旧存档中有{0}份受保护，本次不会出售。', [g(saleStock.protectedCount)]) }}</text><view class="sale-input-label"><text>{{ g('出售数量') }}</text><text>{{ g('本次可售1–{0}份', [g(saleStock.maximum)]) }}</text></view><view class="sale-quantity-controls"><button class="sale-step" :aria-label="g('减少出售数量')" :disabled="!canDecreaseSale" @click="stepSaleQuantity(-1)"><view class="sale-step-symbol"></view></button><input class="sale-input" type="number" :value="saleQuantity" :maxlength="7" :disabled="blocked || saleSubmitting" :adjust-position="true" :aria-label="g('输入出售数量')" @input="saleQuantity = $event.detail.value" @confirm="confirmSale" /><button class="sale-step" :aria-label="g('增加出售数量')" :disabled="!canIncreaseSale" @click="stepSaleQuantity(1)"><view class="sale-step-symbol plus"></view></button><button class="sale-max" :aria-label="g('设为可出售上限')" :disabled="!canIncreaseSale" @click="maximizeSaleQuantity">{{ g('最大') }}</button></view><text v-if="!saleQuote.valid" class="sale-validation" role="alert">{{ g(saleQuote.error) }}</text><view class="sale-total"><text>{{ g('预计获得') }}</text><text>{{ g('{0} 铜钱', [g(saleQuote.total)]) }}</text></view><view class="button-row"><button class="minor" :disabled="busy" @click="closeSale">{{ g('取消') }}</button><button class="primary" :disabled="blocked || saleSubmitting || !saleQuote.valid" @click="confirmSale">{{ g(busy ? '出售中…' : '确认出售') }}</button></view></view></view>
  </view>
  <GardenRewardReceipt v-if="entryReady && rewardReceipt" :receipt="rewardReceipt" :artwork="artwork" :revision="assetRetry" :width="worldWidth" :height="worldHeight" :safe-top="safeTop" :safe-bottom="safeBottom" @close="dismissRewardReceipt" @art-error="artworkError" />
  <view class="asset-preload" aria-hidden="true"><image v-for="probe in entrySources" :key="probe.token+':'+probe.key+':'+probe.src" class="asset-probe" :src="probe.src" @load="decodedEntryImage(probe.key,probe.src,probe.token)" @error="entryProbeError(probe.key,probe.src,probe.token)" /></view>
  <view class="entry-cover" :class="{'entry-cover-ready':entryReady}" :aria-hidden="entryReady">
   <view class="entry-boot" aria-hidden="true"><text class="entry-boot-title">{{ g('本草药园') }}</text><text>{{ g('正在加载中') }}</text><view class="entry-boot-progress"></view><text>0%</text></view>
   <GardenLoading :progress="entryPercent" :caption="entryCaption" :error="entryError" :offline="entry.offline" :busy="artworkLoading || sessionRestoring || entry.networkChecking" :safe-top="safeTop" :safe-bottom="safeBottom" :can-play-local="!!entry.dataError && !assetIssue && !artworkLoading" @retry="retryEntry" @back="back" @local="enterLocalGarden" />
  </view>
  <GardenGuide v-if="entryReady && guideOpen" :step="guideStep" :index="guideIndex" :total="guideCount" :layout="guideLayout" :pending="guidePending" :error="guideError" @next="nextGuide" @previous="previousGuide" @finish="dismissGuide" @retry="positionGuideStep" />
 </view>
</template>

<script>
import { gardenCopyMixin, gardenLanguage } from './garden-i18n.js'
import { localeState } from '../../common/i18n.js'
import GardenSprite from './GardenSprite.vue'
import GardenLoading from './GardenLoading.vue'
import GardenGuide from './GardenGuide.vue'
import GardenRewardReceipt from './GardenRewardReceipt.vue'
import { rewardSnapshot, rewardReceipt as createRewardReceipt } from './reward-receipt.js'
import { gardenSoundMethods } from './garden-sound-ui.js'
import { createGardenAudio } from './garden-sound-platform.js'
import { entryData, entryComputed, entryMethods } from './garden-entry.js'
import GardenExchange from './GardenExchange.vue'
import GardenOrders from './GardenOrders.vue'
import GardenClinicInterior from './GardenClinicInterior.vue'
import { orderRows, orderAvailability, orderGeneration, matchesOrderRules } from './orders.js'
import GardenPharmacy from './GardenPharmacy.vue'
import GardenMaterial from './GardenMaterial.vue'
import GardenTier from './GardenTier.vue'
import GardenProgression from './GardenProgression.vue'
import { gardenTier } from './progression.js'
import GardenIcon from './GardenIcon.vue'
import GardenItemDetail from './GardenItemDetail.vue'
import { INITIAL_ARTWORK, ARTWORK_BYTES, loadGardenArtwork, invalidateGardenArtwork } from './artwork.js'
import { farmLayout, fieldShiftX } from './layout.js'
import { sortByUnlockedValue, sortByUnlockLevel, jobProgress } from './presentation.js'
import { groupAreaJobs, jobEnd, nextJobUnit, matchesWorkshopRules } from './workshop.js'
import { PHARMACY_RULES, materialFor, pharmacyState, matchesPharmacyRules } from './pharmacy-building.js'
import { cropState, canStealCrop, matchesNeighborRules, neighborSummary } from './neighbors.js'
import { visitMethods } from './visiting.js'
import GardenRecallDialog from './GardenRecallDialog.vue'
import GardenDecoration from './GardenDecoration.vue'
import GardenEditor from './GardenEditor.vue'
import GardenPeach from './GardenPeach.vue'
import GardenActionIcon from './GardenActionIcon.vue'
import { lifeData, lifeComputed, lifeMethods } from './garden-life-ui.js'
import { LIFE_ACTIONS, matchesLifeRules } from './garden-life.js'
import { BUILDINGS, LEGACY_BUILDINGS, sceneGeometry, clampCamera, fieldHomeCamera, touchPoint } from './scene.js'
import { TOOLS, toolFor, matchesShopRules, purchaseMaximum, purchaseQuote } from './shop.js'
import { atlasArtworkKey } from './atlas-artwork.js'
import { gardenWindowMetrics, seedPickerLayout, cropLabelPosition, saleAvailability, saleQuote } from './interactions.js'
import { guardGardenAccess } from '../../common/garden-access.js'
import { accountState, restoreSession, request, createTurnId, signIn, downloadAvatar } from '../../common/api.js'
import GardenBadge from './GardenBadge.vue'
import GardenAchievements from './GardenAchievements.vue'
import GardenArrivalNotice from './GardenArrivalNotice.vue'
import GardenRarity from './GardenRarity.vue'
import GardenBuildingSkin from './GardenBuildingSkin.vue'
import { growthData, growthComputed, growthMethods, matchesGrowthRules } from './growth-ui.js'
import { CROPS, RECIPES, FORMULA_SUPPLIES, RAW_ITEMS, RAW_MATERIALS, SOURCED_MATERIALS, OTHER_MATERIALS, MATERIAL_RULES, PREPARED_ITEMS, MEDICINES, TIERS, RULES, LAND, itemFor, seedName, tierFor, unlockedPlots, plotUnlocked, plotUnlockLevel, plotNumber, matchesLandRules, upgradeCost, upgradeXP } from './catalog.js'
import { freshGarden, restoreGarden, refreshGarden, energyWait, jobReady, orderFor, orderValue, formatTime, localAction } from './model.js'
import { gardenAdAvailable, watchGardenAd } from './ads.js'
const MANUAL = [
 { title: '选苗，种入空畦', sprite: 0, text: '点空地上的＋，在地块旁选一株药苗直接种下。选苗时可查看成熟时间和余量；等级越高的药材成熟时间越长。没有药苗时，可在药园商城用游戏铜钱补充。', panel: 'plant', button: '去选药苗' },
 { title: '等到成熟，再采收', sprite: 15, text: '成熟后采收，成熟药草进入背包。要变成图鉴中的药材饮片，还需到药坊加工。茯苓以菌种包培育，动物、矿物来源材料在“其他药材”中购买。', panel: 'bag', button: '查看背包' },
 { title: '药坊加工，建材扩建', sprite: 14, text: '药坊底部为生产和升级。生产中左侧加工药材，右侧制作药物；成熟药草先变成饮片，再按配方制作药物。建材用于扩建，旧任务继续进行。', panel: 'pharmacy', button: '打开药坊' },
 { title: '读懂用途，完成学习订单', sprite: 13, text: '图鉴介绍药用部位、加工环节和传统用途。虚构病人情境由师傅预先给出辨证，交付可获得原价和额外奖励。', panel: 'patients', button: '看看药堂订单' },
 { title: '访邻里，照看成熟药材', sprite: 4, text: '加入互动后，可进入药友的药园。每畦每轮只能被任意一位访客偷1份，消耗20体力；生长中不可偷，已被偷过不可再偷。回家或继续访邻都在画面下方。', panel: 'neighbors', button: '打开邻里药园' }
]
export default {
 mixins:[gardenCopyMixin],
 provide() { return {
  gardenEdition: () => this.gardenLanguage,
  gardenArtworkSource: source => {const key=atlasArtworkKey(source);return key?this.artwork[key] || '':source},
  gardenArtworkError: source => {const key=atlasArtworkKey(source);if(!key)return false;if(this.artwork[key])this.artworkError(key);return true}
 } },
 components: { GardenBuildingSkin, GardenBadge, GardenAchievements, GardenArrivalNotice, GardenRarity, GardenLoading, GardenGuide, GardenRewardReceipt, GardenExchange, GardenRecallDialog, GardenDecoration, GardenEditor, GardenPeach, GardenActionIcon, GardenOrders, GardenClinicInterior, GardenSprite, GardenIcon, GardenItemDetail, GardenPharmacy, GardenMaterial, GardenTier, GardenProgression },
 data() { return { ...entryData(ARTWORK_BYTES), ...growthData(), seedSearch:'', seedFilter:'unlocked', gardenLanguage: gardenLanguage(localeState.current), soundEnabled: true, ...lifeData(), returnToProfile:false, safeTop: 0, safeBottom: 0, windowWidth: 390, windowHeight: 844, assetIssue: false, assetRetry: 0, artwork: { ...INITIAL_ARTWORK }, artworkLoading: false, capsuleSpace: 0, capsuleBottom: 0, state: freshGarden(), mode: 'loading', serverLandReady: false, serverShopReady: false, serverWorkshopReady: false, serverWorkshopCancelReady: false, serverPharmacyReady: false, pharmacySuccess: 0, clinicReturn:false, clinicReceipt:null, ordersScrollTarget: '', serverOrdersReady: false, serverSuppliesReady:false, serverNeighborReady: false, visiting: null, visitLoading: false, visitRefreshing: false, visitStale: false, visitToken: 0, neighborsToken: 0, neighborsLoading: false, lastVisitRefresh: 0, homeScene: null, ownRefreshing: false, lastOwnRefresh: Date.now(), cameraX: null, cameraY: null, touchOrigin: null, sceneDragging: false, sceneDragUntil: 0, buildings: BUILDINGS, tools: TOOLS, shopTab: 'seeds', selectedTool: 'compost', now: Date.now(), offset: 0, timer: null, epoch: 0, owner: '', busy: false, pendingCommand: null, pendingReward: null, rewardReceipt: null, error: '', connectionNotice: '', message: '', messageUntil: 0, hintedReadyCount: -1, panel: '', previousPanel: '', bagTab: 'seeds', selectedId: 'bohe', selectedPlot: -1, seedPickerOpen: false, saleItemId: '', saleSubmitting: false, saleQuantity: '1', purchaseItemId: '', purchaseKind: 'seeds', purchaseQuantity: '1', purchaseSubmitting: false, shopFocusId: '', shopScrollTop:0, shopScrollRequest:0, shopScrollRestoreUntil:0, purchaseDetailContext:null, usageItem: null, usageSeedMode:false, quantity: 1, pharmacyTab: 'produce', atlasTab: 'crops', neighborTab: 'gardens', neighbors: [], detailItem: null, search: '', adConfig: { enabled: false, platforms: [] }, username: '', password: '', visible: false, crops: CROPS, recipes: RECIPES, tiers: TIERS, manual: MANUAL, bagTabs: [{ id: 'seeds', label: '药苗' }, {id:'raw',label:'成熟药草'}, { id: 'herbs', label: '药材饮片' }, {id:'other',label:'其他药材'}, { id: 'medicines', label: '配方药物' }] } },
 computed: {
  ...entryComputed,
  ...growthComputed,
  ...lifeComputed,
  surfaceStyle() { return { '--garden-top': this.safeTop + 'px', '--garden-bottom': this.safeBottom + 'px', '--capsule-space': this.capsuleSpace + 'px' } },
  worldWidth() { return Math.min(650, this.windowWidth) },
  worldHeight() { return this.windowHeight },
  worldStyle() { return { width: this.worldWidth + 'px', height: '100vh' } },
  sceneImage() { return this.artwork.world || this.artwork.scene },
  skinBuildings() { return (this.artwork.world ? this.buildings : LEGACY_BUILDINGS).filter(building => building.id === 'pharmacy' || building.id === 'clinic') },
  activeBuildings() { if(this.editingGarden)return []; const buildings=this.artwork.world ? this.buildings : LEGACY_BUILDINGS; return this.visiting ? buildings.filter(building=>building.panel==='patients') : buildings },
  scenePlots() { return this.visiting ? this.visiting.plots : this.state.plots },
  displayLevel() { return this.visiting ? this.visiting.level : this.state.level },
  neighborReady() { return this.mode === 'online' && this.serverNeighborReady },
  neighborRows() { return this.neighbors.map(garden => ({ ...garden, summary: neighborSummary(garden, this.now) })) },
  neighborLogs() { return this.theftLogs.filter(log => log.type === (this.neighborTab === 'taken' ? 'steal' : 'stolen')) },
  visitAvailable() { return this.visiting ? this.visiting.plots.filter(plot => canStealCrop(plot, this.now)).length : 0 },
  mapSize() { return sceneGeometry(this.worldWidth, this.worldHeight, !!this.artwork.world) },
  mapStyle() { return { width: this.mapSize.width + 'px', height: this.mapSize.height + 'px' } },
  sceneStyle() { return { ...this.mapStyle, transform: 'translate(' + this.sceneX + 'px,' + this.sceneY + 'px)' } },
  homeCamera() { return fieldHomeCamera(this.worldWidth, this.worldHeight, this.mapSize, this.fieldTiles) },
  sceneX() { return this.cameraX ?? this.homeCamera.x }, sceneY() { return this.cameraY ?? this.homeCamera.y },
  fieldTiles() { return farmLayout(this.worldWidth, this.worldHeight, this.safeTop, this.safeBottom).map(tile => ({ ...tile, x: tile.x + fieldShiftX(this.worldWidth) - this.mapSize.x, y: tile.y - this.mapSize.y })) },
  toolShopReady() { return this.mode !== 'online' || this.serverShopReady },
  workshopReady() { return this.mode !== 'online' || this.serverWorkshopReady },
  pharmacyReady() { return this.mode !== 'online' || this.serverPharmacyReady },
  workshopJobs() { return this.workshopReady ? groupAreaJobs(this.state.jobs) : this.state.jobs },
  shopMaterials() { return PHARMACY_RULES.materials }, pharmacyMaterials() { return pharmacyState(this.state).materials },
  purchaseReady() { return this.mode !== 'online' || this.serverShopReady },
  autoPlantReady() { return this.plantingReady && this.purchaseReady },
  emptyPlantablePlots() { return this.state.plots.filter((plot,index) => !plot.crop && plotUnlocked(index, this.state.level)).length },
  canPlantAll() { return !this.blocked && this.autoPlantReady && this.emptyPlantablePlots > 0 && this.plantableSeeds.length > 0 },
  purchaseItem() { return this.purchaseKind === 'materials' ? materialFor(this.purchaseItemId) : this.purchaseKind === 'tools' ? toolFor(this.purchaseItemId) : this.purchaseKind==='supplies' ? itemFor(this.purchaseItemId) : CROPS.find(crop => crop.id === this.purchaseItemId) },
  purchasePrice() { return this.purchaseItem ? (this.purchaseKind === 'seeds' ? this.purchaseItem.seedPrice : this.purchaseItem.price) : 0 },
  purchaseMaximum() { return purchaseMaximum(this.state.coins, this.purchasePrice) },
  purchaseQuote() { return purchaseQuote(this.purchaseQuantity, this.purchaseMaximum, this.purchasePrice) },
  purchaseFrozen() { return this.blocked || this.purchaseSubmitting || !(this.purchaseKind === 'materials' ? this.pharmacyReady : this.purchaseKind==='supplies' ? this.mode==='local' || this.serverSuppliesReady : this.purchaseReady) },
  canDecreasePurchase() { return !this.purchaseFrozen && this.purchaseMaximum > 0 && !(this.purchaseQuote.valid && this.purchaseQuote.count === 1) },
  canIncreasePurchase() { return !this.purchaseFrozen && this.purchaseMaximum > 0 && !(this.purchaseQuote.valid && this.purchaseQuote.count === this.purchaseMaximum) },
  inventoryHeight() {
   const rows = Math.ceil(this.bagItems.length / 5), cellHeight = this.windowWidth < 350 ? 68 : 76
   const gridHeight = rows * cellHeight + Math.max(0, rows - 1) * 6 + 5
   const desired = 136 + (this.panel === 'bag' ? 42 : 0) + gridHeight + (this.panel === 'plant' || this.bagTab === 'seeds' ? 68 : 0)
   return { height: Math.min(desired, Math.max(260, this.sheetHeight - 78)) + 'px' }
  },
  inventorySpriteSize() { return this.windowWidth < 350 ? 35 : 43 },
  selectedToolItem() { return toolFor(this.selectedTool) },
  toolTargets() { return this.selectedToolItem?.target === 'plot' ? this.state.plots.map((plot,index) => ({ id: index, name: '第' + plotNumber(index) + '畦 · ' + this.itemName(plot.crop), remaining: plot.readyAt - this.now, crop: plot.crop })).filter(plot => plot.crop && plot.remaining > 0) : this.workshopJobs.map(job => ({ id: job.id, name: this.itemName(job.item), remaining: this.batchRemaining(job) })).filter(job => job.remaining > 0) },
  shopCrops() { const query=this.seedSearch.trim().toLowerCase();const crops=CROPS.filter(crop=>crop.acquisition!=='source').filter(crop=>(query || this.seedFilter==='all' || this.herbUnlocked(crop)) && (!query || [crop.name,crop.names.en,crop.seedName].some(name=>name.toLowerCase().includes(query))));return sortByUnlockedValue(crops, this.state, 'seedPrice') },
  shopTools() { return sortByUnlockedValue(TOOLS, this.state) },
  plantableSeeds() { return sortByUnlockedValue(CROPS.filter(crop => this.herbUnlocked(crop) && crop.acquisition !== 'source' && this.state.seeds[crop.id] > 0), this.state.level, 'seedPrice', this.state.growth?.learned || []) },
  seedPicker() { return seedPickerLayout({ ...this.fieldTiles[Math.max(0, this.selectedPlot)], x: this.fieldTiles[Math.max(0, this.selectedPlot)].x + this.sceneX, y: this.fieldTiles[Math.max(0, this.selectedPlot)].y + this.sceneY }, this.worldWidth, this.worldHeight, Math.max(this.safeTop + 40, this.capsuleBottom), this.safeBottom, this.plantableSeeds.length) },
  seedPickerStyle() { const p = this.seedPicker; return { left: p.left + 'px', top: p.top + 'px', width: p.width + 'px', height: p.height + 'px' } },
  saleItem() { return itemFor(this.saleItemId) },
  saleStock() { return saleAvailability(this.state, this.saleItemId) },
  saleQuote() { return saleQuote(this.saleQuantity, this.saleStock.maximum, this.saleItem?.price || 0) },
  canDecreaseSale() { return !this.blocked && !this.saleSubmitting && this.saleStock.maximum > 0 && !(this.saleQuote.valid && this.saleQuote.count === 1) },
  canIncreaseSale() { return !this.blocked && !this.saleSubmitting && this.saleStock.maximum > 0 && !(this.saleQuote.valid && this.saleQuote.count === this.saleStock.maximum) },
  overlayTop() { return Math.max(this.safeTop + 20, this.capsuleBottom + 10) },
  sheetHeight() { return Math.min(this.windowHeight * .87, this.windowHeight - this.overlayTop - this.safeBottom - 20) },
  overlayStyle() { return { paddingTop: this.overlayTop + 'px', paddingBottom: this.safeBottom + 20 + 'px' } },
  sheetStyle() { return { maxHeight: this.sheetHeight + 'px' } },
  scrollStyle() { return { maxHeight: Math.max(160, this.sheetHeight - 78) + 'px' } },
  currentGardenTier() { return gardenTier(this.state.level) },
  user() { return accountState.user }, tier() { return tierFor(this.state.level) }, plotLimit() { return unlockedPlots(this.state.level) },
  viewState() { return refreshGarden(JSON.parse(JSON.stringify(this.state)), this.now) }, blocked() { return !this.entryReady || this.guideOpen || this.growthNoticeOpen || !!this.rewardReceipt || this.busy || !!this.pendingCommand || this.mode === 'loading' },
  sceneNotice() {
   if (this.panel || this.seedPickerOpen || this.sceneDragging || this.editingGarden || this.hiddenGardenUI) return ''
   if (this.assetIssue) return '图片未完整加载，点此重试'
   if (this.artworkLoading) return '药园图片加载中…'
   if (this.mode === 'loading') return '正在打开药园…'
   return this.now < this.messageUntil ? this.message : ''
  },
  readyCrops() { return this.state.plots.filter(p => p.crop && this.now >= p.readyAt).length }, readyProducts() { return this.state.jobs.reduce((sum, job) => sum + jobReady(job, this.now), 0) },
  detailHasParent(){return this.panel==='detail' && ['atlas','shop'].includes(this.previousPanel)},
  detailBackLabel(){return this.previousPanel==='shop'?(this.isGardenEnglish?'Back to garden shop':'返回药园商城'):(this.isGardenEnglish?'Back to herb guide':'返回本草图鉴')},
  shopTiles() {
   const kind=this.shopTab
   const items=kind==='seeds'?this.shopCrops:kind==='tools'?this.shopTools:kind==='supplies'?sortByUnlockLevel(OTHER_MATERIALS,this.state):this.shopMaterials
   return items.map(item=>({...item,kind,title:kind==='seeds'?seedName(item):item.name,price:kind==='seeds'?item.seedPrice:item.price,owned:kind==='seeds'?(item.acquisition==='source'?this.state.items:this.state.seeds)[item.id] || 0:kind==='tools'?this.state.tools?.[item.id] || 0:kind==='materials'?this.pharmacyMaterials[item.id] || 0:this.state.items[item.id] || 0,unlocked:['seeds','supplies'].includes(kind)?this.herbUnlocked(item):item.unlock<=this.state.level,focus:'shop-'+(kind==='seeds'?'seed':kind==='materials'?'material':kind)+'-'+item.id}))
  },
  bagItems() {
   const seedlings = this.panel === 'plant' || this.bagTab === 'seeds'
   return sortByUnlockedValue(seedlings ? CROPS.filter(crop=>crop.acquisition!=='source') : this.bagTab==='raw'?RAW_MATERIALS:this.bagTab === 'herbs' ? PREPARED_ITEMS : this.bagTab==='other'?OTHER_MATERIALS:MEDICINES, this.state, seedlings ? 'seedPrice' : 'price')
  }, selectedItem() { return (this.panel==='plant' || this.bagTab==='seeds') ? CROPS.find(c=>c.id===this.selectedId) : itemFor(this.selectedId) },
  orders() { return this.visiting ? orderRows(this.state, this.visiting.orders || []) : orderRows(this.state) },
  orderTiers() { return orderAvailability(this.state) },
  ordersReady() { return this.visiting ? this.serverOrdersReady && this.visiting.friendDelivery==='visitor-inventory-single-reward-v1' && !this.visitStale : this.mode !== 'online' || this.serverOrdersReady },
  clinicPendingOfferId() {const action=this.pendingCommand?.action;return this.clinicActionMatches(action,action?.offerId)?action.offerId:''},
  nextUnlocks() { return CROPS.filter(crop => crop.unlock === this.state.level + 1) },
  theftLogs() { return this.state.logs.filter(log => ['steal','stolen'].includes(log.type)) },
  atlasItems() { const term = this.search.trim().toLowerCase(); return (this.atlasTab === 'crops' ? RAW_MATERIALS : this.atlasTab==='materials'?PREPARED_ITEMS:this.atlasTab==='other'?OTHER_MATERIALS:MEDICINES).filter(item => this.g(item.name).toLowerCase().includes(term)).sort((a,b)=>a.unlock-b.unlock) },
  plantingReady() { return this.mode !== 'online' || this.serverLandReady && this.serverSuppliesReady },
  legacyPlots() { return this.state.plots.filter((plot, index) => plot.crop && !plotUnlocked(index, this.state.level)).length },
  adAvailable() { return this.mode === 'online' && gardenAdAvailable(this.adConfig) },
  panelTitle() { return { achievements:'我的成就', 'badge-info':'园主徽章', shop: '药园商城', toolUse: '使用道具', bag: '背包', plant: '选择药材苗', pharmacy: '本草药坊', patients: this.visiting ? (this.isGardenEnglish ? 'Friend’s medicine hall' : '好友的药堂') : '师傅的药堂', neighbors: '邻里药园', levels: '药园等级', rewards: '解锁与奖励', energy: '补充体力', atlas: '本草图鉴', detail: '本草详解', manual: '种植与加工手册', account: '登录药园', connection: '云端药园' }[this.panel] || '' }
 },
 watch: { shopTab(){this.resetShopScroll()}, 'artwork.world'() { this.centerScene() }, 'user.id'() { if (this.visible && !this.sessionRestoring) this.loadGame() }, panel(value) { if (value) this.closeSeedPicker() }, bagTab() { this.selectFirstBagItem(); this.quantity = 1 } },
 onLoad() {
  this.gardenStarted = false
  this.setupGardenSound(createGardenAudio,uni)
  const stack=typeof getCurrentPages==='function'?getCurrentPages():[];this.returnToProfile=stack[stack.length-2]?.route==='pages/profile/profile'
  this.measureWindow()
  // #ifdef MP-WEIXIN
  if (uni.getMenuButtonBoundingClientRect) { const capsule = uni.getMenuButtonBoundingClientRect(); this.capsuleSpace = this.windowWidth - capsule.left + 8; this.capsuleBottom = capsule.bottom }
  // #endif
 },
 onResize() { this.resizeScene() },
 onReady() {
  this.measureWindow(); this.$nextTick(this.measureScene)
  // #ifdef H5
  window.addEventListener('resize', this.resizeScene)
  // #endif
 },
 async onShow() {
  this.beginEntryData()
  this.growthVisitId = createTurnId(); this.arrivalNotice = null; this.growthNoticeOpen = false
  this.visible = true
  this.sessionRestoring = true
  try { await restoreSession() } catch {} finally { this.sessionRestoring = false }
  if (!this.visible) return
  if (!guardGardenAccess()) { this.visible = false; return }
  await this.watchEntryNetwork(uni)
  if(!this.visible)return
  if(this.entry.offline){this.entry.networkPaused=true;return}
  const networkRestart=this.entry.networkPaused
  if(networkRestart)this.resetEntryNetworkPass()
  this.resumeGardenSound()
  const language = gardenLanguage(localeState.current)
  const languageChanged = language !== this.gardenLanguage
  if (languageChanged) this.gardenLanguage = language
  if (!this.gardenStarted || languageChanged || networkRestart || this.entry.failed.length || this.entry.timedOut) { this.gardenStarted = true; this.loadArtwork(languageChanged) }
  this.tick()
  if (this.timer) clearInterval(this.timer)
  this.timer = setInterval(this.tick, 1000)
  if (!this.entryReady) this.watchEntryTimeout()
  await this.loadGame()
 },
 onHide() { this.pause() }, onUnload() {
  this.pause();this.destroyGardenSound();this.disposeEntry()
  // #ifdef H5
  window.removeEventListener('resize', this.resizeScene)
  // #endif
 }, onBackPress() { if(this.growthNoticeOpen){this.acknowledgeGrowthNotice(false);return true} if(this.rewardReceipt) { this.dismissRewardReceipt(); return true } if(this.guideOpen) { this.dismissGuide(); return true } if(this.exchangeOpen) { this.closeIngotExchange(); return true } if (this.recallDialog) { this.confirmRecallDecision(false); return true } if (this.editingGarden) { if (this.decorationDraft) this.cancelDecoration(); else this.finishGardenEdit(); return true } if (this.hiddenGardenUI) { this.hiddenGardenUI = false; return true } if (this.panel === 'peach' && this.peachTab === 'rewards') { this.peachTab = 'visitors'; return true } if (this.$refs?.clinicInterior?.closeInner()) return true; if (this.$refs?.pharmacy?.closeInner()) return true; if (this.visiting && !this.panel) { this.returnHome(); return true } if (this.purchaseItemId) { this.closePurchase(); return true } if (this.usageItem) { this.closeUsageDetail(); return true } if (this.saleItemId) { this.closeSale(); return true } if (this.seedPickerOpen) { this.closeSeedPicker(); return true } if (this.panel) { this.closePanel(); return true } return false },
 methods: {
  ...gardenSoundMethods,
  ...growthMethods,
  growthRequest(path, options) { return request(path, options) },
  newGrowthId: createTurnId,
  async refreshGardenAvatar() { const owner=this.user?.id;this.ownerAvatar='';if(!owner || !this.user.hasAvatar)return;try{const image=await downloadAvatar();if(this.user?.id===owner)this.ownerAvatar=image}catch{} },
  ...entryMethods,
  ...lifeMethods,
  onboardingRequest(path,options) { return request(path,options) },
  ...visitMethods,
  neighborRequest(path, options) { return request(path, options) },
  wallNow() { return Date.now() },
  plotStatus(plot) { return cropState(plot, this.now) },
  itemFor, orderValue, upgradeCost, upgradeXP, unlockedPlots, plotUnlocked, plotUnlockLevel, plotNumber, energyWait, seedTitle: seedName, clock: formatTime,
  cropFor(id) { return CROPS.find(c => c.id === id) || CROPS[0] }, itemName(id) { return itemFor(id)?.name || id },
  storageKey() { return 'wellness_herb_garden_v1_' + (this.user?.id || 'guest') },
  loadLocal() { try { this.state = restoreGarden(uni.getStorageSync(this.storageKey())) } catch { this.state = freshGarden() } this.now = Date.now(); this.mode = 'local'; this.serverLandReady = false; this.serverShopReady = false; this.serverWorkshopReady = false; this.serverWorkshopCancelReady = false; this.serverPharmacyReady = false; this.serverNeighborReady = false; this.serverOrdersReady = false },
  saveLocal() { if (!this.user?.id || this.owner !== this.user.id) return; try { uni.setStorageSync(this.storageKey(), this.state) } catch { this.error = '当前设备暂时无法保存药园进度。' } },
  pause() { this.recordGrowthDeparture(); this.growthNoticeOpen=false; this.arrivalNotice=null; this.growthSyncing=false; this.pauseGardenSound(); this.rewardReceipt = null; this.pauseEntry(); this.visible = false; this.epoch++; this.visitToken++; this.neighborsToken++; this.visitRefreshing = false; this.visitLoading = false; this.ownRefreshing = false; if (this.timer) clearInterval(this.timer); this.timer = null; if (this.mode === 'local') this.saveLocal() },
  tick() { this.now = Date.now() + this.offset; this.presentGrowthNotice(); if (this.message && this.now >= this.messageUntil) this.message = ''; this.updateSceneHint(); if (this.entryReady && !this.guideOpen && this.visible && !this.panel && !this.busy && !this.pendingCommand && !this.sceneDragging) { if (this.visiting && Date.now() - this.lastVisitRefresh >= 5000) this.refreshVisit(); else if (!this.visiting && this.mode === 'online' && this.state.public && Date.now() - this.lastOwnRefresh >= 10000) this.refreshOwnGarden() } },
  announce(text, duration = 4500) { this.message = text; this.messageUntil = this.now + duration },
  updateSceneHint() {
   if (!this.entryReady || this.guideOpen || this.visiting || !this.visible || this.mode === 'loading' || this.assetIssue || this.artworkLoading || this.panel || this.seedPickerOpen || this.sceneDragging || this.busy || this.pendingCommand) return
   const ripe = this.readyCrops
   if (ripe > 0 && ripe > this.hintedReadyCount && !this.message) this.announce(ripe + '畦药材成熟了，点一点带回背包。', 3500)
   this.hintedReadyCount = ripe
  },
  accept(result) { if (!result?.state || result.state.version !== 1 || !Array.isArray(result.state.plots) || result.state.plots.length !== 12) throw new Error('药园存档暂时无法读取。'); this.state = result.state; this.acceptGuideStatus(result.onboarding); this.serverLifeReady = matchesLifeRules(result.life); this.serverGrowthReady = matchesGrowthRules(result.shop?.growth); this.serverLandReady = matchesLandRules(result.land); this.serverShopReady = matchesShopRules(result.shop); this.serverWorkshopReady = matchesWorkshopRules(result.shop?.workshop); this.serverWorkshopCancelReady = result.shop?.workshop?.cancel === 'unfinished-refund'; this.serverPharmacyReady = result.shop?.processing===MATERIAL_RULES.capability && matchesPharmacyRules(result.shop?.pharmacy); this.serverNeighborReady = matchesNeighborRules(result.shop?.neighbors); this.serverOrdersReady = matchesOrderRules(result.shop?.orders); this.serverSuppliesReady=result.shop?.processing===MATERIAL_RULES.capability && JSON.stringify(result.shop?.materialSources)===JSON.stringify(MATERIAL_RULES) && JSON.stringify(result.shop?.formulaSupplies)===JSON.stringify(OTHER_MATERIALS); this.lastOwnRefresh = Date.now(); if (this.visiting && !this.state.public) this.returnHome(false); if (typeof result.serverNow === 'number') this.offset = result.serverNow - Date.now(); if (result.adConfig) this.adConfig = result.adConfig; this.tick() },
  async loadGame() {
   if (!this.user?.id) { this.pause(); guardGardenAccess(); return }
   this.resetGardenSound()
   this.growthVisitId = this.growthVisitId || createTurnId(); this.growthSyncing=false;this.growthSyncError='';this.arrivalNotice=null;this.growthNoticeOpen=false
   this.refreshGardenAvatar()
   this.beginEntryData()
   this.resetGardenLifeUI()
   this.returnHome(false); this.neighborsToken++; this.neighborsLoading = false; this.ownRefreshing = false; this.neighbors = []
   const epoch = ++this.epoch, owner = this.user?.id || ''
   this.message = ''; this.messageUntil = 0
   this.closeSeedPicker(); this.saleItemId = ''; this.purchaseItemId = ''; this.usageItem = null; this.purchaseDetailContext=null; this.pendingCommand = null; this.pendingReward = null; this.rewardReceipt = null; this.busy = false; this.error = ''; this.owner = owner; this.offset = 0; this.hintedReadyCount = -1
   this.loadLocal()
   if (!owner) { this.finishEntryData(); return }
   this.mode = 'loading'
   try { const result = await this.loadGrowthState(epoch, owner); if (!this.visible || epoch !== this.epoch || this.user?.id !== owner) return; this.accept(result); this.mode = 'online'; this.connectionNotice = ''; this.acceptGrowthArrival(result, owner); this.finishEntryData(); if (!this.serverLandReady) this.announce('药园正在更新，稍后重新进入即可继续种植与扩地。'); if (this.panel === 'connection' || this.panel === 'account') this.panel = '' }
   catch (error) { if (epoch !== this.epoch || this.user?.id !== owner) return; this.mode = 'local'; this.connectionNotice = error.status === 404 ? '联网药园暂未开通，本机种植和药坊仍可游玩。' : '暂时未连接云端，可以继续本机药园。'; this.entry.dataError='暂时无法读取云端药园，请重试。'; this.announce(this.connectionNotice) }
  },
  revealOrders() { if (this.panel !== 'patients') return; this.ordersScrollTarget = ''; this.$nextTick(() => { if (this.panel === 'patients') this.ordersScrollTarget = 'clinic-orders-top' }) },
  refreshOrders() { if(this.visiting)return false; return this.act({ type: 'refresh_orders', generation: orderGeneration(this.state) }) },
  openClinicInterior() {if(this.blocked || !this.ordersReady)return;this.clinicReturn=false;this.panel='clinic-interior'},
  closeClinicInterior() {if(this.$refs?.clinicInterior?.closeInner())return;this.panel='patients';this.finishClinicDelivery({id:this.clinicReceipt?.offerId,target:this.clinicReceipt?.target});this.revealOrders()},
  prepareClinicStock() {const friend=!!this.visiting;if(friend)this.returnHome(false);this.clinicReturn=!friend;this.pharmacyTab='produce';this.panel='pharmacy'},
  clinicActionMatches(action,offerId,target=this.visiting?.id || '') {return action?.type===(target?'deliver_friend_order':'fulfill_order') && action.offerId===offerId && (!target || action.target===target)},
  async deliverClinicOrder(offerId,retry=false) {
   const epoch=this.epoch,owner=this.owner,target=this.visiting?.id || ''
   if(!this.visible || this.panel!=='clinic-interior')return{ok:false,pending:false}
   if(retry && !this.clinicActionMatches(this.pendingCommand?.action,offerId,target))return{ok:false,pending:false}
   const ok=retry?await this.act(this.pendingCommand.action,true):await this.deliverOrder(offerId)
   if(retry && target && this.visiting?.id===target)await this.refreshVisit(true)
   if(this.epoch!==epoch || this.owner!==owner || (this.visiting?.id || '')!==target)return{ok:false,pending:false}
   return{ok,pending:this.clinicActionMatches(this.pendingCommand?.action,offerId,target),receipt:this.clinicReceipt?.offerId===offerId && this.clinicReceipt.target===target?this.clinicReceipt.receipt:null}
  },
  finishClinicDelivery(event) {const pending=this.clinicReceipt;if(!pending || pending.offerId!==event?.id || (pending.target || '')!==(event.target || ''))return;this.clinicReceipt=null;if(pending.epoch===this.epoch && pending.owner===this.owner)this.rewardReceipt=pending.receipt},
  async deliverOrder(offerId) { const target=this.visiting?.id; const ok=await this.act(target ? {type:'deliver_friend_order',offerId,target} : {type:'fulfill_order',offerId}); if(target && this.visiting?.id===target) await this.refreshVisit(true); return ok },
  dismissRewardReceipt() { this.rewardReceipt = null },
  presentActionResult(action, before, result, commandId) {
   const receipt = createRewardReceipt(action, before, result)
   if (receipt) { if(this.panel==='clinic-interior' && this.clinicActionMatches(action,action.offerId))this.clinicReceipt={offerId:action.offerId,target:action.target || '',receipt,owner:this.owner,epoch:this.epoch};else this.rewardReceipt = receipt; this.message = ''; this.messageUntil = 0 }
   else this.announce(result.notice)
   this.playActionSound(action,result,receipt,commandId || 'local:'+this.owner+':'+this.epoch+':'+result.state.revision)
  },
  async act(action, retry = false) {
   if (!this.entryReady || this.guideOpen || this.growthNoticeOpen || this.rewardReceipt || this.busy || this.mode === 'loading' || this.pendingCommand && !retry) return false
   if (!this.ordersReady && ['refresh_orders', 'fulfill_order','deliver_friend_order'].includes(action.type)) { this.announce('药堂订单正在更新，稍后重新进入。'); return false }
   if (!this.plantingReady && ['plant', 'plant_all', 'upgrade'].includes(action.type)) { this.announce('药园正在更新，稍后重新进入即可继续种植与扩地。'); return false }
   if (action.type==='buy_supply' && this.mode==='online' && !this.serverSuppliesReady) {this.announce(this.isGardenEnglish?'Formula supplies are updating.':'原料采办正在更新。');return false}
   if (!this.purchaseReady && ['buy', 'buy_tool', 'plant_all'].includes(action.type)) { this.announce('商城与一键种植正在更新，稍后重新进入。'); return false }
   if (!this.toolShopReady && ['use_tool'].includes(action.type)) { this.announce('道具服务正在更新，稍后重新进入即可购买和使用。'); return false }
   if (action.type === 'cancel_job' && this.mode === 'online' && !this.serverWorkshopCancelReady) { this.announce('停止制作正在更新，稍后重新进入。'); return false }
   if (!this.pharmacyReady && ['start_area', 'buy_material', 'upgrade_pharmacy'].includes(action.type)) { this.announce('药坊扩建正在更新，稍后重新进入。'); return false }
   if (!this.lifeReady && [...LIFE_ACTIONS,'give_flower'].includes(action.type)) { this.announce('药园布置与桃花潭正在更新，请稍后再来。'); return false }
   if (this.visiting && !['steal','give_flower','deliver_friend_order'].includes(action.type)) { this.announce('请先回家，再管理自己的药园。'); return false }
   if (!this.neighborReady && action.type === 'steal') { this.announce('邻里做客正在更新，稍后重新进入。'); return false }
   this.primeGardenSound()
   this.busy = true; this.error = ''; const owner = this.user?.id || '', epoch = this.epoch
   const rewardBefore = retry ? (this.pendingReward?.id === this.pendingCommand?.id ? this.pendingReward?.before : null) : rewardSnapshot(this.state, action)
   try {
    if (this.mode === 'online') {
     const command = retry ? this.pendingCommand : { id: createTurnId(), action }
     if (!retry) this.pendingReward = rewardBefore ? { id: command.id, before: rewardBefore } : null
     this.pendingCommand = command
     const result = await request('/herb-garden/actions', { method: 'POST', data: {...command,processingRevision:2,economyRevision:2} })
     if (epoch !== this.epoch || this.user?.id !== owner) return false
     this.accept(result); this.pendingCommand = null; this.pendingReward = null; this.presentActionResult(action, rewardBefore, result, command.id)
    } else { const result = localAction(this.state, action, this.now); this.state = result.state; this.saveLocal(); this.presentActionResult(action, rewardBefore, result) }
    if (action.type === 'refresh_orders') this.revealOrders()
    if (['place_decoration','recall_decoration','recall_decorations'].includes(action.type)) this.decorationDraft = null
    return true
   } catch (error) {
    if (epoch !== this.epoch) return false
    if (error.status && error.status < 500) { this.pendingCommand = null; this.pendingReward = null }
    this.error = error.message || '暂时未完成，请重试。'
    if (error.status === 409 && action.type==='deliver_friend_order') await this.refreshVisit(true)
    if (error.status === 409 && this.mode === 'online' && ['refresh_orders', 'fulfill_order'].includes(action.type)) {
     try { const current = await request('/herb-garden/state'); if (epoch === this.epoch && this.user?.id === owner) { this.accept(current); this.revealOrders() } } catch {}
    }
    if (error.status === 409 && this.mode === 'online' && [...LIFE_ACTIONS,'give_flower'].includes(action.type)) { this.decorationDraft = null; await this.refreshOwnGarden() }
    return false
   }
   finally { if (epoch === this.epoch) this.busy = false }
  },
  async retryCommand() { const command = this.pendingCommand; if (command && await this.act(command.action, true)) { if (command.action.type === 'start_area') this.pharmacySuccess++; if (command.action.type === 'sell') this.saleItemId = ''; if (['buy','buy_tool','buy_material','buy_supply'].includes(command.action.type)) this.purchaseItemId = ''; if (command.action.type === 'plant_all') this.panel = ''; if (command.action.type === 'plant') this.closeSeedPicker(); if (['steal','give_flower','deliver_friend_order'].includes(command.action.type) && this.visiting?.id === command.action.target) await this.refreshVisit(true) } },
  measureWindow() {
   let info = uni.getWindowInfo ? uni.getWindowInfo() : uni.getSystemInfoSync()
   let webPlatform = false
   // #ifdef H5
   webPlatform = true
   info = { ...info, windowWidth: window.innerWidth, windowHeight: window.innerHeight }
   // #endif
   Object.assign(this, gardenWindowMetrics(info, webPlatform))
  },
  resizeScene() { this.measureWindow(); if(this.guideOpen){this.positionGuideStep();return} if (this.editingGarden) this.centerGardenSpace(this.decorationDraft || undefined); else this.centerScene(); this.$nextTick(this.measureScene) },
  measureScene() { uni.createSelectorQuery().in(this).select('.garden-world').boundingClientRect(rect => { if (rect?.height > 0 && this.windowHeight !== rect.height) { this.windowHeight = rect.height; if(this.guideOpen)this.positionGuideStep();else this.centerScene() } }).exec() },
  measureGuideTarget(selector,done) { try { uni.createSelectorQuery().in(this).select(selector).boundingClientRect().exec(rects=>done(rects?.[0] || null)) } catch { done(null) } },
  commitEntryFrame(done) {
   try { uni.createSelectorQuery().in(this).select('.garden-scene').boundingClientRect().exec(rects=>{
    if(!(rects?.[0]?.width>0 && rects[0].height>0)){done(false);return}
    // #ifdef H5
    window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>done(true)))
    // #endif
    // #ifndef H5
    this.$nextTick(()=>done(true))
    // #endif
   }) } catch { done(false) }
  },
  restoreHomeScene(point) { if (point) { const camera = clampCamera(point.x, point.y, this.worldWidth, this.worldHeight, this.mapSize); this.cameraX = camera.x; this.cameraY = camera.y } else this.centerScene() },
  centerScene() { this.cameraX = this.homeCamera.x; this.cameraY = this.homeCamera.y; this.closeSeedPicker() },
  moveScene(event) { const p = clampCamera(event.detail.x, event.detail.y, this.worldWidth, this.editingGarden ? Math.max(220,this.worldHeight - 250 - this.safeBottom) : this.worldHeight, this.mapSize); this.cameraX = p.x; this.cameraY = p.y; if (event.detail.source === 'friction') this.sceneDragUntil = Date.now() + 250 },
  sceneTouchStart(event) { if (this.panel || this.seedPickerOpen || event.touches?.length > 1) return; const p = touchPoint(event); this.touchOrigin = p && { ...p, cameraX: this.sceneX, cameraY: this.sceneY }; this.sceneDragging = false },
  sceneTouchMove(event) { const p = touchPoint(event), origin = this.touchOrigin; if (!p || !origin || event.touches?.length > 1) return; const dx = p.x - origin.x, dy = p.y - origin.y; if (Math.hypot(dx, dy) > 8) this.sceneDragging = true; if (this.sceneDragging) { this.closeSeedPicker(); this.moveScene({ detail: { x: origin.cameraX + dx, y: origin.cameraY + dy, source: 'touch' } }) } },
  sceneTouchEnd(event) { if (!this.sceneDragging && event?.type !== 'touchcancel') this.lifeMapTap(event); if (this.sceneDragging) this.sceneDragUntil = Date.now() + 300; this.sceneDragging = false; this.touchOrigin = null },
  sceneTapBlocked() { return this.sceneDragging || Date.now() < this.sceneDragUntil },
  buildingStyle(building) { const map = this.mapSize; return { left: building.x * map.width + 'px', top: building.y * map.height + 'px', width: building.width * map.width + 'px', height: building.height * map.height + 'px' } },
  openBuilding(building) { if (!this.sceneTapBlocked()) this.openPanel(building.panel) },
  selectTool(id) { this.selectedTool = id; this.panel = 'toolUse' },
  useTool(target) { return this.act({ type: 'use_tool', item: this.selectedTool, ...(this.selectedToolItem.target === 'plot' ? { plot: target.id } : { job: target.id }) }) },
  plotPosition(index) { const tile = this.fieldTiles[index]; return { left: tile.x + 'px', top: tile.y + 'px', zIndex: 10 + tile.depth } },
  soilStyle(index) { const side = this.fieldTiles[index].side; return { left: -side / 2 + 'px', top: -side / 2 + 'px', width: side + 'px', height: side + 'px' } },
  groundImageStyle(index) { const side = this.fieldTiles[index].side; return { width: side * 2 + 'px', height: side + 'px', left: !plotUnlocked(index, this.displayLevel) && !this.scenePlots[index].crop ? -side + 'px' : '0px' } },
  plantSize(index) { return Math.round(Math.min(78, this.fieldTiles[index].width * (this.plotStatus(this.scenePlots[index]) !== 'growing' ? .73 : .58))) },
  cropTouchStyle(index) { const size = this.plantSize(index); return { width: size + 'px', height: size + 'px', left: -size / 2 + 'px', top: 5 - size + 'px' } },
  cropLabelStyle(index) { const p = cropLabelPosition(this.plantSize(index), this.cropFor(this.scenePlots[index].crop).sprite, !!this.artwork.sprites); return { bottom: p.bottom + 'px', left: p.left + 'px' } },
  async loadArtwork(force=false) {
   if(this.entry.offline)return
   const editionChanged=this.artworkLanguage && this.artworkLanguage!==this.gardenLanguage
   if(this.artworkLoading && !editionChanged)return
   this.clearEntryRecovery()
   if(editionChanged){this.entry.images={};this.entry.decoded={};this.entry.recoveryAttempts=0}
   const keys=Object.keys(ARTWORK_BYTES).filter(key=>editionChanged || !this.entry.images[key]?.ready || !this.artwork[key] || this.entry.failed.includes(key))
   this.artworkLanguage=this.gardenLanguage;this.entry.retrying=false
   const request=this.startEntryArtwork()
   const token=++this.entry.assetToken;this.coverEntryScene();this.entry.failed=[];this.entry.timedOut=false;this.assetIssue=false;this.artworkLoading=true;this.watchEntryTimeout()
   try {
    const result=await loadGardenArtwork(event=>this.acceptEntryArtwork(event,token), this.gardenLanguage, keys, request)
    if(token!==this.entry.assetToken)return
    for(const [key,src] of Object.entries(result.images))this.acceptEntryArtwork({key,src,progress:1,status:'ready'},token)
    for(const key of result.failed)this.failEntryImage(key,this.artwork[key],token)
   } catch {if(token===this.entry.assetToken){this.assetIssue=true;this.entry.timedOut=true}}
   finally {if(token===this.entry.assetToken){this.artworkLoading=false;this.entry.retrying=false;this.tryRevealEntry();if(this.entry.recoveryRequested)this.queueEntryRecovery()}}
  },
  entryProbeError(key,src,token) { if(token===this.entry.assetToken && this.artwork[key]===src)this.artworkError(key) },
  artworkError(key) { if(typeof key!=='string')return;this.failEntryImage(key,this.artwork[key],this.entry.assetToken);this.artwork[key]='';invalidateGardenArtwork(key, this.gardenLanguage);this.queueEntryRecovery() },
  retryImages() { this.assetRetry++;this.loadArtwork(true) },
  landRewards(range) { return (range.min === 1 ? '；初始3畦' : '') + LAND.stages.filter(stage => stage.level > 1 && stage.level >= range.min && stage.level <= range.max).map(stage => '；' + stage.level + '级新增' + (stage.total - unlockedPlots(stage.level - 1)) + '畦').join('') },
  plotLabel(plot, index) { const status = this.plotStatus(plot); if (plot.crop) return this.cropFor(plot.crop).name + (status === 'growing' ? '生长中' : status === 'stolen' ? this.visiting ? '已被偷过，不能再偷' : '已被偷过，剩' + plot.harvestLeft + '份可收获' : this.visiting ? '成熟可偷取1份，消耗20体力' : '已成熟，点击收获'); return !plotUnlocked(index, this.displayLevel) ? '第' + plotNumber(index) + '畦未解锁，' + plotUnlockLevel(index) + '级开放' : this.visiting ? '第' + plotNumber(index) + '畦空地' : '第' + plotNumber(index) + '畦空地，点击选苗' },
  tapPlot(index) { if (this.editingGarden || this.blocked || this.sceneTapBlocked()) return; if (this.visiting) return this.stealVisited(index); this.closeSeedPicker(); const plot = this.state.plots[index]; if (plot.crop) { if (this.now >= plot.readyAt) this.act({ type: 'harvest', plot: index }); else this.announce(this.cropFor(plot.crop).name + '还需' + this.clock(plot.readyAt - this.now)); return } if (!plotUnlocked(index, this.state.level)) { this.panel = 'levels'; return } if (!this.plantingReady) { this.announce('药园正在更新，稍后重新进入即可继续种植与扩地。'); return } this.selectedPlot = index; this.selectedId = this.plantableSeeds[0]?.id || 'bohe'; this.quantity = 1; this.seedPickerOpen = true },
  closeSeedPicker() { this.seedPickerOpen = false },
  openSeedBag() { this.goSeedShop(this.selectedId) },
  goSeedShop(id) { if(CROPS.find(c=>c.id===id)?.acquisition==='source'){this.closeSeedPicker();this.usageItem=null;this.previousPanel='';this.panel='shop';this.shopTab='supplies';this.shopFocusId='shop-supplies-raw_'+id;return} this.seedFilter='all';this.seedSearch=CROPS.find(crop=>crop.id===id)?.name || '';this.closeSeedPicker(); this.usageItem = null; this.previousPanel = ''; this.panel = 'shop'; this.shopTab = 'seeds'; this.shopFocusId = 'shop-seed-' + (CROPS.some(crop => crop.id === id) ? id : 'bohe') },
  async plantFromPicker(id) { if (this.blocked || !this.seedPickerOpen || this.state.plots[this.selectedPlot]?.crop || !this.plantableSeeds.some(crop => crop.id === id)) return; const target = this.selectedPlot; if (await this.act({ type: 'plant', plot: target, item: id })) this.closeSeedPicker() },
  openPanel(panel) { this.clinicReturn=false; if (this.visiting && !['energy','patients'].includes(panel)) return; if(panel==='shop'){this.seedSearch='';this.seedFilter='unlocked';this.resetShopScroll()} this.closeSeedPicker(); this.usageItem = null; this.purchaseDetailContext=null; this.previousPanel = ''; this.shopFocusId = ''; this.panel = panel; this.quantity = 1; if (panel === 'plant' || panel === 'bag') { this.selectedPlot = -1; this.selectFirstBagItem() } if (panel === 'neighbors' && this.mode === 'online' && this.state.public) this.loadNeighbors() },
  closePanel() { if(this.panel==='clinic-interior'){this.closeClinicInterior();return} if(this.panel==='pharmacy' && this.clinicReturn){this.clinicReturn=false;this.panel='clinic-interior';return} if (this.panel === 'rewards') { this.panel = 'levels'; return } if (this.panel === 'neighbors' && this.visitLoading) { this.visitToken++; this.visitLoading = false } if (['detail', 'toolUse', 'levels', 'shop'].includes(this.panel) && this.previousPanel) { this.panel = this.previousPanel; this.previousPanel = ''; if(this.panel==='shop')this.restoreShopScroll(); return } this.panel = ''; this.previousPanel = '' },
  progressionActivity(target) { if (target === 'field') { this.panel = ''; this.previousPanel = ''; this.centerScene(); return } if (['pharmacy', 'patients'].includes(target)) this.openPanel(target) },
  selectFirstBagItem() { this.selectedId = this.bagItems[0]?.id || '' },
  selectBagTab(id) { this.bagTab = id; this.selectFirstBagItem() },
  itemQuantity(id) { return (this.panel === 'plant' || this.bagTab === 'seeds' ? this.state.seeds[id] : this.state.items[id]) || 0 },
  saleMaximum(id) { return saleAvailability(this.state, id).maximum },
  openSale(id) { if (this.blocked || !this.saleMaximum(id)) return; this.saleItemId = id; this.saleQuantity = '1' },
  closeSale() { if (!this.busy) this.saleItemId = '' },
  stepSaleQuantity(direction) {
   if (this.blocked || this.saleSubmitting || !this.saleItem || this.saleStock.maximum < 1) return
   const maximum = this.saleStock.maximum
   if (!this.saleQuote.valid) {
    const value = Number(this.saleQuantity)
    this.saleQuantity = String(Math.min(maximum, Math.max(1, Number.isFinite(value) ? Math.trunc(value) : 1)))
    return
   }
   this.saleQuantity = String(Math.max(1, Math.min(maximum, this.saleQuote.count + direction)))
  },
  maximizeSaleQuantity() { if (!this.blocked && !this.saleSubmitting && this.saleItem && this.saleStock.maximum > 0) this.saleQuantity = String(this.saleStock.maximum) },
  async confirmSale() { if (this.saleSubmitting || !this.saleItem || !this.saleQuote.valid || this.blocked) return; this.saleSubmitting = true; const action = { type: 'sell', item: this.saleItemId, count: this.saleQuote.count }; try { if (await this.act(action)) this.saleItemId = '' } finally { this.saleSubmitting = false } },
  async plantSelected() { if (this.selectedPlot === -1) return this.plantAll(); const ok = await this.act({ type: 'plant', plot: this.selectedPlot, item: this.selectedId }); if (ok) this.panel = '' },
  async plantAll() { if (!this.canPlantAll) return; if (await this.act({ type: 'plant_all' })) this.panel = '' },
  harvestAll() { return this.act({ type: 'harvest_all' }) },
  showDetail(item) { this.purchaseDetailContext=null; if(this.panel==='shop')this.shopFocusId=''; this.usageSeedMode=(this.panel==='plant' || this.panel==='bag' && this.bagTab==='seeds') && item.acquisition!=='source'; if (this.panel === 'bag' || this.panel === 'plant' || this.panel === 'patients' || this.panel==='clinic-interior') { this.usageItem = item; return } this.detailItem = item; this.previousPanel = this.panel; this.panel = 'detail' },
  detailNavigate(destination) { this.purchaseDetailContext=null; this.usageItem = null;if(destination.panel==='pharmacy')this.pharmacyTab='produce'; if(destination.caseId){uni.navigateTo({url:'/pages/casebook/casebook?reading='+encodeURIComponent(destination.caseId)});return} if(destination.panel==='supplies'){this.previousPanel='';this.panel='shop';this.shopTab='supplies';this.shopFocusId=destination.itemId?'shop-supplies-'+destination.itemId:'';return} if (destination.panel === 'shop') this.goSeedShop(destination.itemId); else {this.openPanel(destination.panel);if(destination.recipeId)this.$nextTick(()=>this.$refs.pharmacy?.requestRecipe(destination.recipeId))} },
  showPurchaseDetail() {const item=this.purchaseItem;if(!item || this.busy || this.purchaseSubmitting)return;this.purchaseDetailContext={id:this.purchaseItemId,kind:this.purchaseKind,quantity:this.purchaseQuantity,owner:this.owner};this.usageSeedMode=this.purchaseKind==='seeds' && item.acquisition!=='source';this.closePurchase();this.usageItem=item},
  closeUsageDetail(){const context=this.purchaseDetailContext;this.usageItem=null;this.purchaseDetailContext=null;if(!context || context.owner!==this.owner || this.panel!=='shop')return;this.openPurchase(context.id,context.kind);if(this.purchaseItemId===context.id && this.purchaseKind===context.kind)this.purchaseQuantity=context.quantity},
  resetShopScroll(){this.shopScrollTop=0;this.shopScrollRequest=0;this.shopScrollRestoreUntil=0},
  onSheetScroll(event){if(this.panel!=='shop')return;const top=Number(event?.detail?.scrollTop);if(!Number.isFinite(top) || top<0)return;if(Date.now()<this.shopScrollRestoreUntil && Math.abs(top-this.shopScrollRequest)>2)return;this.shopScrollTop=top},
  restoreShopScroll(){const top=this.shopScrollTop;this.shopScrollRestoreUntil=Date.now()+400;this.shopScrollRequest=0;this.$nextTick(()=>{if(this.panel==='shop')this.shopScrollRequest=top})},
  tapShopTile(tile) { if(this.blocked)return; if(!tile.unlocked && !['tools','materials'].includes(tile.kind)){if(tile.kind==='supplies')this.announce(this.isGardenEnglish?'Available to buy at garden level '+tile.unlock:tile.unlock+'级解锁购买；可先查看原料介绍。');return this.showDetail(itemFor(tile.id))}; return this.openPurchase(tile.id,tile.kind) },
  openPurchase(id, kind) {
   const item = kind === 'materials' ? materialFor(id) : kind === 'tools' ? toolFor(id) : kind==='supplies' ? itemFor(id) : CROPS.find(crop => crop.id === id)
   if (!item || this.blocked || (['seeds','supplies'].includes(kind) ? !this.herbUnlocked(item) : item.unlock > this.state.level)) return
   if (!(kind === 'materials' ? this.pharmacyReady : kind==='supplies' ? this.mode==='local' || this.serverSuppliesReady : this.purchaseReady)) { this.announce('商城正在更新，稍后重新进入即可购买。'); return }
   this.purchaseKind = kind; this.purchaseItemId = id; this.purchaseQuantity = '1'
  },
  closePurchase() { if (!this.busy && !this.purchaseSubmitting) this.purchaseItemId = '' },
  stepPurchaseQuantity(direction) {
   if (this.purchaseFrozen || this.purchaseMaximum < 1) return
   const value = Number(this.purchaseQuantity)
   this.purchaseQuantity = String(Math.max(1, Math.min(this.purchaseMaximum, this.purchaseQuote.valid ? this.purchaseQuote.count + direction : Number.isFinite(value) ? Math.trunc(value) : 1)))
  },
  maximizePurchaseQuantity() { if (!this.purchaseFrozen && this.purchaseMaximum > 0) this.purchaseQuantity = String(this.purchaseMaximum) },
  slidePurchaseQuantity(event) { if (!this.purchaseFrozen && this.purchaseMaximum > 0) this.purchaseQuantity = String(Math.max(1, Math.min(this.purchaseMaximum, Math.trunc(Number(event.detail.value)) || 1))) },
  async confirmPurchase() {
   if (!this.purchaseItem || !this.purchaseQuote.valid || this.purchaseFrozen) return
   this.purchaseSubmitting = true
   const action = { type: this.purchaseKind === 'materials' ? 'buy_material' : this.purchaseKind === 'tools' ? 'buy_tool' : this.purchaseKind==='supplies' ? 'buy_supply' : 'buy', item: this.purchaseItemId, count: this.purchaseQuote.count }
   try { if (await this.act(action)) this.purchaseItemId = '' } finally { this.purchaseSubmitting = false }
  },
  async startProduction(recipe, count = this.quantity, area = null) { if (await this.act({ type: 'start_area', item: recipe.id, count, ...(area == null ? {} : { area }) })) { this.pharmacyTab = 'produce'; this.pharmacySuccess++ } },
  openPharmacyAcceleration() { this.selectedTool = 'work_token'; this.previousPanel = 'pharmacy'; this.panel = 'toolUse' },
  upgradePharmacy() { return this.act({ type: 'upgrade_pharmacy' }) },
  openFormulaSupplies(id) {this.pharmacyTab='produce';this.previousPanel='pharmacy';this.panel='shop';this.shopTab='supplies';this.shopFocusId='shop-supplies-'+id},
  openPharmacyMaterials(id) { this.pharmacyTab = 'upgrade'; this.previousPanel = 'pharmacy'; this.shopTab = 'materials'; this.shopFocusId = id ? 'shop-material-' + id : ''; this.panel = 'shop' },
  collectPharmacyJob(job) { return this.act({ type: 'collect', job }) },
  cancelPharmacyJob(job) { return this.act({ type: 'cancel_job', job }) },
  progress(job) { return jobProgress(job, this.now) },
  batchRemaining(job) { return Math.max(0, jobEnd(job) - this.now) },
  ready(job) { return jobReady(job, this.now) }, produced(job) { return this.ready(job) + job.collected }, nextUnit(job) { return nextJobUnit(job, this.now) },
  async togglePublic() { if (await this.act({ type: 'public', enabled: !this.state.public })) { this.neighbors = []; if (this.state.public) await this.loadNeighbors() } },
  dateLabel(at) { const date = new Date(at); return (date.getMonth() + 1) + '/' + date.getDate() + ' ' + String(date.getHours()).padStart(2,'0') + ':' + String(date.getMinutes()).padStart(2,'0') },
  async login(register) { this.busy = true; this.error = ''; try { await signIn(this.username.trim(), this.password, register); this.password = ''; this.panel = ''; await this.loadGame() } catch (error) { this.error = error.message } finally { this.busy = false } },
  async watchAd() {
   if (this.busy || !this.adAvailable) return
   const epoch = this.epoch, owner = this.user?.id; this.busy = true; this.error = ''
   try {
    const challenge = await request('/herb-garden/ad-challenges', { method: 'POST' })
    const completed = await watchGardenAd(this.adConfig, owner, challenge.nonce)
    if (epoch !== this.epoch || !this.visible) return
    if (!completed) { this.announce('广告未完整观看，没有消耗体力或发放奖励。'); return }
    let rewarded = false
    for (let i = 0; i < 10 && epoch === this.epoch && this.visible; i++) { const result = await request('/herb-garden/ad-status/' + challenge.nonce); if (result.rewarded) { rewarded = true; break } await new Promise(resolve => setTimeout(resolve, 1000)) }
    if (epoch !== this.epoch || !this.visible) return
    if (rewarded) { this.accept(await request('/herb-garden/state')); this.announce('完整观看已确认，获得10体力') } else this.error = '奖励还在确认中，稍后重新打开药园查看。'
   } catch (error) { if (epoch === this.epoch) this.error = error.message } finally { if (epoch === this.epoch) this.busy = false }
  },
  openSource(url) {
   // #ifdef H5
   if (typeof window !== 'undefined') { window.open(url, '_blank', 'noopener,noreferrer'); return }
   // #endif
   uni.setClipboardData({ data: url, success: () => this.announce('知识出处链接已复制') })
  },
  back() { if (this.visiting) { this.returnHome(); return } uni.switchTab({ url: this.returnToProfile ? '/pages/profile/profile' : '/pages/clinic/clinic' }) }
 }
}
</script>

<style scoped>
.manual-sound {display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 12px;margin-bottom:13px;border:1px solid #d8bf8b;border-radius:12px;background:#f5efd9;}.sound-copy {min-width:0;flex:1;}.sound-title {display:block;font-size:13px;font-weight:700;color:#705836;line-height:1.5;}.sound-description {display:block;font-size:11px;color:#938365;line-height:1.6;margin-top:3px;}.sound-switch {flex-shrink:0;}

/* Scene and field deliberately follow the reference's connected isometric farm. */
.garden-page { color: #594125; font-family: system-ui,-apple-system,"PingFang SC",sans-serif; background: #748d54; min-height: 100vh; }
.garden-page button { margin: 0; border: 0; font: inherit; line-height: 1.4; box-sizing: border-box; }
.garden-page button::after { border: 0; }
.garden-page button[disabled] { opacity: .47; }
.garden-page text { overflow-wrap: anywhere; }
.garden-world { position: relative; margin: 0 auto; overflow: hidden; background: #a4bc69; }
.garden-scene { position: absolute; left: 0; top: 0; }
.world-shade { position: absolute; left: 0; right: 0; top: 0; height: 160px; background: linear-gradient(#233b3580,transparent); pointer-events: none; }
.garden-top { position: absolute; z-index: 100; top: 0; left: 0; right: 0; display: flex; align-items: center; gap: 8px; padding: 10px 12px; padding-top: calc(8px + var(--garden-top,0px)); padding-right: calc(12px + var(--capsule-space,0px)); }
.back-button { width: 32px; height: 32px; background: #fff3d4; border: 1px solid #ad874e !important; box-shadow: 0 2px #6e542a55; border-radius: 50%; font-size: 25px !important; color: #765234; display: flex; align-items: center; justify-content: center; padding: 0; flex-shrink: 0; }
.garden-brand { flex: 1; }
.garden-title { display: block; font-family: "Songti SC","STSong",serif; font-size: 21px; font-weight: 800; color: #fff8e5; text-shadow: 0 2px 3px #46512c; white-space: nowrap; }
.garden-subtitle { display: block; font-size: 9px; color: #fff9df; margin-top: 2px; }
.garden-currencies {position:absolute;right:12px;top:calc(56px + var(--garden-top,0px));display:flex;align-items:center;gap:4px;max-width:156px;}.garden-currencies .money-pill {display:flex;align-items:center;justify-content:center;gap:4px;background:#fff3d7f2;border:1px solid #b28b51;box-shadow:0 2px #7c5a3280;border-radius:14px;padding:4px 6px;font-size:8px;line-height:16px;white-space:nowrap;margin:0;min-width:58px;box-sizing:border-box;}.garden-currencies .ingot-pill {background:#fff0c4;color:#906b27;}
.money-value {font-size:12px;font-weight:800;font-variant-numeric:tabular-nums;line-height:16px;}.money-label {font-size:8px;line-height:16px;}
.mini-surface .garden-currencies {top:calc(54px + var(--garden-top,0px));}
.left-hud { position: absolute; z-index: 100; top: calc(63px + var(--garden-top,0px)); left: 12px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.level-entry { display: flex; align-items: center; gap: 5px; min-height: 48px; padding: 4px 8px 4px 2px; box-sizing: border-box; border: 1px solid #ac9256 !important; border-radius: 12px; background: #fff2d8f2; box-shadow: inset 0 0 0 1px #fff9e3,0 2px #8b693b66; }.home-tier-copy { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }.home-tier-name { font-family: "Songti SC","STSong",serif; font-size: 14px; line-height: 1.2; color: #65723e; font-weight: 800; }.home-tier-caption { font-size: 9px; color: #8b7145; }.level-entry.growing { border-color: #9b9d58 !important; }.level-entry.estate { border-color: #b89743 !important; box-shadow: inset 0 0 0 1px #f7e7b0,0 2px #8b693b66; }.level-entry.estate .home-tier-name { color: #876429; }.level-entry.paradise { border-color: #a3752a !important; box-shadow: inset 0 0 0 2px #f3d78c,0 2px #8b693b66; }.level-entry.paradise .home-tier-name { color: #9a6a25; }
.level-number { font-family: Georgia,serif; font-size: 16px; line-height: 1; color: #8a6335; }
.level-unit { font-size: 9px; }
.energy-entry { display: flex; gap: 7px; align-items: center; padding: 2px 7px; border: 1px solid #b08a52 !important; border-radius: 15px; color: #825e32; background: #ffedcfe8; font-size: 9px !important; font-weight: 700; }
.energy-plus { font-size: 14px; }
.right-hud { position: absolute; z-index: 100; top: calc(91px + var(--garden-top,0px)); right: 10px; display: flex; flex-direction: column; gap: 7px; }
.right-hud button { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 49px; min-height: 54px; padding: 2px; border: 1px solid #bd9655 !important; border-radius: 10px; background: #fff2d6f5; box-shadow: inset 0 0 0 2px #fff8e680,0 2px #82613580; font-size: 9px; font-weight: 700; color: #77542d; }
.plot-slot { position: absolute; width: 0; height: 0; overflow: visible; }
.land-tile { position: absolute; padding: 0; border: 0 !important; border-radius: 7px 10px 8px 9px; background: #9b6d3f; transform: matrix(1,.5,-1,.5,0,0); overflow: hidden; box-shadow: 0 1px 1px #684e2f44; }
.soil-image { position: absolute; top: 0; display: block; max-width: none; pointer-events: none; }
.locked .land-tile { background: #93914e; opacity: .88; box-shadow: none; }
.crop-scenery { position: absolute; left: 0; bottom: -5px; transform: translateX(-50%); pointer-events: none; filter: drop-shadow(0 3px 1px #3f522f44); }
.crop-touch { position: absolute; background: transparent; padding: 0; border-radius: 50%; }
.harvest-bubble { position: absolute; left: 0; transform: translateX(-50%); padding: 3px 6px; color: #715329; border: 1px solid #a68546 !important; background: #fff3b9; box-shadow: 0 2px #8b6c3433; border-radius: 7px; font-size: 10px !important; font-weight: 700 !important; white-space: nowrap; overflow: visible; }
.harvest-bubble::before { content: ''; position: absolute; bottom: -5px; left: calc(50% - 4px); border: 4px solid transparent; border-top-color: #fff3b9; border-bottom: 0; }
.growth-clock { position: absolute; left: 0; transform: translateX(-50%); font-size: 10px; line-height: 16px; color: #fff; text-shadow: 0 1px 2px #31431e,0 0 4px #31431e; font-variant-numeric: tabular-nums; white-space: nowrap; pointer-events: none; }
.plant-mark { position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; padding: 0; font-size: 28px !important; font-weight: 400; line-height: 44px !important; color: #fff0c4; background: transparent; border: 0 !important; border-radius: 0; text-shadow: 0 1px 3px #684628; }
.lock-level { position: absolute; left: -19px; top: -12px; width: 38px; height: 24px; padding: 0; font-size: 9px !important; background: transparent; border-radius: 0; color: #fff4d6; text-shadow: 0 1px 3px #4d5129; }
.garden-message { position: absolute; z-index: 100; bottom: calc(85px + var(--garden-bottom,0px)); left: 12px; right: 12px; display: flex; justify-content: center; pointer-events: none; }.scene-notice { display: inline-flex; align-items: center; gap: 4px; max-width: 90%; padding: 6px 10px; box-sizing: border-box; border: 1px solid #baa06a; border-radius: 16px; background: #fff6dde8; color: #785730; font-size: 10px; line-height: 1.5; box-shadow: 0 2px 5px #785b2222; pointer-events: auto; }.notice-copy { min-width: 0; }.notice-retry { padding: 4px 5px; color: #785730; background: transparent; font-size: 10px !important; }

.garden-footer { position: absolute; z-index: 100; bottom: calc(12px + var(--garden-bottom,0px)); right: 10px; display: flex; gap: 7px; }
.garden-footer button { position: relative; width: 63px; height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 3px 0; font-size: 10px; font-weight: 700; background: #fff1cdf5; border: 1px solid #ae884c !important; box-shadow: inset 0 0 0 2px #fff8e6aa,0 3px #95723e; border-radius: 12px; color: #77542d; }
.badge { position: absolute; top: -4px; right: -4px; min-width: 15px; height: 15px; padding: 0 3px; border-radius: 12px; background: #b7663e; color: #fff8e9; font: 10px/15px system-ui; text-align: center; }
.game-error { position: fixed; z-index: 500; left: 12px; right: 12px; top: calc(70px + var(--garden-top,0px)); padding: 10px 12px; color: #8e4637; border: 1px solid #cda78b; background: #fff4e6; border-radius: 10px; font-size: 12px; box-shadow: 0 6px 18px #523b2b33; }
.game-error button { color: #436e53; background: transparent; padding: 5px; margin-top: 5px; font-size: 12px; }
.garden-overlay { position: fixed; z-index: 140; inset: 0; display: flex; align-items: center; justify-content: center; padding: calc(20px + var(--garden-top, env(safe-area-inset-top))) 12px calc(20px + env(safe-area-inset-bottom)); box-sizing: border-box; background: #263627a6; }.garden-sheet { display: flex; flex-direction: column; width: 100%; max-width: 520px; max-height: 87vh; border: 3px solid #caa45c; border-radius: 23px; box-shadow: inset 0 0 0 2px #fff8df, 0 12px 50px #1d2b2677; background: #fff6dc; overflow: hidden; }.sheet-heading { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 12px; border-bottom: 1px solid #d9c393; background: #fff0c9; }.sheet-kicker { display: block; font-size: 9px; letter-spacing: 4px; color: #a18552; margin-bottom: 2px; }.sheet-title { display: block; font-family: "Songti SC","STSong",serif; font-weight: 800; font-size: 23px; letter-spacing: 1px; }.sheet-close { display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; border: 1px solid #a87b42 !important; border-radius: 50%; background: #b58a4a; box-shadow: inset 0 0 0 2px #e5c78b; color: #fff9e6; font-size: 25px !important; padding: 0; }.sheet-scroll { min-height: 0; flex: 1; max-height: calc(87vh - 78px); width: 100%; box-sizing: border-box; }.sheet-content { width: 100%; box-sizing: border-box; padding: 13px 14px 18px; }.panel-tabs { display: flex; gap: 7px; margin-bottom: 13px; }.panel-tabs button { flex: 1; min-width: 0; padding: 8px 3px; font-size: 12px; border: 1px solid #d2b77b !important; border-radius: 8px; background: #ead7ae; color: #866438; }.panel-tabs button.active { background: #edf1d8; border-color: #7f9b5c !important; color: #496b3d; font-weight: 800; box-shadow: inset 0 -2px #b3c38a; }.panel-intro { display: block; font-size: 12px; line-height: 1.65; margin: 0 0 13px; color: #89714e; }.selected-item { display: flex; align-items: center; gap: 10px; padding: 10px; background: #fffbee; border: 1px solid #d5be86; border-radius: 13px; margin-bottom: 12px; }.selected-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 5px; font-size: 10px; color: #95784f; }.item-name { display: block; font-size: 16px; color: #704e2e; font-weight: 750; line-height: 1.4; }.inventory-grid { display: grid; grid-template-columns: repeat(5,minmax(0,1fr)); gap: 6px; padding-bottom: 5px; }.inventory-cell { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 4px; min-width: 0; min-height: 76px; padding: 5px 1px; background: #efdfb9; border-radius: 8px; border: 1px solid transparent !important; color: #836841; }.inventory-cell.chosen { border-color: #8b9b58 !important; background: #fff9df; box-shadow: inset 0 0 0 1px #c3c88f; }.inventory-count { position: absolute; right: 3px; top: 36px; background: #fff3d6e8; border-radius: 4px; padding: 0 2px; font-size: 9px; font-weight: 700; }.inventory-name { max-width: 100%; font-size: 10px; line-height: 1.25; text-align: center; }.inventory-body { display: flex; flex-direction: column; min-height: 0; padding: 10px 12px; box-sizing: border-box; }.inventory-tabs { flex-shrink: 0; gap: 5px; margin-bottom: 8px; }.inventory-tabs button { min-height: 34px; padding: 6px 2px; font-size: 11px; }.inventory-selection { flex-shrink: 0; padding: 8px; background: #fffbee; border: 1px solid #d5be86; border-radius: 11px; margin-bottom: 10px; }.inventory-summary { display: flex; align-items: center; gap: 8px; }.inventory-summary .item-name { font-size: 14px; }.inventory-summary .selected-copy { gap: 2px; }.inventory-actions { display: flex; justify-content: flex-end; gap: 7px; margin-top: 6px; }.inventory-actions button { min-height: 32px; min-width: 66px; padding: 4px 10px; font-size: 11px !important; }.inventory-scroll { flex: 1; height: 0; min-height: 90px; }.inventory-footer { flex-shrink: 0; padding-top: 10px; text-align: center; }.inventory-footer button { width: 62%; margin: 0 auto !important; }.inventory-footer text { display: block; margin-top: 5px; color: #99815b; font-size: 10px; }.usage-overlay { z-index: 145; }.usage-dialog { padding: 14px; }.usage-scroll { display: block; }.purchase-slider { margin: 14px 4px 0; }.shop-card.focused { border-color: #829a53; box-shadow: inset 0 0 0 1px #b6c88a; }
.unavailable { opacity: .53; }.item-controls { margin-bottom: 13px; margin-top: 0; padding-top: 12px; border-top: 1px solid #dcc99a; }.quantity-row { display: flex; align-items: center; gap: 7px; margin: 4px 0 11px; font-size: 12px; }.quantity-row>text { margin-right: auto; color: #927448; }.quantity-row button { background: #eeddb7; border: 1px solid #d4ba80 !important; min-width: 35px; min-height: 32px; padding: 5px 8px; border-radius: 6px; font-size: 12px; color: #8b6b3f; }.quantity-row button.active { color: #4e703b; border-color: #92aa69 !important; background: #edf2d9; }.button-row { display: flex; gap: 7px; }.button-row>button { flex: 1; min-width: 0; }.primary,.secondary,.minor { display: flex; align-items: center; justify-content: center; min-height: 39px; padding: 8px 10px; border-radius: 9px; font-size: 13px !important; text-align: center; }.primary { color: #fffbe9; background: #759354; border: 1px solid #54733d !important; box-shadow: inset 0 1px #b0c889,0 2px #5a733f44; font-weight: 700 !important; }.secondary { color: #805735; background: #efca8c; border: 1px solid #c39a5c !important; box-shadow: inset 0 1px #fff1c9; }.minor { color: #6f8560; background: #f8f7e4; border: 1px solid #bcbd94 !important; }.small-button { min-height: 33px; padding: 5px 11px; font-size: 12px !important; flex-shrink: 0; }.text-link { color: #4f7d68; background: transparent; font-size: 12px !important; padding: 6px 3px; }.full-width { width: 100%; margin-top: 9px !important; }.footnote { display: block; font-size: 10px; color: #9c8767; line-height: 1.65; margin-top: 10px; }.muted { display: block; color: #a18a64; font-size: 11px; line-height: 1.55; }.shortage { color: #b36b47 !important; }.recipe-card,.job-card,.patient-card,.neighbor-card,.tier-card { background: #fffbee; border: 1px solid #d8bd85; border-radius: 13px; padding: 11px; margin-bottom: 11px; }.recipe-head { display: flex; align-items: center; gap: 8px; }.recipe-head>view:nth-child(2) { min-width: 0; flex: 1; }.recipe-head .text-link { margin-left: auto; flex-shrink: 0; }.ingredients { display: flex; flex-wrap: wrap; gap: 4px 9px; font-size: 11px; margin: 8px 0; color: #6e8258; }.recipe-bottom { display: flex; gap: 8px; align-items: center; justify-content: space-between; font-size: 10px; color: #a0865e; }.job-copy { display: flex; flex-direction: column; gap: 3px; font-size: 12px; }.job-progress { height: 8px; border-radius: 8px; overflow: hidden; background: #d8c7a3; margin: 10px 0; }.job-progress>view { height: 100%; border-radius: 8px; background: #86a95e; transition: width .85s linear; }.job-progress-meta { display: flex; justify-content: space-between; gap: 8px; margin: -3px 0 10px; color: #7d8757; font-size: 10px; line-height: 1.5; }.workstation-summary { display: flex; justify-content: space-between; gap: 8px; padding: 8px 10px; margin-bottom: 10px; background: #f0e8cd; border-radius: 8px; color: #7a704b; font-size: 11px; }.workstation-summary>text:last-child { color: #66804c; }.workstation-note { display: block; margin: -3px 0 11px; color: #9a825d; font-size: 10px; line-height: 1.6; }.job-card>button { width: 100%; }.patient-heading { display: flex; align-items: center; gap: 10px; }.patient-heading>image { width: 48px; height: 48px; border-radius: 50%; background: #e7e7c5; border: 1px solid #c4ad7b; }.patient-dialogue { display: block; font-size: 12px; line-height: 1.7; padding: 10px 0; color: #8b7452; }.order-item { display: flex; align-items: center; gap: 8px; background: #f6edda; border-radius: 9px; padding: 7px; }.order-item>view:nth-child(2) { display: flex; flex-direction: column; flex: 1; font-size: 12px; gap: 4px; }.order-rewards { display: flex; flex-wrap: wrap; gap: 7px; padding: 11px 0 0; font-size: 11px; color: #a08350; }.bonus { color: #759347; font-weight: 700; }.empty-state { display: flex; align-items: center; flex-direction: column; gap: 12px; padding: 20px 8px; text-align: center; font-size: 13px; line-height: 1.7; color: #8c7757; }.empty-state .primary { width: 100%; }.refresh-neighbors { display: block; margin-left: auto !important; }.neighbor-title { display: flex; justify-content: space-between; font-size: 14px; font-weight: 700; margin-bottom: 10px; }.neighbor-crop { display: flex; align-items: center; gap: 7px; padding: 8px 0; border-top: 1px solid #eadcc0; }.neighbor-crop>view:nth-child(2) { flex: 1; font-size: 12px; }.visit-log { display: flex; gap: 10px; padding: 12px 0; border-bottom: 1px solid #dfcca3; font-size: 12px; }.visit-log>text { flex-shrink: 0; color: #b4784b; }.visit-log>view { display: flex; flex-direction: column; gap: 5px; }.level-summary { display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 9px 0 18px; color: #9b845a; font-size: 12px; }.tier-name { font-family: "Songti SC",serif; font-size: 22px; font-weight: 750; color: #6c7141; }.reward-card { display: flex; flex-direction: column; gap: 9px; padding: 14px; margin-bottom: 12px; border: 1px solid #d4b977; border-radius: 13px; color: #8a713f; background: #fffbed; font-size: 13px; }.section-title { display: block; font-size: 15px; font-weight: 750; color: #805c31; }.upgrade-requirements { display: flex; justify-content: space-around; padding: 6px; color: #7e8c50; font-size: 12px; }.unlock-row { display: flex; align-items: center; gap: 8px; font-size: 12px; margin: 7px 0; }.energy-total { display: flex; justify-content: center; align-items: baseline; gap: 7px; padding: 12px 0 22px; color: #819354; font-size: 16px; }.energy-total>text:first-child { font-family: Georgia,serif; font-size: 47px; font-weight: 700; }.ad-card { padding: 14px; border: 1px solid #d6b779; border-radius: 13px; background: #fffaeb; display: flex; flex-direction: column; gap: 8px; font-size: 13px; }.atlas-search,.account-input { display: block; box-sizing: border-box; width: 100%; background: #fffbef; border: 1px solid #d7c194; border-radius: 9px; min-height: 40px; padding: 9px 11px; font-size: 13px; margin-bottom: 13px; }.atlas-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 9px; }.atlas-entry { display: flex; flex-direction: column; align-items: center; padding: 10px 5px; gap: 5px; background: #f9edd4; border: 1px solid #d6bf8b !important; border-radius: 12px; font-size: 10px !important; color: #8e7752; }.detail-hero { display: flex; gap: 12px; align-items: center; padding: 3px 0 14px; }.detail-hero>view:last-child { display: flex; flex-direction: column; gap: 7px; font-size: 12px; }.detail-name { font-family: "Songti SC",serif; font-size: 25px; font-weight: 800; }.detail-section { border-top: 1px solid #dfcca4; margin-top: 12px; padding-top: 13px; font-size: 13px; line-height: 1.8; }.detail-section>.section-title { margin-bottom: 7px; }.detail-section>text { display: block; }.pattern-label { color: #71834d; font-size: 12px; margin-bottom: 6px; }.process-steps { display: flex; flex-direction: column; gap: 8px; }.process-steps>view { display: flex; align-items: center; gap: 9px; padding: 7px 9px; background: #f0e9cf; border-radius: 8px; font-size: 12px; }.step-number { display: inline-flex; flex-shrink: 0; align-items: center; justify-content: center; width: 23px; height: 23px; border-radius: 50%; background: #dce4c0; color: #6b814c; font-size: 12px; }.ingredient-detail { display: flex; gap: 8px; align-items: center; margin: 5px 0; font-size: 12px; }.source-button { margin-top: 15px !important; padding: 9px; width: 100%; border: 1px solid #b9b98e !important; border-radius: 8px; background: #f3f1dc; color: #68866b; font-size: 12px !important; }.manual-step { padding: 13px; border: 1px solid #d8bf8b; background: #fffbed; border-radius: 13px; margin-bottom: 13px; text-align: center; }.manual-heading { display: flex; align-items: center; gap: 8px; text-align: left; }.manual-step>.garden-sprite { margin: 10px auto; }.manual-step>text { display: block; text-align: left; font-size: 12px; line-height: 1.8; color: #8c7655; }
.scene-viewport { position: absolute; inset: 0; overflow: hidden; touch-action: none; }
/* #ifndef MP-WEIXIN */
/* A camera layer must not acquire a second scroll offset on focus/resize. */
.scene-viewport { overflow: clip; }
/* #endif */
.scene-map { position: absolute; left: 0; top: 0; overflow: visible; }
.garden-scene { pointer-events: none; }
.building-hitbox { position: absolute; z-index: 20; padding: 0; overflow: visible; background: transparent; border-radius: 22px; }
.building-skin-placement { position: absolute; z-index: 8; pointer-events: none; }
.building-ready-dot { position: absolute; right: 8%; top: 70%; width: 8px; height: 8px; border-radius: 50%; background: #c8563d; }
.field-home-icon { font-size: 27px; line-height: 32px; font-weight: 400; }
.harvest-dot { position: absolute; right: 6px; top: 6px; width: 8px; height: 8px; padding: 0; box-sizing: border-box; border: 1px solid #fff2d8; border-radius: 50%; background: #c64e3c; pointer-events: none; }
.shop-balance { display: flex; align-items: center; justify-content: space-between; margin: 3px 0 12px; color: #7e6039; font-size: 14px; font-weight: 700; }
.shop-balance>text { color: #9d845d; font-size: 10px; font-weight: 400; }
.shop-card { display: flex; align-items: center; gap: 8px; padding: 12px 8px; border: 1px solid #d5be86; border-radius: 12px; margin-bottom: 10px; background: #fffbee; }
.shop-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; color: #92774f; font-size: 10px; line-height: 1.5; }
.shop-copy .item-name { font-size: 14px; }
.shop-copy .text-link { align-self: flex-start; padding: 1px 0; font-size: 10px !important; }
.shop-card>.small-button { padding: 5px 7px; font-size: 11px !important; min-width: 65px; }
.tool-icon { display: flex; align-items: center; justify-content: center; flex: 0 0 42px; width: 42px; height: 46px; color: #68804a; background: #e7e7c6; border: 1px solid #afab72; border-radius: 12px 12px 8px 8px; box-shadow: inset 0 0 0 3px #f8f2d8; font-family: "Songti SC",serif; font-size: 23px; font-weight: 700; }
.tool-target { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 0; border-bottom: 1px solid #e2d0a9; font-size: 12px; }
/* Short-lived controls sit by the plot or transaction that needs them. */
.seed-picker-dismiss { position: absolute; inset: 0; z-index: 120; background: transparent; }
.seed-popover { position: absolute; z-index: 130; padding: 8px; box-sizing: border-box; border: 1px solid #b29350; border-radius: 12px; color: #6e542f; background: #fff7dffb; box-shadow: 0 5px 20px #35452355; }
.seed-popover-heading { height: 32px; display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 700; }
.seed-popover-heading button { width: 30px; height: 30px; padding: 0; color: #886b41; background: transparent; font-size: 22px; }
.seed-options { width: 100%; }
.seed-option { width: 100%; height: 52px; display: flex; gap: 7px; align-items: center; padding: 4px; border-top: 1px solid #e6d6ae !important; border-radius: 0; color: #8a734e; background: transparent; text-align: left; }
.seed-option-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; font-size: 10px; }
.seed-option-name { color: #566c3b; font-size: 13px; font-weight: 750; }
.seed-option-action { color: #668248; font-size: 12px; }
.seed-restock { width: 100%; height: 36px; padding: 5px 0; background: transparent; color: #8c6c3c; font-size: 11px; }
.seed-empty { height: 52px; display: flex; align-items: center; justify-content: center; font-size: 12px; color: #967c51; }
.seed-popover-tail { position: absolute; bottom: -7px; width: 12px; height: 12px; transform: translateX(-50%) rotate(45deg); border-right: 1px solid #b29350; border-bottom: 1px solid #b29350; background: #fff7df; }
.seed-popover.below .seed-popover-tail { top: -7px; bottom: auto; transform: translateX(-50%) rotate(225deg); }
.sale-overlay { position: fixed; z-index: 150; inset: 0; display: flex; align-items: center; justify-content: center; box-sizing: border-box; padding-left: 24px; padding-right: 24px; background: #263627ad; }
.sale-dialog { width: 100%; max-width: 360px; box-sizing: border-box; padding: 18px; border: 2px solid #c5a263; border-radius: 18px; color: #755635; background: #fff7e1; box-shadow: 0 12px 40px #23302166; }
.sale-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; font-size: 18px; font-weight: 750; }
.sale-heading button { width: 30px; height: 30px; flex-shrink: 0; padding: 0; font-size: 24px; color: #8b7046; background: transparent; }
.sale-stock { display: block; margin-bottom: 8px; color: #96805a; font-size: 12px; line-height: 1.5; }
.sale-input-label { display: flex; justify-content: space-between; gap: 8px; margin: 16px 0 7px; font-size: 13px; }
.sale-input-label>text:last-child { color: #97805b; font-size: 11px; }
.sale-quantity-controls { display: flex; align-items: center; gap: 6px; }
.sale-input { display: block; flex: 1; min-width: 0; box-sizing: border-box; width: 0; height: 44px; min-height: 44px; padding: 0 4px; border: 1px solid #bfa165; border-radius: 8px; background: #fffdf5; color: #594125; font-size: 18px; text-align: center; }
.sale-step,.sale-max { display: flex; align-items: center; justify-content: center; flex-shrink: 0; height: 44px; padding: 0; border: 1px solid #c5aa72 !important; border-radius: 8px; background: #f0e0b9; color: #755635; }
.sale-step { width: 40px; }
.sale-step-symbol { position: relative; width: 14px; height: 14px; pointer-events: none; }
.sale-step-symbol::before { content: ''; position: absolute; left: 0; top: 6px; width: 14px; height: 2px; border-radius: 1px; background: currentColor; }
.sale-step-symbol.plus::after { content: ''; position: absolute; top: 0; left: 6px; width: 2px; height: 14px; border-radius: 1px; background: currentColor; }
.sale-max { width: 48px; color: #5e783e; background: #e8edcf; border-color: #9eae6c !important; font-size: 12px !important; font-weight: 700 !important; white-space: nowrap; }
.sale-validation { display: block; margin-top: 6px; color: #a75d43; font-size: 12px; }
.sale-total { display: flex; justify-content: space-between; padding: 16px 0; font-size: 13px; }
.sale-total>text:last-child { color: #5c7d43; font-weight: 750; font-size: 17px; }
@media (max-width: 350px) { .garden-top { padding-left: 8px; padding-right: calc(8px + var(--capsule-space, 0px)); gap: 6px; }.garden-title { font-size: 20px; }.money-pill { padding: 4px 7px; }.left-hud { left: 8px; }.right-hud { right: 7px; }.inventory-grid { gap: 5px; }.inventory-cell { min-height: 68px; }.inventory-count { top: 29px; }.inventory-body { padding: 9px; }.inventory-name { font-size: 10px; }.sheet-content { padding: 11px; }.button-row { gap: 5px; }.button-row button { font-size: 11px !important; padding: 7px 5px; }.garden-footer { gap: 5px; right: 8px; }.garden-footer button { width: 60px; }.recipe-bottom { align-items: flex-start; flex-wrap: wrap; }.recipe-bottom>button { margin-left: auto; } }
@media (max-height: 650px) and (min-width: 650px) { .right-hud { flex-direction: row; gap: 5px; }.right-hud button { width: 47px; min-height: 51px; } }
.visitor-nameplate { position: absolute; z-index: 95; top: calc(106px + var(--garden-top,0px)); left: 50%; transform: translateX(-50%); max-width: 75%; padding: 7px 18px; display: flex; flex-direction: column; align-items: center; gap: 3px; border-radius: 9px; background: #445c3296; color: #fff6d6; font-size: 15px; font-family: "Songti SC",serif; text-shadow: 0 1px #354525; white-space: nowrap; }.visitor-nameplate>text:first-child { overflow: hidden; text-overflow: ellipsis; max-width: 100%; }.visitor-nameplate>text:last-child { font-size: 10px; opacity: .9; }.garden-footer.visitor-footer { left: 12px; right: 12px; justify-content: space-between; }.garden-footer.visitor-footer button { width: 70px; height: 70px; }.crop-scenery.stolen { opacity: .83; }.visitor-bubble { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; padding: 3px; background: #ffe3a0; }.visitor-crop-tag { position: absolute; top: -17px; left: 50%; transform: translateX(-50%); font-size: 10px; color: #fff5cb; text-shadow: 0 1px 2px #675128; white-space: nowrap; }.visitor-status-dot { position: absolute; bottom: -9px; left: calc(50% - 5px); width: 8px; height: 8px; border-radius: 50%; border: 2px solid #fff6d5; background: #9ec468; }.stolen-bubble { background: #dcaa75; border-color: #a97950 !important; color: #694a31; }.stolen-bubble::before { border-top-color: #dcaa75; }.stolen-bubble .visitor-status-dot { background: #b46a4e; }.stolen-bubble .visitor-crop-tag { color: #ffe4c3; }.neighbor-entry { display: flex; align-items: center; gap: 9px; min-height: 78px; padding: 10px; }.neighbor-entry-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; color: #8e7654; font-size: 11px; }.neighbor-entry-copy .item-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; }.neighbor-availability { color: #6c894b; }.neighbor-availability.exhausted { color: #a08b66; }.neighbor-update { margin: 10px 0 0; }
.garden-page .stolen-bubble[disabled] { opacity: 1 !important; color: #79472e !important; background: #e2ad71 !important; }.stolen-bubble .visitor-crop-tag { color: #993f27; text-shadow: 0 1px 1px #fff0cc; }
.purchase-material-summary { display: flex; align-items: center; gap: 10px; margin: 7px 0; }.purchase-material-summary>view { min-width: 0; flex: 1; }.purchase-material-summary .garden-material { flex: none; }
.heading-actions { display: flex; flex-shrink: 0; align-items: center; gap: 9px; }.orders-heading .refresh-orders { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; height: 34px; min-height: 34px; min-width: 76px; padding: 0 9px; border: 1px solid #c6b17b !important; border-radius: 8px; background: #f5e5ba; color: #7b653a; font-size: 11px !important; line-height: 1.2; text-align: center; white-space: nowrap; }.refresh-orders>text { display: block; line-height: 1.2; }.orders-heading .refresh-orders-pressed { background: #ecdbac; box-shadow: inset 0 1px 3px #8f713322; }.refresh-orders[disabled] { opacity: .5; }.orders-heading>view:first-child { min-width: 0; }.orders-heading .sheet-title { font-size: 22px; }
@media(max-width:350px) { .orders-heading { padding-left: 12px; padding-right: 12px; }.orders-heading .sheet-title { font-size: 20px; letter-spacing: 0; }.heading-actions { gap: 6px; }.orders-heading .refresh-orders { min-width: 70px; padding: 0 7px; } }

.garden-page .placed-decoration {position:absolute;padding:0;margin:0;background:transparent;border:0;line-height:1;overflow:visible;box-shadow:none;}.placed-decoration::after {border:0;}.garden-page .placed-decoration.editable {filter:drop-shadow(0 2px 1px #2e52244d);}.garden-page .draft-decoration {z-index:250!important;filter:drop-shadow(0 1px 4px #fff9ad);}.placement-grid {position:absolute;inset:0;pointer-events:none;z-index:8;}.placement-cell {position:absolute;box-sizing:border-box;transform:translate(-50%,-50%) scaleY(.5) rotate(45deg);border:1px dashed #777d4c80;background:#f5f3c812;}.draft-cell {border:2px solid #489b49;background:#80e67680;}.draft-cell.invalid {border-color:#ca5952;background:#e48c7280;}.garden-page .pond-flower-badge {position:absolute;z-index:310;width:44px;min-height:51px;padding:2px 4px 4px;margin:0;transform:translate(-50%,-50%);background:#fff5ce;border:2px solid #d5b267;border-radius:25px;color:#947642;line-height:1;font-size:12px;box-shadow:0 3px 0 #9a7c4655;overflow:visible;}.pond-flower-badge image {display:block;width:31px;height:31px;}.pond-flower-badge text {display:block;text-align:center;}.pond-flower-badge .pond-gift-label {position:absolute;top:55px;left:50%;transform:translateX(-50%);padding:4px 6px;background:#fff4d2dd;border-radius:7px;color:#a96873;white-space:nowrap;font-size:10px;}.garden-page .garden-visibility {position:absolute;left:16px;z-index:42;display:flex;align-items:center;justify-content:center;background:#edc66e;border:2px solid #f9dfa0;color:#fff9df;border-radius:50%;height:37px;width:37px;line-height:1;margin:0;padding:0;box-shadow:0 2px 0 #b48a4355;}.garden-page .pond-fallback {position:absolute;right:13px;z-index:41;display:flex;gap:5px;align-items:center;border-radius:21px;background:#fff1d2dd;color:#9e6e67;border:1px solid #cfad69;margin:0;padding:5px 10px;font-size:11px;line-height:25px;}.pond-fallback image {width:27px;height:27px;}.editing-caption {position:absolute;left:0;width:100%;pointer-events:none;z-index:43;text-align:center;color:#fffbe8;text-shadow:0 2px 3px #574c2f;display:flex;flex-direction:column;gap:5px;}.editing-caption>text:first-child {font-size:20px;}.editing-caption>text:last-child {font-size:11px;}.decoration-toolbar {position:absolute;z-index:57;display:flex;gap:5px;align-items:center;}.garden-page .decoration-toolbar button {height:40px;width:40px;padding:0;margin:0;border:2px solid #f6d88a;border-radius:10px;color:#fff9db;background:#e5b550;box-shadow:0 2px 0 #a47a3d;display:flex;align-items:center;justify-content:center;flex-direction:column;line-height:1;}.decoration-toolbar button text {font-size:8px;}.garden-page .decoration-toolbar button[disabled] {opacity:.42;}.decoration-toolbar button::after,.garden-visibility::after,.pond-flower-badge::after {border:0;}
.guide-replay { margin-bottom: 13px !important; }
.sound-previews{display:flex;gap:8px;margin-bottom:13px}.sound-previews button{flex:1;min-width:0;padding:9px 6px;font-size:13px;line-height:1.35;white-space:normal}

.orders-heading .clinic-enter,.orders-heading .refresh-orders{display:flex;align-items:center;justify-content:center;box-sizing:border-box;height:44px;min-height:44px;padding:0 8px!important;line-height:1.2!important;}
.orders-heading .order-button-label{display:block;margin:0;padding:0;width:100%;line-height:1.2;text-align:center;white-space:nowrap;}
.orders-heading .sheet-title-row{display:block}.orders-heading .heading-actions{align-self:center;}
@media(max-width:350px){.orders-heading .heading-actions{gap:5px}.orders-heading .refresh-orders{min-width:66px}.orders-heading .clinic-enter{min-width:44px;padding:0 5px!important}.garden-en .orders-heading .sheet-title{font-size:15px}}
</style>

<style scoped>
.game-surface {position:relative;min-height:100vh;opacity:0;pointer-events:none;}.game-surface.game-surface-ready {opacity:1;visibility:visible;pointer-events:auto;}.entry-cover {position:fixed;top:0;right:0;bottom:0;left:0;z-index:10000;display:flex;align-items:center;justify-content:center;background:#f5e9bf;visibility:visible;pointer-events:auto;}.entry-cover.entry-cover-ready {display:none;visibility:hidden;pointer-events:none;}.entry-boot {width:75%;max-width:280px;text-align:center;color:#725936;font-size:14px;}.entry-boot text {display:block;margin:18px 0;}.entry-boot .entry-boot-title {font-size:30px;font-weight:750;letter-spacing:4px;}.entry-boot-progress {height:11px;border:1px solid #cbb77f;border-radius:9px;background:#e4d8b2;}.asset-preload {position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none;}.asset-probe {position:absolute;width:1px;height:1px;}.decoration-layer {position:absolute;top:0;right:0;bottom:0;left:0;z-index:9;pointer-events:none;}.decoration-layer .placed-decoration,.decoration-layer .pond-flower-badge {pointer-events:auto;}
</style>

<style scoped>
.garden-en {font-family:Arial,Helvetica,sans-serif;}
.garden-en .garden-title {font-family:Georgia,serif;font-size:22px;letter-spacing:0;}
.garden-en .garden-subtitle {font-size:9px;max-width:220px;line-height:1.4;}
.garden-en .home-tier-copy {min-width:0;}
.garden-en .home-tier-name {font-family:Georgia,serif;font-size:13px;max-width:102px;white-space:normal;}
.garden-en .home-tier-caption {font-size:8px;line-height:1.35;}
.garden-en .right-hud button {font-size:10px;line-height:1.2;}
.garden-en .right-hud button>text {max-width:54px;white-space:normal;}
.garden-en .garden-footer button {font-size:10px;line-height:1.15;}
.garden-en .garden-footer button>text {max-width:58px;white-space:normal;}
.garden-en .sheet-heading>view:first-child {min-width:0;flex:1;}
.garden-en .sheet-title {font-family:Georgia,serif;font-size:21px;letter-spacing:0;line-height:1.2;}
.garden-en .orders-heading .sheet-title {font-size:20px;}
.garden-en .orders-heading .refresh-orders {white-space:normal;min-width:66px;max-width:76px;font-size:10px!important;}
.garden-en .item-name {font-size:14px;line-height:1.3;overflow-wrap:break-word;}
.garden-en .seed-option-name {font-size:12px;line-height:1.3;}
.garden-en .seed-option-copy>text:last-child {font-size:10px;line-height:1.3;}
.garden-en .seed-option-action {font-size:10px;}
.garden-en .panel-tabs button {font-size:11px!important;line-height:1.25;white-space:normal;min-height:34px;}
.garden-en .primary,.garden-en .secondary,.garden-en .minor {line-height:1.35;white-space:normal;}
.garden-en .editing-caption>text:first-child {font-size:22px;}
.garden-en .editing-caption>text:last-child {max-width:310px;line-height:1.4;font-size:11px;white-space:normal;}
.garden-en .entry-boot .entry-boot-title {font-family:Georgia,serif;letter-spacing:1px;}
</style>

<style scoped>
.garden-owner{display:flex;align-items:center;gap:6px;min-height:44px;max-width:156px;padding:3px 6px;border:1px solid #b5ad79;border-radius:14px;background:#fff5d9ed;box-sizing:border-box;}.garden-owner-avatar{width:28px;height:28px;border-radius:50%;flex-shrink:0;background:#748459;}.garden-owner-initial{display:flex;align-items:center;justify-content:center;color:#fff8dc;font-size:16px;}.garden-owner-name{font-size:12px;line-height:1.4;color:#536344;max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.owner-badge-button{width:44px;height:44px;min-height:44px;flex-shrink:0;display:flex;align-items:center;justify-content:center;padding:0;background:transparent;border:0;}.visitor-nameplate{top:calc(164px + var(--garden-top,0px));}.visitor-badge-info{display:flex;flex-direction:column;align-items:center;gap:14px;padding:20px;text-align:center;}.growth-sync-retry{position:absolute;top:calc(202px + var(--garden-top,0px));left:12px;right:auto;max-width:calc(100% - 84px);min-height:36px;padding:6px 9px;border-radius:10px;background:#fff5d9ed;color:#856347;font-size:11px;z-index:110;line-height:1.5;}@media(max-width:350px){.garden-owner{max-width:144px;gap:4px;padding-left:4px;padding-right:3px;}.garden-owner-name{max-width:52px;font-size:11px;}}
</style>

<style scoped>.seed-search-row{display:flex;gap:8px;align-items:center;border:1px solid #c7cbaa;background:#fffdf2;border-radius:10px;padding:6px 10px;margin:4px 0 8px;}.seed-search-row input{flex:1;min-width:0;height:36px;font-size:15px;}.seed-search-row button{min-height:40px;font-size:13px;background:transparent;color:#58704b;}.seed-filter-row{display:flex;gap:8px;margin-bottom:8px;}.seed-filter-row button{min-height:40px;padding:6px 15px;border-radius:9px;background:#ecebdc;font-size:14px;color:#74815c;}.seed-filter-row .active{background:#526f50;color:#fff6de;}</style>

<style scoped>
.compact-item-grid,.atlas-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;}.compact-item,.atlas-grid .atlas-entry{position:relative;min-width:0;min-height:96px;padding:6px 2px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:3px;border:1px solid #9bbbd9!important;border-radius:8px;background:#eaf2fa;color:#3d6280;box-sizing:border-box;margin:0;line-height:1.3;}.compact-item.rare,.atlas-grid .atlas-entry.rare{border-color:#b99acb!important;background:#f2eaf8;color:#76508d;}.compact-item.epic,.atlas-grid .atlas-entry.epic{border-color:#d3b455!important;background:#fff4d6;color:#8c681c;}.compact-item.focused{box-shadow:inset 0 0 0 2px #385f42;}.compact-name,.atlas-grid .atlas-entry .item-name{display:block;max-width:100%;min-height:25px;font-size:10px;font-weight:650;text-align:center;line-height:1.25;}.compact-cost,.atlas-grid .atlas-entry>text:last-child{font-size:9px;line-height:1.3;}.compact-stock{position:absolute;right:2px;top:33px;font-size:9px;background:#fff7e3cc;border-radius:3px;padding:0 2px;}.compact-tool{height:43px;width:43px;display:flex;align-items:center;justify-content:center;color:#856a36;font-size:25px;}.compact-item.unavailable{opacity:.6;}.panel-tabs>button{min-width:0;}.sale-dialog .text-link{min-height:44px;display:flex;align-items:center;justify-content:center;}.garden-en .compact-name{font-size:10px;}
@media(max-width:350px){.compact-item-grid,.atlas-grid{grid-template-columns:repeat(4,minmax(0,1fr));}.compact-item,.atlas-grid .atlas-entry{min-height:90px;}}
</style>

<style scoped>.badge-entry-label{font-size:11px;color:#6f7955;}.visitor-footer{gap:22px;}</style>

<style scoped>.raw-purchase-label{display:block;font-size:11px;line-height:1.5;color:#547447;background:#e7edd9;border-radius:5px;padding:2px 5px;margin-top:2px;}.unavailable .raw-purchase-label{color:#8d7a5a;background:#eee6d6;}</style>

<style scoped>.raw-sort-note{display:block;margin:-2px 0 10px;font-size:11px;line-height:1.6;color:#7f7856;}</style>

<style scoped>
.inventory-tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px}.inventory-tabs button{min-width:0;min-height:44px;padding:6px 2px;font-size:11px;white-space:normal;line-height:1.3}
</style>

<style scoped>
.garden-en .inventory-tabs button{min-height:44px;font-size:10px;line-height:1.3}.garden-en .inventory-name{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;max-height:3.75em;line-height:1.25}
</style>

<style scoped>
.sheet-title-row{display:flex;align-items:center;gap:5px;min-width:0}.orders-heading .sheet-title-row .sheet-title{min-width:0;flex:1}.orders-heading .clinic-enter{display:flex;align-items:center;justify-content:center;flex-shrink:0;min-width:44px;min-height:44px;margin:0;padding:0 4px;border:1px solid #b6a169!important;border-radius:9px;background:#e5ebd0;color:#577047;font-size:11px!important;line-height:1.2}.garden-en .orders-heading .sheet-title{font-size:17px}.garden-en .orders-heading .clinic-enter{font-size:10px!important}
</style>
