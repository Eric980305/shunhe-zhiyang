<template>
 <view class="workshop wellness-page" :class="{ 'locale-en': locale === 'en-US', 'atlas-active': screen === 'atlas', 'atlas-compact': atlasCompact, 'quiz-active': screen === 'quiz' && question, 'gathering-active': ['map', 'route'].includes(screen) || screen === 'quiz' && run && run.mode === 'gather' }">
  <view class="toolbar" :class="{ 'toolbar-hall': screen === 'hall' }"><button v-if="readingReturn" class="text-button back-reading" :disabled="readingNavigationPending" @click="returnToReading">{{ readingReturn.kind === 'formula' ? tr('‹ 返回方药', '‹ Formulas') : tr('‹ 返回医案', '‹ Casebook') }}</button><button v-else-if="screen !== 'hall'" class="text-button back-hall" @click="go('hall')">{{ tr('‹ 回小馆', '‹ Hall') }}</button><button class="text-button rules-entry" @click="panel = 'rules'">{{ tr('玩法说明', 'How to play') }}</button><AppMeta compact dense hide-author /></view>
  <view v-if="saveFailed" class="save-notice" role="status">{{ tr('当前仍可游玩，暂时无法在此设备保存进度。', 'You can play, but this device cannot save progress right now.') }}</view>
  <view class="player-strip"><view class="avatar" role="img" :aria-label="avatarLabel"><image class="avatar-sheet" :src="avatar.src" :style="avatar.style" mode="scaleToFill" aria-hidden="true" @error="avatarImageFailed" /></view><button class="player-info" @click="panel = 'levels'"><text class="player-name">{{ 'Lv.' + level.index + ' · ' + words(level.current.name) }}</text><text class="small player-stats">{{ tr('答对 ', 'Correct ') + progress.correct + tr(' 题 · 已采集 ', ' · Collected ') + progress.collected.length + '/' + herbs.length }}</text><view class="xp-track"><view class="xp-fill" :style="{ width: level.percent + '%' }"></view></view><text class="xp-caption">{{ progress.xp + tr(' 修习值', ' XP') }}{{ level.next ? ' / ' + level.next.xp : ' · ' + tr('满阶', 'Top title') }} ›</text></button><view class="player-actions"><button class="quiz-entry" @click="openPlayerActivity"><text class="player-action-label">{{ playerActionTitle }}</text></button><view v-if="reviewRun" class="study-controls"><text class="activity-caption">{{ tr('已答', 'Answered ') + reviewRun.answers.length + '/5' + tr('题', '') }}</text><button class="text-button end-study" :aria-label="tr('结束本轮学习', 'End this learning round')" @click="endReview"><text class="end-study-label">{{ tr('结束', 'End') }}</text></button></view><text v-else class="activity-caption">{{ tr('温故知新 · 每轮5题', 'Meet & review · 5 questions') }}</text></view></view>

  <view v-if="screen === 'hall'" class="hall">
   <view class="hall-header">
    <view class="hall-art-window hall-header-art" aria-hidden="true"><image class="scene-art" src="/static/clinic/hall.jpg" mode="scaleToFill" aria-hidden="true" /></view>
   <view class="hall-sign"><text class="hall-sign-label heritage-title">{{ tr('知养小馆', 'Herbal Hall') }}</text></view>
   <button class="season-entry" :aria-label="tr('四季食补', 'Seasonal food') + ' · ' + words(season.name)" @click="openSeasonal"><text class="season-title">{{ tr('四季食补 ›', 'Seasonal food ›') }}</text><text class="season-caption">{{ words(season.name) + tr(' · 顺时食养', ' · seasonal table') }}</text></button>
   </view>
   <view class="hall-board">
    <view class="hall-art-window hall-board-art" aria-hidden="true"><image class="scene-art" src="/static/clinic/hall.jpg" mode="scaleToFill" aria-hidden="true" /></view>
   <view class="hall-cabinet"><button v-for="region in regions" :key="region.id" class="category-drawer" :class="{ 'drawer-complete': region.found === region.herbs.length }" :data-drawer="region.id" @click="openDrawer(region.id)"><text class="category-name heritage-title">{{ words(region.name) }}</text><text class="category-count">{{ region.found + '/' + region.herbs.length + tr(' 已藏', ' found') }}</text><view class="drawer-handle"></view></button></view>
   </view>
   <view class="hall-lower">
    <view class="hall-lower-art" aria-hidden="true"><view class="hall-figure-ratio"><view class="hall-art-window hall-figure-art"><image class="scene-art" src="/static/clinic/hall.jpg" mode="scaleToFill" aria-hidden="true" /></view></view><view class="hall-floor"><view class="hall-art-window hall-floor-art"><image class="scene-art" src="/static/clinic/hall.jpg" mode="scaleToFill" aria-hidden="true" /></view></view></view>
    <view class="hall-lower-content">
   <view class="mentor-note"><text class="mentor-title">{{ tr('师傅的案台', 'Your mentor’s desk') }}</text><text class="mentor-copy">{{ tr('十二类药柜，藏着不同药草的故事。点开抽屉，看看下一味想认识什么。', 'Twelve drawers hold different stories. Open one and discover what you would like to learn next.') }}</text><button class="primary gather-entry" @click="go('map')">{{ tr('出发寻百草 →', 'Gather herbs →') }}</button><button class="secondary casebook-entry" @click="openCasebook">{{ tr('医案簿 · 分类读案 ›', 'Casebook · Browse cases ›') }}</button></view>
    </view>
   </view>
   <view v-if="homecomingVisible" class="homecoming-note" :class="{ 'homecoming-fading': homecomingFading }" role="status"><text>{{ words(homecomingHerb.name) + tr('已带回药柜。', ' is back in the cabinet.') }}</text></view>
  </view>
  <view v-if="['map', 'route'].includes(screen) || screen === 'quiz' && run && run.mode === 'gather'" class="trail-steps"><text :class="{ 'step-current': screen === 'map' }">{{ tr('① 选一组', '1 Group') }}</text><text :class="{ 'step-current': screen === 'route' }">{{ tr('② 点药草', '2 Herb') }}</text><text :class="{ 'step-current': screen === 'quiz' }">{{ tr('③ 答题收集', '3 Collect') }}</text></view>

  <view v-if="screen === 'map'" class="map-view">
   <view class="trail-list-heading"><view class="trail-title-row"><text class="page-title">{{ tr('寻百草', 'Gather herbs') }}</text><text class="trail-total">{{ tr('已收集 ', 'Collected ') + progress.collected.length + '/' + herbs.length }}</text></view><text class="trail-instructions">{{ tr('选一组，再点药草答题收集。', 'Choose a group, then answer to collect.') }}</text></view>
   <view class="route-choices"><button v-for="route in routes" :key="route.id" class="route-choice" :data-route="route.id" @click="openRoute(route.id)"><view class="route-choice-copy"><text class="route-topic">{{ routeTopic(route.id) }}</text><text class="route-choice-caption">{{ words(route.name) + ' · ' + tr('已收集 ', 'Collected ') + route.found + '/' + route.herbs.length }}</text></view><view class="route-choice-action"><text>{{ tr('进入', 'Open') }}</text><AppIcon type="forward" :size="16" /></view></button></view>
  <button class="hall-garden-card map-garden-card" @click="openGarden"><view class="hall-garden-copy"><text class="hall-garden-title">{{ tr('我的本草药园', 'My herb garden') }}</text><text class="hall-garden-description">{{ tr('认识一味药草，读懂一份生活智慧。', 'Explore herbs, stories and everyday traditions.') }}</text></view><view class="hall-garden-arrow" aria-hidden="true"><AppIcon type="forward" :size="18" /></view><image class="hall-garden-art" src="/static/heritage-sprig.png" mode="aspectFit" aria-hidden="true" /></button>
   <button class="text-button map-disclosure" :aria-expanded="trailMapOpen" @click="trailMapOpen = !trailMapOpen">{{ trailMapOpen ? tr('收起路线图', 'Hide trail map') : tr('看看山野路线图', 'View the illustrated trail map') }}</button>
   <view v-if="trailMapOpen" class="map trail-map"><image class="scene-art" src="/static/clinic/gathering-map.jpg" mode="scaleToFill" :alt="tr('五条山野研学路线', 'Five illustrated study routes through hills and streams')" /><button v-for="route in routes" :key="route.id" class="route-pin" :data-route="route.id" :style="{ left: route.x + '%', top: route.y + '%' }" @click="openRoute(route.id)"><text>{{ words(route.name) }}</text><text class="route-count">{{ route.found + '/' + route.herbs.length + tr(' 已收集', ' collected') }}</text></button></view>
  </view>

  <view v-if="screen === 'route' && selectedRoute" class="route-view">
   <view class="paper route-heading"><view class="route-heading-row"><view><text class="page-title">{{ routeTopic(selectedRoute.id) }}</text><text class="route-summary">{{ words(selectedRoute.name) + ' · ' + tr('已收集 ', 'Collected ') + selectedRoute.found + '/' + selectedRoute.herbs.length }}</text></view><button class="text-button back-map" :aria-label="tr('返回第1步：选一组', 'Return to step 1: choose a group')" @click="backToGroups">{{ tr('‹ 换一组', '‹ Change group') }}</button></view><text class="trail-instructions">{{ tr('点药草答题，答对即可收集。', 'Choose a herb; a correct answer collects it.') }}</text></view>
    <view class="route-introduction"><button class="route-introduction-heading" :aria-expanded="routeIntroOpen" aria-controls="route-name-story" @click="routeIntroOpen = !routeIntroOpen"><text class="route-introduction-title">{{ words(selectedRoute.name) + tr(' · 名字从哪里来？', ' · the story behind the name') }}</text><text class="route-introduction-action">{{ routeIntroOpen ? tr('收起 ⌃', 'Hide ⌃') : tr('展开 ⌄', 'Read ⌄') }}</text></button><view v-if="routeIntroOpen" id="route-name-story" class="route-introduction-content"><text class="route-fiction-label">{{ tr('小馆虚构故事', 'Fictional hall story') }}</text><text>{{ words(routeNameStory) }}</text><text class="route-introduction-note">{{ tr('小馆故事按学习主题编排，不代表药材实际生长地。', 'Hall stories group learning topics; they do not describe actual growing locations.') }}</text></view></view>
   <button v-for="(herb, index) in routeStops" :key="herb.id" class="encounter-card" :class="{ 'encounter-known': isCollected(herb.id), 'encounter-current': encounterState(herb.id).current }" :id="'encounter-' + herb.id" :data-encounter="herb.id" @click="beginEncounter(herb.id)"><text class="stop-number">{{ herbOrdinal(herb.id).toString().padStart(2, '0') }}</text><view class="encounter-copy"><text class="encounter-name">{{ isCollected(herb.id) ? words(herb.name) : tr('第 ', 'Herb ') + herbOrdinal(herb.id) + tr(' 味药草', '') }}</text><text class="encounter-topic">{{ tr('学习主题：', 'Topic: ') + words(drawerFor(herb).name) }}</text></view><view class="encounter-action"><text class="encounter-status">{{ encounterState(herb.id).status }}</text><text class="encounter-open">{{ encounterState(herb.id).action }}</text></view><view class="encounter-chevron" aria-hidden="true"><AppIcon type="forward" :size="16" /></view></button>
   <button class="text-button story-disclosure" :aria-expanded="routeStoryOpen" @click="routeStoryOpen = !routeStoryOpen">{{ routeStoryOpen ? tr('收起路线故事', 'Hide trail story') : tr('听听这条路线的故事', 'Read this trail’s story') }}</button><view v-if="routeStoryOpen" class="trail-opening"><text>{{ words(trailOpening) }}</text></view>
   <text class="route-footnote">{{ tr('这是虚构研学路线，按学习主题分组，不代表药材实际产地。', 'Fictional routes group learning topics; they do not describe actual growing regions.') }}</text>
  </view>

  <view v-if="screen === 'quiz' && question" class="paper question-paper">
   <view class="question-heading"><view class="question-meta"><text class="eyebrow">{{ run.mode === 'gather' ? words(routeFor(question.herb.id).name) + tr(' · 第 ', ' · Herb ') + herbOrdinal(question.herb.id) + tr(' 味药草', '') : tr('小馆问答 · 五题学习', 'Hall quiz · five-question learning') }}</text><text class="question-progress">{{ tr('问题 ', 'Question ') + (run.index + 1) + '/' + run.questions.length + tr(' · 答对 +10 修习值', ' · Correct +10 XP') }}</text></view><view class="question-tools"><button class="text-button mentor-hint" :aria-label="tr('查看师傅提示', 'Show mentor hint')" :aria-expanded="hintOpen" aria-controls="question-hint" @click="hintOpen = !hintOpen">{{ tr('提示', 'Hint') }}</button><button class="text-button pause-quiz" :aria-label="tr('保存当前题目并返回', 'Save this question and go back')" @click="pauseQuiz">{{ run.mode === 'gather' ? tr('返回选药', 'Choose another') : tr('暂停学习', 'Pause learning') }}</button></view></view>
   <text class="page-title heritage-title">{{ run.mode === 'gather' ? tr('根据这段话，认一认药草', 'Which herb matches this clue?') : tr('多识一味，多懂一点', 'Grow your herb knowledge') }}</text>
   <text v-if="run.mode === 'review'" class="review-purpose">{{ tr('未收集的答对就点亮；已收集的换个角度再学。', 'Correct answers collect new herbs. Revisit collected herbs from a new angle.') }}</text><view class="quiz-content">
    <view class="question-prompt-block"><text class="question-prompt">{{ words(question.prompt) }}</text></view>
   <view v-if="hintOpen" id="question-hint" class="question-hint" role="note" aria-labelledby="question-hint-title"><view class="hint-label"><AppIcon type="help" :size="14" /><text id="question-hint-title">{{ tr('答题提示', 'Question hint') }}</text></view><text class="hint-content">{{ tr('药柜分类：', 'Study drawer: ') + words(drawerFor(question.herb).name) + tr('。结合题中线索，比较选项。', '. Compare the choices with the clue.') }}</text><button class="text-button close-hint" :aria-label="tr('关闭提示', 'Close hint')" @click="hintOpen = false">×</button></view>
    <view class="answer-grid"><button v-for="(option, index) in question.options" :key="option.id" class="answer-option" :class="{ 'answer-correct': answered && option.id === question.answer, 'answer-wrong': answered && selectedAnswer === option.id && option.id !== question.answer }" :data-option="option.id" :disabled="answered" @click="answer(option.id, run.serial, run.index, run.revision || 0)"><text class="option-letter">{{ 'ABCD'[index] }}</text><text class="option-name">{{ words(option.name) }}</text><text class="answer-mark" aria-hidden="true">{{ answered && option.id === question.answer ? '✓' : answered && selectedAnswer === option.id ? '×' : '' }}</text></button></view>
   </view>
   <view class="quiz-feedback-slot">
    <view v-if="answered" class="answer-feedback" :class="{ 'feedback-wrong': !answerCorrect }" role="status"><view class="feedback-heading"><text class="feedback-title">{{ answerCorrect ? tr('答对了！+10 修习值', 'Correct! +10 XP') : tr('这次答错了，再记一个区别', 'Not this time. Learn the distinction.') }}</text><button class="text-button review-source" :aria-label="tr('查看本草条目与来源', 'Read the herb entry and source')" @click="readHerb(question.herb.id)">{{ tr('查看这味本草的解释 ›', 'Read this herb explanation ›') }}</button></view><view class="feedback-copy"><text v-if="answerCorrect">{{ words(question.herb.name) + (isCollected(question.herb.id) ? tr('已收集，可在药柜查看介绍。', ' is collected. Read its introduction in the cabinet.') : tr('已答对，可以点亮这味本草。', ' was identified correctly. Collect it in the cabinet.')) }}</text><text v-if="!answerCorrect">{{ tr('正确答案：', 'Correct answer: ') + words(question.options.find(option => option.id === question.answer).name) + tr('。本题不加分、不采集。', '. No XP or collection for this answer.') }}</text><text>{{ words(question.explanation) }}</text></view></view>
    <view v-else class="feedback-placeholder"><text class="small question-tip">{{ tr('点选一个答案。答错也没关系，可以看解释再试。', 'Choose one answer. If you miss it, read the explanation and try again.') }}</text></view>
   </view>
   <view v-if="answered" class="quiz-actions"><button v-if="answerCorrect" class="primary bring-home" @click="bringHome">{{ isCollected(question.herb.id) ? tr('已收集，去药柜看看', 'Collected · view in cabinet') : tr('点亮，去药柜看看', 'Collect · view in cabinet') }}</button><button v-else class="primary retry-answer" @click="run.mode === 'gather' ? retryEncounter() : retryReview(run.serial, run.index, run.revision || 0)">{{ run.mode === 'gather' ? tr('回山野，换题再认', 'Return to trail · new question') : tr('换题再试', 'Try a new question') }}</button><button class="continue-question secondary" @click="advance(run.serial, run.index, run.revision || 0)">{{ run.mode === 'gather' ? tr('继续认识其他药草', 'Explore more herbs') : run.index === 4 ? tr('查看本轮成绩 →', 'Round results →') : tr('下一题 →', 'Next question →') }}</button></view>
   <button v-if="run.mode === 'review'" class="text-button end-review" @click="endReview">{{ tr('结束本轮学习', 'End this learning round') }}</button>
  </view>

  <view v-if="screen === 'summary' && run" class="paper summary-paper"><text class="eyebrow">{{ tr('小馆问答 · 本轮完成', 'Hall quiz · round complete') }}</text><text class="page-title heritage-title">{{ tr('又添几分本草见识', 'A little more herbal knowledge') }}</text><text class="summary-score">{{ roundCorrect + '/' + run.questions.length }}</text><text class="summary-xp">{{ '+' + roundCorrect * 10 + tr(' 修习值', ' XP') }}</text><text class="small">{{ tr('点亮的本草可在药柜查看；已收集的再学一个新角度。', 'Read collected herbs in the cabinet, then revisit them from a new angle.') }}</text><view class="summary-answers"><text v-for="(id, index) in run.questions" :key="id">{{ (index + 1) + '. ' + words(questionAt(run, index).herb.name) + ' · ' + (run.answers[index] === questionAt(run, index).answer ? '✓' : '×') }}</text></view><button class="primary another-review" @click="beginReview">{{ tr('再学五题', 'Learn five more') }}</button><button class="secondary" @click="go('hall')">{{ tr('回小馆，看药柜', 'Return to the hall') }}</button></view>

  <view v-if="screen === 'atlas'" class="paper atlas-paper" :class="{ 'atlas-searching': atlasSearchOpen || !!search }"><view class="atlas-heading"><text class="page-title heritage-title">{{ tr('百草鉴', 'Herbal atlas') }}</text><text class="atlas-progress">{{ progress.collected.length + '/' + herbs.length + tr(' 味已点亮', ' collected') }}</text><button class="text-button atlas-search-toggle" :aria-label="tr('搜索药材', 'Search herbs')" :aria-expanded="atlasSearchOpen || !!search" @click="atlasSearchOpen = !atlasSearchOpen">{{ tr('搜索', 'Search') }}</button></view><view class="atlas-search" :class="{ 'atlas-search-open': atlasSearchOpen || !!search }"><input :value="search" :maxlength="64" :placeholder="tr('找药材，如 白术', 'Find a herb, e.g. Bai Zhu')" :aria-label="tr('搜索药材', 'Search herbs')" @input="setSearch" /><button v-if="search" class="text-button" @click="search = ''">{{ tr('清空', 'Clear') }}</button></view><scroll-view class="filter-scroll" scroll-x><view class="filters"><button class="filter" :class="{ selected: filter === 'all' }" @click="filter = 'all'">{{ tr('全部', 'All') }}</button><button v-for="region in regions" :key="region.id" class="filter" :class="{ selected: filter === region.id }" :data-filter="region.id" @click="filter = region.id">{{ words(region.name) }}</button></view></scroll-view><view class="atlas-grid" :style="atlasGridStyle"><button v-for="herb in atlasHerbs" :key="herb.id" class="specimen" :class="{ 'specimen-locked': !isCollected(herb.id) }" :data-herb="herb.id" :aria-label="words(herb.name) + ' · ' + (isCollected(herb.id) ? tr('已收集 · 查看介绍', 'Collected · read introduction') : tr('待点亮 · 去寻百草', 'Locked · gather to collect'))" @click="readHerb(herb.id)"><view v-if="Number.isInteger(herb.sprite)" class="herb-art"><image :src="herbImageSource(herb)" :style="sprite(herb)" :alt="words(herb.name)" /></view><text v-else class="specimen-seal heritage-title">{{ words(herb.name) }}</text><text class="specimen-name heritage-title">{{ words(herb.name) }}</text><text class="specimen-status">{{ isCollected(herb.id) ? tr('已收集', 'Collected') : tr('待点亮', 'Locked') }}</text></button></view><text v-if="!atlasHerbs.length" class="empty-search">{{ tr('没找到，试试其他药名或分类。', 'No match. Try another name or drawer.') }}</text></view>

  <view class="game-nav"><button class="nav-gather" :class="{ current: ['map', 'route'].includes(screen) || (screen === 'quiz' && run && run.mode === 'gather') }" @click="go('map')"><text>{{ tr('寻百草', 'Gather herbs') }}</text><text class="nav-caption">{{ tr('山野采集', 'Study trails') }}</text></button><button class="nav-hall" :class="{ current: screen === 'hall' }" @click="go('hall')"><text>{{ tr('小馆', 'Hall') }}</text><text class="nav-caption">{{ tr('分类药柜', 'Herb drawers') }}</text></button><button class="nav-atlas" :class="{ current: screen === 'atlas' }" @click="go('atlas')"><text>{{ tr('百草鉴', 'Herbal atlas') }}</text><text class="nav-caption">{{ tr('我的收集', 'My collection') }}</text></button></view>
  <text class="footer">{{ tr('传统本草知识研习 · 进度保存在此设备', 'Traditional herb learning · saved on this device') }}</text>

  <view v-if="dialogRegion || panel" class="cabinet-overlay" role="dialog" aria-modal="true" :aria-label="dialogTitle"><view class="cabinet-mask" @click="closeCabinet" @touchmove.stop.prevent></view><view class="cabinet-dialog" :class="{ 'guide-dialog': panel === 'guide' }"><view class="dialog-header"><text class="dialog-title heritage-title">{{ dialogTitle }}</text><button class="text-button close-cabinet" :aria-label="tr('关闭', 'Close')" @click="closeCabinet">×</button></view><scroll-view class="dialog-scroll" scroll-y :key="panel || selectedHerbId || dialogDrawerId" :scroll-into-view="drawerScrollId"><view class="dialog-content"><button v-if="readingReturn && !panel" class="text-button reading-return-link" :disabled="readingNavigationPending" @click="returnToReading">{{ readingReturn.kind === 'formula' ? tr('‹ 返回刚才的方药学习', '‹ Back to the formula reading') : tr('‹ 返回刚才的医案', '‹ Back to the case reading') }}</button><button v-if="cabinetReview && !panel" class="text-button cabinet-review-return" @click="returnToReview">{{ cabinetReview.index === cabinetReview.questions.length ? tr('查看本轮成绩 →', 'Round results →') : tr('继续本轮学习 →', 'Continue this round →') }}</button>
   <view v-if="panel === 'rules'" class="rules-content"><text class="small rules-credit">{{ tr('一草一木，皆有故事 · 作者：浚民', 'Every herb has a story · Author: Junmin') }}</text><view class="rule-step"><text class="rule-number">1</text><view><text class="rule-title">{{ tr('寻百草：探索并收集', 'Gather herbs: explore and collect') }}</text><text>{{ tr('先选主题、点一味药草、读题辨认。答错的药格会突出显示，重练时换一道题，答案仍是这味本草。本草药园的种植入口也在寻百草里。', 'Choose a topic and a herb to identify. A missed herb is highlighted; retry asks a different question about the same material. The garden entry is also in Gather herbs.') }}</text></view></view><view class="rule-step"><text class="rule-number">2</text><view><text class="rule-title">{{ tr('小馆药柜：按类别查看', 'Hall cabinet: browse by category') }}</text><text>{{ tr('辨认答对后，去对应药柜直接看这味本草的介绍。药柜、百草鉴和已收集药格都能直接阅读；想再练时，才点换题温习。', 'After a correct identification, open its cabinet introduction. Cabinet, atlas and collected trail entries read directly; repeat practice is optional and uses a different question.') }}</text></view></view><view class="rule-step"><text class="rule-number">3</text><view><text class="rule-title">{{ tr('百草鉴：查找和回看', 'Herbal atlas: find and revisit') }}</text><text>{{ tr('药柜和百草鉴共用同一份39味收集记录。药柜按类别放，图鉴方便看图、搜索。未点亮的可以先读，但阅读不代替采集。', 'The cabinet and atlas share the same 39-material collection. Drawers organize categories; the atlas supports pictures and search. Reading a locked entry does not collect it.') }}</text></view></view><view class="rule-step"><text class="rule-number">4</text><view><text class="rule-title">{{ tr('五题学习，温故知新', 'Five questions: learn and revisit') }}</text><text>{{ tr('人物旁的学习每轮5题。未收集的答对就点亮，已收集的换个角度温习；去药柜看完介绍，还能接着本轮学习。读案把本草、炮制、配方和汤药串起来。', 'Each learning round has five questions. Correct answers collect new herbs; collected herbs return from a new angle. Visit the cabinet, then continue your round. Cases connect herbs, prepared forms, prescriptions and decoctions.') }}</text></view></view><text class="small">{{ tr('离开可继续未完成题目；结束本次保留已得奖励。旧版修习值与已完成药材已保留。进度仅在此设备，清除应用数据会丢失。', 'Resume unfinished questions after leaving. Ending a round retains earned rewards. Previous XP and completed herbs are retained. Clearing app data removes local progress.') }}</text><text class="small safety-note">{{ tr('内容介绍传统用途与材料区别，不提供个体诊疗、剂量或自制用药方法。游戏插图不可用来鉴定实物。', 'Learn traditional roles and material distinctions, without personal treatment, doses or home processing. Game art cannot identify real materials.') }}</text><button class="primary" @click="go('map')">{{ tr('知道了，去寻百草', 'Understood. Gather herbs.') }}</button></view>
   <view v-if="panel === 'guide'" class="exploration-guide">
    <view class="guide-meta"><text>{{ tr('师傅带你游学', 'Explore with your mentor') }}</text><text>{{ tr('手记 ', 'Notebook ') + outingsDone + '/6' }}</text></view>
    <text class="guide-title">{{ guideTitle }}</text>
    <view v-if="guideSteps.length && !pendingGathering" class="guide-steps"><text v-for="step in guideSteps" :key="step.id" :class="{ 'step-current': step.current, 'step-done': step.done }">{{ step.label }}</text></view>
    <text class="guide-copy">{{ guideCopy }}</text>
    <button class="primary journey-entry" @click="followGuide">{{ guideAction }}</button>
    <view class="guide-links"><button class="text-button notebook-entry" @click="openNotebook">{{ tr('翻开六程游学手记 ›', 'Open the six-page notebook ›') }}</button><button v-if="pendingGathering" class="text-button end-round" @click="leaveRun">{{ tr('结束本次采集', 'End gathering') }}</button></view>
   </view>
   <view v-if="panel === 'notebook'" class="exploration-notebook"><text class="notebook-intro">{{ outingsDone + '/6' + tr(' 页完成。跟师傅读故事、认识本草、回柜留记；五题学习也能点亮新本草。', ' pages complete. Read stories, learn herbs and visit the cabinet. Five-question learning can collect new herbs too.') }}</text><view v-for="outing in outings" :key="outing.chapter.id" class="outing-card" :class="{ 'outing-complete': outing.complete }" :data-outing="outing.chapter.id"><view class="outing-title"><text>{{ (outing.index + 1) + '. ' + words(outing.chapter.title) }}</text><text v-if="outing.complete" class="outing-stamp">{{ words(outing.chapter.stamp) }}</text></view><text class="small">{{ words(outing.invitation) }}</text><view class="outing-progress"><text>{{ (outing.story ? '✓ ' : '○ ') + tr('故事', 'Story') }}</text><text>{{ (outing.gathered ? '✓ ' : '○ ') + words(outing.herb.name) }}</text><text>{{ (outing.cabinet && outing.gathered ? '✓ ' : '○ ') + tr('回柜温习', 'Cabinet') }}</text></view><view v-if="outing.story" class="outing-concepts"><text v-for="scene in outing.chapter.scenes" :key="scene.id">{{ '· ' + words(scene.concept) }}</text></view><button class="secondary outing-open" :disabled="!outing.unlocked" :data-outing-action="outing.chapter.id" @click="openOuting(outing)">{{ outing.unlocked ? outingAction(outing) : tr('先读完前一章故事', 'Read the previous story first') }}</button><button v-if="outing.story" class="text-button outing-replay" @click="openJourney(outing.chapter.id)">{{ tr('重温这段故事 ›', 'Revisit this story ›') }}</button></view></view>
   <view v-if="panel === 'levels'"><text class="level-total">{{ progress.xp + tr(' 修习值 · 答对 ', ' XP · ') + progress.correct + tr(' 题', ' correct') }}</text><text v-if="progress.legacyXp" class="small">{{ tr('含旧版保留的 ', 'Includes ') + progress.legacyXp + tr(' 修习值。', ' XP retained from the previous game.') }}</text><view v-for="(stage, index) in stages" :key="stage.xp" class="level-stage" :class="{ 'level-current': stage.xp === level.current.xp }"><text>{{ 'Lv.' + (index + 1) + ' · ' + words(stage.name) }}</text><text class="small">{{ stage.xp + tr(' 修习值', ' XP') + ' · ' + (stage.xp === level.current.xp ? tr('当前称号', 'Current title') : stage.xp < progress.xp ? tr('已达成', 'Reached') : tr('待达成', 'Ahead')) }}</text></view><text class="small">{{ level.next ? tr('再答对 ', '') + Math.ceil((level.next.xp - progress.xp) / 10) + tr(' 题升级。', ' more correct answers to the next title.') : tr('已达最高称号，仍可采集和温习。', 'Top title reached. Keep gathering and reviewing.') }}</text></view>
   <view v-if="dialogRegion && !panel && !selectedHerb"><text class="drawer-material-heading">{{ tr('认识本草', 'Meet the medicinal materials') }}</text><text class="small">{{ dialogRegion.found + '/' + dialogRegion.herbs.length + tr(' 味已点亮。已收集的查看介绍；未收集的答对就点亮。', ' collected. Read collected entries; identify new herbs correctly to collect them.') }}</text><view v-if="cabinetArrivalId" class="cabinet-arrival" role="status">{{ tr('已定位：', 'Located: ') + words(herbs.find(item => item.id === cabinetArrivalId).name) }}</view><view class="drawer-list"><button v-for="herb in dialogRegion.herbs" :key="herb.id" class="drawer-herb" :class="{ 'herb-collected': isCollected(herb.id), 'drawer-herb-highlight': cabinetArrivalId === herb.id }" :id="'drawer-herb-' + herb.id" :data-dialog-herb="herb.id" @click="readHerb(herb.id)"><view class="drawer-herb-main"><view class="herb-art drawer-herb-art"><image :src="herbImageSource(herb)" :style="sprite(herb)" :alt="words(herb.name)" /></view><view class="drawer-herb-copy"><text class="heritage-title drawer-herb-name">{{ words(herb.name) }}</text><text class="small">{{ isCollected(herb.id) ? tr('✓ 已入藏', '✓ Collected') : tr('待点亮', 'Locked') }}</text></view></view><view class="drawer-handle"></view></button></view></view>
   <view v-if="selectedHerb && !panel" class="herb-detail"><button class="text-button back-to-drawer" @click="showHerbDrawer(selectedHerb.id)">{{ tr('去小馆，打开这格药柜 ›', 'Open its drawer in the hall ›') }}</button><view class="detail-intro"><view class="detail-visual"><view class="herb-art detail-herb-art" :data-detail-image="selectedHerb.id" role="img" :aria-label="words(selectedHerb.name) + tr('本草插画', ' learning illustration')"><image :src="herbImageSource(selectedHerb)" :style="sprite(selectedHerb)" :alt="words(selectedHerb.name)" /></view><text class="detail-image-caption">{{ tr('本草插画', 'Learning illustration') }}</text></view><view class="detail-intro-copy"><text class="detail-status">{{ routeTopic(routeFor(selectedHerb.id).id) + ' · ' + (isCollected(selectedHerb.id) ? tr('✓ 已采集', '✓ Collected') : tr('待点亮', 'Not collected')) }}</text><text class="detail-summary">{{ words(selectedHerb.distribution.context) }}</text></view></view><view v-if="detailPurpose" class="detail-purpose"><text class="detail-section-title">{{ selectedHerb.overview ? tr('先认识它的传统用途', 'Its traditional role') : tr('先认识：', 'Start with: ') + words(selectedHerb.forms[0].name) }}</text><text>{{ words(detailPurpose) }}</text></view><view class="detail-care"><text class="detail-section-title">{{ tr('先记住这一点', 'Keep this in mind') }}</text><text class="detail-caution">{{ words(selectedHerb.caution) }}</text></view><button :class="isCollected(selectedHerb.id) ? 'text-button optional-herb-practice' : 'primary seek-herb'" @click="continueHerb(selectedHerb.id)">{{ herbStudyAction(selectedHerb.id) }}</button><button class="text-button detail-disclosure" :aria-expanded="detailMoreOpen" aria-controls="herb-detail-more" @click="detailMoreOpen = !detailMoreOpen">{{ detailMoreOpen ? tr('收起深入内容 ∧', 'Hide detailed study ∧') : tr('了解更多：炮制与产区 ⌄', 'More: processing & origins ⌄') }}</button><view v-if="detailMoreOpen" id="herb-detail-more" class="detail-more"><text class="detail-nature">{{ words(selectedHerb.nature) }}</text><text class="detail-question heritage-title">{{ words(selectedHerb.question) }}</text><text v-if="selectedHerb.overview" class="detail-overview">{{ words(selectedHerb.overview) }}</text><view v-for="form in selectedHerb.forms" :key="form.method" class="form-comparison"><text class="rule-title">{{ words(form.name) }}</text><text>{{ words(form.use) }}</text></view><view class="herb-distribution" :data-distribution="selectedHerb.id"><text class="distribution-title">{{ tr('我国分布与产区', 'Distribution in China') }}</text><text class="distribution-regions" user-select>{{ words(selectedHerb.distribution.regions) }}</text><text class="distribution-context" user-select>{{ words(selectedHerb.distribution.context) }}</text><button class="text-button distribution-source" @click="copySource(selectedHerb.distribution)">{{ tr('分布资料：', 'Distribution source: ') + words(selectedHerb.distribution.source) + ' ↗' }}</button></view></view><button class="text-button source-button" @click="copySource(selectedHerb)">{{ tr('知识来源：', 'Source: ') + words(selectedHerb.source) + ' ↗' }}</button></view>
  </view></scroll-view></view></view>
 </view>
</template>

<script>
 import { ROUTE_NAME_STORIES } from '../common/clinic-learning-paths.js'
 import AppMeta from './AppMeta.vue'
 import AppIcon from './AppIcon.vue'
 import { clinicAvatar } from '../common/clinic-avatar.js'
 import { openOwnGarden } from '../common/garden-access.js'
 import { accountState } from '../common/api.js'
 import { readStudyProgress, saveStudyProgress, confirmLegacyStudy, platformStudyStorage } from '../common/clinic-workshop-storage.js'
 import { clinicHerbImageSource, clinicHerbImageStyle } from '../common/herb-artwork.js'
 import { CLINIC_AVATAR_INITIAL, CLINIC_AVATAR_FALLBACK, loadClinicAvatarImage } from '../common/clinic-avatar-image.js'
 import { clinicReadingContext, normalizeReadingReturn } from '../common/clinic-reading-context.js'
 import { JOURNEY_STORAGE_KEY, freshJourney, restoreJourney, clinicStudyTarget } from '../common/clinic-journey.js'
 import { explorationItinerary, TRAIL_OPENINGS } from '../common/clinic-exploration.js'
 import { localeState, tr } from '../common/i18n.js'
 import { clinicText, CLINIC_HERBS, HERB_DRAWERS } from '../common/clinic-herbs.js'
 import { SEASONAL_FOOD, seasonForMonth } from '../common/seasonal-food.js'
 import { WORKSHOP_STORAGE_KEY, freshWorkshop, restoreWorkshop, workshopLevel, CLINIC_LEVELS, GATHERING_ROUTES, HERB_CLUES, routeForHerb, routeHerbs, clinicQuestion, practiceGathering, herbNeedsPractice, startReview, workshopAction, pendingWorkshopRun, pauseWorkshop, rememberGathering } from '../common/clinic-workshop.js'
 // BEGIN atlas viewport layout
 const atlasViewportLayout = {
  data() { return { atlasRowHeight: 0, atlasArtSize: 56, atlasLayoutRequest: 0 } },
  computed: {
   atlasCompact() { return this.atlasRowHeight > 0 && this.atlasRowHeight < 92 },
   atlasGridStyle() { return { '--atlas-row-height': (this.atlasRowHeight || 112) + 'px', '--atlas-art-size': this.atlasArtSize + 'px' } }
  },
  watch: {
   screen() { this.scheduleAtlasLayout() }, filter() { this.scheduleAtlasLayout() },
   search() { this.scheduleAtlasLayout() }, atlasSearchOpen() { this.scheduleAtlasLayout() },
   locale() { this.scheduleAtlasLayout() }, saveFailed() { this.scheduleAtlasLayout() },
   active() { this.scheduleAtlasLayout() }
  },
  mounted() { uni.onWindowResize?.(this.scheduleAtlasLayout) },
  beforeUnmount() { this.atlasLayoutRequest++; uni.offWindowResize?.(this.scheduleAtlasLayout) },
  methods: {
   scheduleAtlasLayout() {
    const request = ++this.atlasLayoutRequest
    if (this.screen !== 'atlas' || !this.active) return
    this.$nextTick(() => {
     if (request !== this.atlasLayoutRequest || this.screen !== 'atlas' || !this.active) return
     const query = uni.createSelectorQuery().in(this)
     query.select('.atlas-grid').boundingClientRect(); query.select('.game-nav').boundingClientRect(); query.selectViewport().scrollOffset()
     query.exec(result => {
      if (request !== this.atlasLayoutRequest || this.screen !== 'atlas' || !this.active) return
      const grid = result?.[0], nav = result?.[1], scrollTop = Number(result?.[2]?.scrollTop) || 0
      if (!Number.isFinite(grid?.top) || !Number.isFinite(nav?.top) || !(grid.width > 0)) return
      // Two equal rows, an8px gap, paper padding and10px clearance above navigation.
      const row = Math.max(44, Math.floor((nav.top - grid.top - scrollTop - 28) / 2))
      const cardWidth = (grid.width - 16) / 3
      const art = row < 92 ? (this.locale === 'en-US' && cardWidth < 94 ? 20 : Math.min(40, Math.floor(cardWidth / 3))) : Math.min(88, Math.floor(cardWidth - 12), row - 58)
      this.atlasRowHeight = row; this.atlasArtSize = Math.max(20, art)
     })
    })
   }
  }
 }
 // END atlas viewport layout
 export default {
  mixins: [atlasViewportLayout],
  components: { AppMeta, AppIcon },
  props: { appearance: { type: Object, default: null } },
  data() { return { studyOwner: '', studyLoadToken: 0, avatarSource: CLINIC_AVATAR_INITIAL, avatarRequest: 0, progress: freshWorkshop(), screen: 'hall', readingReturn: null, cabinetReviewSerial: 0, readingNavigationPending: false, cabinetArrivalId: '', drawerScrollId: '', routeId: '', targetHerbId: '', filter: 'all', atlasSearchOpen: false, search: '', dialogDrawerId: '', selectedHerbId: '', panel: '', saveFailed: false, journey: freshJourney(), hintOpen: false, detailMoreOpen: false, active: true, homecomingHerbId: '', homecomingSerial: 0, homecomingFading: false, homecomingTimer: null, homecomingClearTimer: null, quizScrollTop: 0, trailMapOpen: false, routeIntroOpen: false, routeStoryOpen: false, seasonId: seasonForMonth(new Date().getMonth() + 1) } },
  computed: {
   accountOwner() { return accountState.user?.id || '' },
   avatar() { return { ...clinicAvatar(this.appearance, this.level.index), src: this.avatarSource } },
   avatarLabel() { return tr('小馆人物 · 第', 'Hall character · Level ') + this.level.index + tr('阶', '') + (this.level.index === 5 ? tr(' · 中医大师形象', ' · Traditional medicine master') : '') },

   outings() { return explorationItinerary(this.journey, this.progress) }, outingsDone() { return this.outings.filter(item => item.complete).length },
   activeOuting() { return this.outings.find(item => !item.complete) || null },
   remainingHerb() { return this.herbs.find(herb => !this.isCollected(herb.id)) || null },
   gatheringOuting() { return this.activeOuting?.stage === 'gather' ? this.activeOuting : null },
   gatheringHerbName() { return this.gatheringOuting?.herb.name }, gatheringHerbId() { return this.gatheringOuting?.herb.id || '' },
   routeNameStory() { return ROUTE_NAME_STORIES[this.routeId] || null },
   trailOpening() { return TRAIL_OPENINGS[this.routeId] },
   homecomingHerb() { return this.herbs.find(herb => herb.id === this.homecomingHerbId) || null },
   homecomingVisible() { return Boolean(this.homecomingHerb && this.active && this.screen === 'hall' && !this.dialogDrawerId && !this.panel) },
   homecomingScope() { return this.homecomingVisible ? this.homecomingHerbId + ':' + this.homecomingSerial : '' },
   homecomingComplete() { return this.outings.some(outing => outing.herb.id === this.homecomingHerbId && outing.complete) },
   guideTitle() { return this.pendingGathering ? tr('接着刚才的脚步', 'Pick up where you left off') : this.activeOuting ? tr('第', 'Outing ') + (this.activeOuting.index + 1) + tr('程 · ', ' · ') + this.words(this.activeOuting.chapter.title) : tr('六程已走完，继续逛小馆', 'Six outings complete. Keep exploring.') },
   guideCopy() {
    if (this.pendingGathering) return this.answered ? tr('刚才的作答已保存，可以接着往下走。', 'Your answer is saved. Continue whenever you are ready.') : tr('刚才那道题还在，不必重新找路线。', 'Your unfinished question is saved. No need to find the trail again.')
    if (this.activeOuting) return this.activeOuting.stage === 'gather' ? tr('故事读完了。现在去找', 'Story complete. Now find ') + this.words(this.activeOuting.herb.name) + tr('，答对后带回药柜。', ' and bring it home after identifying it.') : this.activeOuting.stage === 'cabinet' ? this.words(this.activeOuting.herb.name) + tr('已经采到，回药柜看看这味药，完成这一程手记。', ' is collected. Visit its entry to finish this notebook page.') : this.words(this.activeOuting.invitation)
    return this.remainingHerb ? tr('手记已齐，药柜还有新发现。下一味可以去认识', 'Your notebook is complete; the cabinet still holds discoveries. Meet ') + this.words(this.remainingHerb.name) + '。' : tr('百草已入馆，可以温习、翻医案，或回手记重走喜欢的一程。', 'Your atlas is complete. Review, read cases or revisit a favorite outing.')
   },
   guideAction() { return this.pendingGathering ? this.answered && this.answerCorrect && this.run.mode === 'gather' ? tr('把药草带回药柜 →', 'Bring the herb home →') : tr('继续刚才的题目 →', 'Resume your question →') : this.activeOuting ? this.outingAction(this.activeOuting) : this.remainingHerb ? tr('再认识一味药 →', 'Meet another herb →') : tr('去案台读医案 →', 'Read a case →') },
   guideSteps() { const outing = this.activeOuting; return outing ? [{ id: 'story', label: tr('① 听故事', '1 Story'), done: outing.story, current: outing.stage === 'story' }, { id: 'gather', label: tr('② 寻', '2 Find ') + this.words(outing.herb.name), done: outing.gathered, current: outing.stage === 'gather' }, { id: 'cabinet', label: tr('③ 回药柜', '3 Cabinet'), done: outing.gathered && outing.cabinet, current: outing.stage === 'cabinet' }] : [] },
   locale() { return localeState.current }, herbs() { return CLINIC_HERBS }, stages() { return CLINIC_LEVELS },
   season() { return SEASONAL_FOOD.find(item => item.id === this.seasonId) || SEASONAL_FOOD[0] },
   run() { return this.progress.run }, pending() { return Boolean(this.run && this.run.index < this.run.questions.length) },
   pendingGathering() { return this.pending && this.run.mode === 'gather' },
   cabinetReview() { return [this.run, ...(this.progress.pausedRuns || [])].find(run => run?.mode === 'review' && run.serial === this.cabinetReviewSerial) || null },
   reviewRun() { return pendingWorkshopRun(this.progress, 'review') },
   playerActionTitle() { return this.reviewRun ? tr('继续学习', 'Continue learning') : tr('开始学习', 'Start learning') },
   level() { return workshopLevel(this.progress) }, question() { return clinicQuestion(this.run) },
   answered() { return Boolean(this.run && this.run.answers.length > this.run.index) },
   selectedAnswer() { return this.run?.answers[this.run.index] }, answerCorrect() { return this.answered && this.selectedAnswer === this.question?.answer },
   roundCorrect() { return this.run ? this.run.answers.filter((answer, i) => answer === clinicQuestion(this.run, i).answer).length : 0 },
   regions() { return HERB_DRAWERS.map(region => { const herbs = CLINIC_HERBS.filter(herb => herb.drawer === region.id); return { ...region, herbs, found: herbs.filter(herb => this.isCollected(herb.id)).length } }) },
   routes() { return GATHERING_ROUTES.map(route => { const herbs = routeHerbs(route.id); return { ...route, herbs, found: herbs.filter(herb => this.isCollected(herb.id)).length } }) },
   clues() { return HERB_CLUES }, routeStops() { return this.selectedRoute?.herbs || [] },
   selectedRoute() { return this.routes.find(route => route.id === this.routeId) || null },
   dialogRegion() { return this.regions.find(region => region.id === this.dialogDrawerId) || null },
   drawerScrollTarget() { const index = !this.panel && !this.selectedHerbId && this.dialogRegion ? this.dialogRegion.herbs.findIndex(herb => herb.id === this.cabinetArrivalId) : -1; return index > 1 ? 'drawer-herb-' + this.cabinetArrivalId : '' },
   selectedHerb() { return CLINIC_HERBS.find(herb => herb.id === this.selectedHerbId) || null },
   detailPurpose() { return this.selectedHerb?.overview || this.selectedHerb?.forms[0]?.use || null },
   dialogTitle() { return this.panel === 'guide' ? tr('师傅带你游学', 'Explore with your mentor') : this.panel === 'rules' ? tr('小馆怎么玩', 'How the hall works') : this.panel === 'levels' ? tr('药徒进阶', 'Apprentice titles') : this.panel === 'notebook' ? tr('游学手记 · 六程故事', 'Notebook · six story outings') : this.words(this.selectedHerb?.name || this.dialogRegion?.name) },
   atlasHerbs() { const query = this.search.trim().toLowerCase(); return CLINIC_HERBS.filter(herb => (this.filter === 'all' || herb.drawer === this.filter) && (!query || [herb.id, herb.name.zh, herb.name.en].some(name => name.toLowerCase().includes(query)))) }
  },
  mounted() { this.refreshAvatar(); this.refreshJourney(); this.loadStudyProgress() },
  watch: { accountOwner() { this.loadStudyProgress() }, routeId() { this.routeStoryOpen = false }, homecomingScope() { this.startHomecomingNotice() } },
  beforeUnmount() { this.active = false; this.studyLoadToken++; this.avatarRequest++; this.cancelHomecomingTimers() },
  methods: {
   loadStudyProgress() {
    const owner = this.accountOwner, token = ++this.studyLoadToken
    this.studyOwner = owner; this.closeCabinet(); this.screen = 'hall'; this.readingReturn = null
    try {
     const loaded = readStudyProgress(platformStudyStorage, owner); this.progress = loaded.progress; this.saveFailed = false
     if (!this.pending && this.run?.mode === 'review') this.screen = 'summary'
     if (loaded.needsImport) confirmLegacyStudy(platformStudyStorage, owner, options => uni.showModal(options), this.locale === 'en-US', () => this.active && token === this.studyLoadToken && this.accountOwner === owner).then(progress => {
      if (!this.active || token !== this.studyLoadToken || this.accountOwner !== owner) return
      this.progress = progress; this.screen = !this.pending && this.run?.mode === 'review' ? 'summary' : 'hall'
     }).catch(() => { if (this.active && token === this.studyLoadToken && this.accountOwner === owner) this.saveFailed = true })
    } catch { this.progress = freshWorkshop(); this.saveFailed = true }
   },
   refreshAvatar() { const request = ++this.avatarRequest; loadClinicAvatarImage().then(src => { if (request === this.avatarRequest) this.avatarSource = src }) },
   avatarImageFailed() { this.avatarSource = CLINIC_AVATAR_FALLBACK },
   tr, questionAt: clinicQuestion, routeFor: routeForHerb,
   announceHomecoming(id) { this.homecomingHerbId = id; this.homecomingSerial++; this.homecomingFading = false },
   cancelHomecomingTimers() { clearTimeout(this.homecomingTimer); clearTimeout(this.homecomingClearTimer); this.homecomingTimer = null; this.homecomingClearTimer = null },
   startHomecomingNotice() {
    this.cancelHomecomingTimers(); this.homecomingFading = false
    const scope = this.homecomingScope
    if (!scope) return
    this.homecomingTimer = setTimeout(() => {
     if (this.homecomingScope !== scope) return
     this.homecomingFading = true
     this.homecomingClearTimer = setTimeout(() => { if (this.homecomingScope !== scope) return; this.homecomingHerbId = ''; this.cancelHomecomingTimers() }, 300)
    }, 5000)
   },
   pause() { if (this.screen === 'quiz') this.commit(rememberGathering(this.progress)); this.active = false; this.cancelHomecomingTimers(); this.homecomingFading = false; this.closeCabinet() },
   openPlayerActivity() { this.beginReview() },
   herbActivity(id) { return pendingWorkshopRun(this.progress, 'gather', id) },
   needsPractice(id) { return herbNeedsPractice(this.progress, id) },
   encounterState(id) { const collected = this.isCollected(id), current = this.progress.gatherFocus === id; return { current, collected, status: collected ? tr('已收集', 'Collected') : tr('待收集', 'To collect'), action: current ? tr('继续答题', 'Continue') : collected ? tr('查看介绍', 'Read introduction') : tr('开始答题', 'Start') } },
   herbOrdinal(id) { return routeHerbs(routeForHerb(id)?.id).findIndex(herb => herb.id === id) + 1 },
   pauseQuiz() { const id = this.pendingGathering ? this.question.herb.id : '', route = routeForHerb(id); this.commit(pauseWorkshop(this.progress)); if (route) { this.routeId = route.id; this.targetHerbId = id }; this.go(route ? 'route' : 'hall'); if (route && this.encounterState(id).current) this.focusEncounter(id) },
   words(value) { return clinicText(value, this.locale) }, isCollected(id) { return this.progress.collected.includes(id) },
   routeTopic(id) { const topics = { bamboo: ['脾胃与消化', 'Digestion & qi'], stream: ['养血与祛湿', 'Blood & dampness'], cloud: ['解表与清热', 'Exterior & heat'], pine: ['理气、安神与化痰', 'Qi, rest & phlegm'], meadow: ['活血、温里与收涩', 'Circulation, warmth & restraint'] }; const text = topics[id]; return text ? tr(text[0], text[1]) : '' },
   drawerFor(herb) { return HERB_DRAWERS.find(region => region.id === herb.drawer) },
   herbImageSource: clinicHerbImageSource,
   sprite: clinicHerbImageStyle,
   commit(next) { if (this.studyOwner !== this.accountOwner) { this.loadStudyProgress(); return } if (next === this.progress) return; this.progress = next; try { saveStudyProgress(platformStudyStorage, this.studyOwner, next); this.saveFailed = false } catch { this.saveFailed = true } },
   act(action) { this.commit(workshopAction(this.progress, { revision: this.run?.revision || 0, ...action })) },
   closeCabinet() { this.drawerScrollId = ''; this.cabinetArrivalId = ''; this.dialogDrawerId = ''; this.selectedHerbId = ''; this.panel = '' },
   closeOverlay() { const wasOpen = Boolean(this.dialogDrawerId || this.panel); this.closeCabinet(); return wasOpen },
   openGuide() { this.closeCabinet(); this.panel = 'guide' },
   go(screen) { if (!['hall', 'map', 'route', 'quiz', 'summary', 'atlas'].includes(screen)) return; if (this.screen === 'quiz' && screen !== 'quiz') this.commit(rememberGathering(this.progress)); this.closeCabinet(); this.hintOpen = false; this.routeIntroOpen = false; this.screen = screen; uni.pageScrollTo({ scrollTop: 0, duration: 0 }) },
   openCollectedDrawer(id) { const herb = CLINIC_HERBS.find(item => item.id === id); if (!herb) return; if (this.isCollected(id)) this.announceHomecoming(id); this.go('hall'); this.openDrawer(herb.drawer); this.cabinetArrivalId = this.isCollected(id) ? id : ''; this.readHerb(id) },
   showHerbDrawer(id) { const herb = CLINIC_HERBS.find(item => item.id === id); if (!herb) return; this.go('hall'); this.openDrawer(herb.drawer); this.cabinetArrivalId = id; this.focusDrawerHerb(id) },
   openDrawer(id) { if (!HERB_DRAWERS.some(region => region.id === id)) return; this.drawerScrollId = ''; this.panel = ''; this.dialogDrawerId = id; this.selectedHerbId = '' },
   focusDrawerHerb(id) {
    // The scroll view resets its initial scrollTop on mount. Apply the target afterwards.
    this.$nextTick(() => this.$nextTick(() => {
     if (this.screen === 'hall' && !this.panel && !this.selectedHerbId && this.cabinetArrivalId === id) this.drawerScrollId = this.drawerScrollTarget
    }))
   },
   readHerb(id) { const herb = CLINIC_HERBS.find(item => item.id === id); if (!herb) return; this.drawerScrollId = ''; this.act({ type: 'read', herbId: id }); this.panel = ''; this.detailMoreOpen = false; this.dialogDrawerId = herb.drawer; this.selectedHerbId = id },
   setSearch(event) { this.search = String(event.detail.value || '').slice(0, 64) },
   returnToReading() {
    const source = this.readingReturn, snapshot = normalizeReadingReturn(source)
    if (!snapshot || this.readingNavigationPending) return
    this.readingNavigationPending = true; clinicReadingContext.restore = snapshot
    uni.navigateTo({ url: snapshot.route, success: () => { this.readingNavigationPending = false; if (this.readingReturn === source) this.readingReturn = null }, fail: () => { this.readingNavigationPending = false; if (clinicReadingContext.restore === snapshot) clinicReadingContext.restore = null; uni.showToast({ title: tr('暂时未能返回，请再试一次。', 'Could not return. Please try again.'), icon: 'none' }) } })
   },
   openCasebook() { this.readingReturn = null; this.closeCabinet(); uni.navigateTo({ url: '/pages/casebook/casebook' }) },
   refreshSeason() { this.active = true; this.refreshAvatar(); this.seasonId = seasonForMonth(new Date().getMonth() + 1); this.refreshJourney(); if (clinicStudyTarget.cabinet) { const id = clinicStudyTarget.cabinet; clinicStudyTarget.cabinet = ''; this.readingReturn = clinicReadingContext.origin?.herbId === id ? normalizeReadingReturn(clinicReadingContext.origin.snapshot) : null; clinicReadingContext.origin = null; this.openCollectedDrawer(id) } else if (clinicStudyTarget.herb) { const herb = clinicStudyTarget.herb; clinicStudyTarget.herb = ''; this.seekHerb(herb) } },
   refreshJourney() { try { this.journey = restoreJourney(uni.getStorageSync(JOURNEY_STORAGE_KEY)) } catch { this.journey = freshJourney() } },
   openJourney(chapter) { this.closeCabinet(); uni.navigateTo({ url: '/pages/journey/journey' + (typeof chapter === 'string' ? '?chapter=' + encodeURIComponent(chapter) : '') }) },
   openGarden() { this.closeCabinet(); return openOwnGarden() },
   openNotebook() { this.closeCabinet(); this.panel = 'notebook' },
   outingAction(outing) { return outing.stage === 'story' ? tr('跟师傅继续故事 →', 'Continue the story →') : outing.stage === 'gather' ? tr('出发寻找', 'Set out for ') + this.words(outing.herb.name) + ' →' : outing.stage === 'cabinet' ? tr('回药柜看看', 'Visit the entry for ') + this.words(outing.herb.name) + ' →' : tr('回看这味本草 ›', 'Revisit the herb entry ›') },
   openOuting(outing) { if (!outing?.unlocked) return; if (outing.stage === 'story') this.openJourney(outing.chapter.id); else if (outing.stage === 'gather') this.seekHerb(outing.herb.id); else { this.openCollectedDrawer(outing.herb.id) } },
   followGuide() { if (this.pendingGathering) { if (this.answered && this.answerCorrect) this.bringHome(); else if (this.answered) this.retryEncounter(); else this.go('quiz') } else if (this.activeOuting) this.openOuting(this.activeOuting); else if (this.remainingHerb) this.seekHerb(this.remainingHerb.id); else this.openCasebook() },
   openSeasonal() { this.closeCabinet(); uni.navigateTo({ url: '/pages/seasonal/seasonal' }) },
   openRoute(id) { if (!GATHERING_ROUTES.some(route => route.id === id)) return; this.routeId = id; this.targetHerbId = ''; this.go('route') },
   backToGroups() { this.routeId = ''; this.targetHerbId = ''; this.go('map') },
   seekHerb(id) { const route = routeForHerb(id); if (!route) return; this.routeId = route.id; this.targetHerbId = id; this.go('route'); if (this.needsPractice(id)) this.focusEncounter(id) },
   focusEncounter(id) {
    const route = this.routeId
    this.$nextTick(() => {
     if (this.screen !== 'route' || this.routeId !== route || this.targetHerbId !== id) return
     const query = uni.createSelectorQuery().in(this)
     query.select('#encounter-' + id).boundingClientRect(); query.selectViewport().scrollOffset()
     query.exec(result => {
      if (this.screen !== 'route' || this.routeId !== route || this.targetHerbId !== id) return
      const rect = result?.[0], viewport = result?.[1]
      if (Number.isFinite(rect?.top) && Number.isFinite(viewport?.scrollTop)) uni.pageScrollTo({ scrollTop: Math.max(0, rect.top + viewport.scrollTop - 12), duration: 0 })
     })
    })
   },
   beginEncounter(id) {
    if (!CLINIC_HERBS.some(herb => herb.id === id)) return
    if (this.encounterState(id).current) { this.practiceHerb(id); return }
    if (this.isCollected(id)) { this.readHerb(id); return }
    this.practiceHerb(id)
   },
   openEncounter(next, id) { this.commit(next); if (this.pendingGathering && this.question.herb.id === id) { this.quizScrollTop = 0; this.go('quiz') } },
   herbStudyAction(id) { return this.isCollected(id) || this.herbActivity(id) || this.needsPractice(id) ? tr('继续答题，认识该药草', 'Continue answering · learn this herb') : tr('去寻百草，认识它 →', 'Meet this herb on its trail →') },
   continueHerb(id) { if (this.isCollected(id) || this.herbActivity(id) || this.needsPractice(id)) this.practiceHerb(id); else this.seekHerb(id) },
   practiceHerb(id) { if (CLINIC_HERBS.some(herb => herb.id === id)) this.openEncounter(practiceGathering(this.progress, id), id) },
   beginReview() {
    let next = startReview(this.progress)
    const run = next.run, question = clinicQuestion(run)
    if (run?.mode === 'review' && question && run.answers.length > run.index && run.answers[run.index] !== question.answer) next = workshopAction(next, { type: 'retry', serial: run.serial, index: run.index, revision: run.revision || 0 })
    this.cabinetReviewSerial = 0
    if (next !== this.progress) { this.commit(next); this.quizScrollTop = 0 }; if (this.pending) this.go('quiz')
   },
   returnToReview() { const review = this.cabinetReview; if (!review) return; if (review.index === review.questions.length) { this.cabinetReviewSerial = 0; this.go('summary') } else this.beginReview() },
   retryReview(serial, index, revision = 0) { const previous = this.progress; this.act({ type: 'retry', serial, index, revision }); if (this.progress !== previous) { this.hintOpen = false; this.go('quiz') } },
   rememberQuizScroll(event) { const top = event?.detail?.scrollTop; if (Number.isFinite(top) && top >= 0) this.quizScrollTop = top },
   answer(option, serial, index, revision = 0) { const next = workshopAction(this.progress, { type: 'answer', option, serial, index, revision }); if (next !== this.progress) this.commit(rememberGathering(next)) },
   advance(serial, index, revision = 0) { const previous = this.progress; const route = this.question ? routeForHerb(this.question.herb.id) : null; this.act({ type: 'advance', serial, index, revision }); if (previous === this.progress) return; this.hintOpen = false; this.quizScrollTop = 0; if (!this.pending) { if (this.run.mode === 'review') this.go('summary'); else { this.routeId = route.id; this.targetHerbId = ''; this.go('route') } } },
   bringHome() {
    if (!this.answered || !this.answerCorrect) return
    const id = this.question.herb.id, reviewSerial = this.run.mode === 'review' ? this.run.serial : 0, next = workshopAction(workshopAction(this.progress, { type: 'collect', serial: this.run.serial, index: this.run.index, revision: this.run.revision || 0 }), { type: 'advance', serial: this.run.serial, index: this.run.index, revision: this.run.revision || 0 })
    if (next === this.progress) return
    this.commit(next); this.openCollectedDrawer(id); this.cabinetReviewSerial = reviewSerial
   },
   retryEncounter() {
    if (!this.answered || this.answerCorrect || this.run.mode !== 'gather') return
    const id = this.question.herb.id
    this.commit(pauseWorkshop(this.progress)); this.seekHerb(id)
   },
   endReview() {
    const review = this.reviewRun
    if (!review) return
    const serial = review.serial, index = review.index, answered = review.answers.length, revision = review.revision || 0
    uni.showModal({ title: tr('结束本轮学习？', 'End this learning round?'), content: tr('本轮答题进度会结束，已得修习值和已收集药草保留。之后可重新开始学习。', 'This round will end. Earned XP and collected herbs stay saved. You can start another learning round later.'), confirmText: tr('结束学习', 'End learning'), cancelText: tr('保留进度', 'Keep progress'), success: result => {
     const current = this.reviewRun
     if (!result.confirm || !current || current.serial !== serial || current.index !== index || current.answers.length !== answered || (current.revision || 0) !== revision) return
     const active = this.run?.serial === serial
     if (active) this.act({ type: 'leave', serial, index })
     else this.commit({ ...this.progress, pausedRuns: this.progress.pausedRuns.filter(run => run.serial !== serial) })
     if (active && this.screen === 'quiz') this.go('hall')
    } })
   },
   leaveRun() {
    if (!this.pending) return
    const serial = this.run.serial, index = this.run.index, revision = this.run.revision || 0
    uni.showModal({ title: tr('结束这次答题？', 'End this round?'), content: tr('已采药材和修习值会保留。想保留题目，请取消后点', 'Collected herbs and XP stay saved. To keep this question, cancel and choose ') + (this.run.mode === 'gather' ? tr('「返回选药」。', 'Choose another.') : tr('「暂停学习」。', 'Pause learning.')), confirmText: tr('结束本次', 'End round'), cancelText: tr('继续保留', 'Keep it'), success: result => { if (!result.confirm || this.run?.serial !== serial || this.run.index !== index || (this.run.revision || 0) !== revision) return; const mode = this.run.mode, route = this.question && routeForHerb(this.question.herb.id); this.act({ type: 'leave', serial, index }); if (mode === 'gather' && route) { this.routeId = route.id; this.go('route') } else this.go('hall') } })
   },
   copySource(herb) { uni.setClipboardData({ data: herb.url + (herb.extraUrl ? '\n' + herb.extraUrl : ''), showToast: false, success: () => uni.showToast({ title: tr('知识来源链接已复制', 'Source link copied'), icon: 'none' }), fail: () => uni.showToast({ title: tr('未能复制，请重试', 'Could not copy. Try again.'), icon: 'none' }) }) }
  }
 }
</script>

<style scoped>
 .workshop { max-width: 560px; margin: 0 auto; padding: 8px 12px 16px; color: #46372b; font-size: 14px; line-height: 1.6; box-sizing: border-box; }
 .workshop view, .workshop button { box-sizing: border-box; }.workshop text { overflow-wrap: anywhere; }.workshop button { font-family: inherit; font-size: 14px; line-height: 1.5; min-height: 48px; margin: 0; cursor: pointer; }.workshop button::after { border: 0; }.workshop button:focus-visible { outline: 3px solid #204f3e; outline-offset: 2px; }
 .toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 40px; }.text-button { display: flex; align-items: center; background: transparent; padding: 5px 0; margin: 0; color: #204f3e; text-align: left; border: 0; font-size: 12px !important; }.back-hall { color: #847461; }.small { display: block; font-size: 11px; color: #847461; line-height: 1.7; }.save-notice { padding: 8px 12px; border: 1px solid #bd9555; background: #fff8e7; border-radius: 8px; font-size: 12px; }
 .player-strip { display: flex; align-items: center; gap: 8px; padding: 7px 2px 10px; }.avatar { position: relative; overflow: hidden; width: 36px; height: 42px; flex-shrink: 0; background: #fff8e7; border: 1px solid #bd9555; border-radius: 50%; }.avatar-sheet { position: absolute; width: 500%; height: 900%; max-width: none; }.player-info { flex: 1; min-width: 0; margin: 0 !important; padding: 0; line-height: 1.4; text-align: left; background: transparent; color: #46372b; }.player-name { display: block; font-size: 14px; font-weight: 700; }.player-info .small { font-size: 10px; }.xp-track { height: 4px; border-radius: 4px; background: #e5ddcf; margin-top: 4px; overflow: hidden; }.xp-fill { height: 100%; background: #507957; border-radius: inherit; transition: width .3s; }.xp-caption { display: block; font-size: 10px; line-height: 1.4; margin-top: 3px; color: #847461; }.quiz-entry { flex-shrink: 0; border: 1px solid #bd9555; background: #fff8e7; border-radius: 10px; color: #754c2e; padding: 6px 12px; }.leave-quiz { color: #847461; }
 .hall, .map { position: relative; height: 490px; overflow: hidden; border: 1px solid #bd9555; border-radius: 15px; background: #e9d0a4; }.scene-art { position: absolute; top: 0; left: 0; width: 100%; height: 100%; }.hall-sign { position: absolute; top: 5.8%; left: 32%; width: 36%; text-align: center; font-size: 19px; font-weight: 700; line-height: 1.3; color: #654026; }.hall-cabinet { position: absolute; left: 11.5%; top: 16.1%; width: 77%; height: 42%; display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); grid-template-rows: repeat(4,minmax(48px,1fr)); gap: 3px; padding: 3px; background: #724a2e; border: 2px solid #70492f; border-radius: 3px; }.category-drawer { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; padding: 3px 1px; background: #b48554; border: 1px solid #e5be85; border-bottom: 4px solid #87603c; border-radius: 3px; color: #fff7df; box-shadow: inset 0 1px 0 #cba575; }.category-name { font-size: 12px; font-weight: 600; line-height: 1.2; }.category-count { display: block; font-size: 9px; line-height: 1.4; color: #f7e1b9; margin-top: 1px; }.drawer-handle { height: 4px; width: 13px; border: 1px solid #dbc08c; border-radius: 0 0 4px 4px; margin-top: 2px; }.drawer-complete { background: #637c53; border-color: #afc195; border-bottom-color: #45593d; }.mentor-note { position: absolute; left: 5%; top: 59%; width: 53%; padding: 11px; background: #fff8e7; border: 1px solid #bb935c; border-radius: 12px 12px 3px 12px; font-size: 12px; box-shadow: 0 4px 12px #583e2419; }.mentor-note > text { display: block; }.mentor-title { font-weight: 700; color: #754c2e; margin-bottom: 4px; }
 .primary, .secondary { display: flex; align-items: center; justify-content: center; width: 100%; margin: 10px 0 0 !important; padding: 10px 12px; border: 1px solid transparent; border-radius: 10px; font-weight: 600; text-align: center; }.primary { color: #fff; background: #204f3e; }.secondary { color: #754c2e; background: #fff8e7; border-color: #cdb088; }.game-nav { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 6px; margin-top: 9px; }.game-nav button { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; padding: 10px 3px; border: 1px solid #cdb088; border-radius: 10px; background: #fff8e7; color: #754c2e; font-weight: 700; }.game-nav .current { background: #e8f3ed; border-color: #507957; color: #426c49; }.nav-caption { font-weight: 400; font-size: 10px; margin-top: 2px; color: #847461; }.footer { display: block; text-align: center; color: #847461; font-size: 10px; margin: 9px 0 0; }
 .map-title { position: absolute; top: 2%; left: 5%; background: #fff8e7ed; padding: 5px 10px; border: 1px solid #bd9555; border-radius: 8px; font-size: 13px; font-weight: 600; }.route-pin { position: absolute; transform: translate(-50%,-50%); padding: 7px 10px; background: #fff8e7ed; border: 2px solid #8c7247; border-radius: 12px; box-shadow: 0 4px 0 #66523c25; width: 106px; color: #46372b; font-weight: 700; }.route-pin > text { display: block; }.route-count { color: #507957; font-size: 10px; font-weight: 400; margin-top: 3px; }
 .paper { margin: 10px 0; background: #fff8e7; border: 1px solid #cdb088; border-radius: 14px; padding: 20px; }.eyebrow { display: block; font-size: 11px; color: #847461; }.page-title { display: block; margin: 4px 0 8px; font-size: 24px; line-height: 1.5; font-weight: 700; }.route-heading { padding: 16px; }.route-heading .back-map { margin-top: 5px; }.encounter-card { display: flex; align-items: center; gap: 12px; padding: 15px; width: 100%; margin: 9px 0 !important; background: #fffaf0; border: 1px solid #d9c4a3; border-radius: 12px; color: #46372b; text-align: left; }.encounter-card > view { flex: 1; min-width: 0; }.stop-number { font-size: 23px; font-family: Georgia,serif; color: #b29b7a; flex-shrink: 0; }.encounter-name { display: block; font-weight: 600; }.encounter-known { background: #eff5ec; border-color: #b6c9ac; }.encounter-target { border: 2px solid #204f3e; }.trail-arrow { color: #a48960; font-size: 23px; }.route-footnote { display: block; color: #847461; font-size: 10px; margin: 12px 6px; }
 .question-heading { display: flex; gap: 8px; justify-content: space-between; align-items: center; margin-top: -6px; }.question-heading .eyebrow { flex: 1; }.question-progress { display: block; color: #507957; font-size: 12px; }.question-prompt { display: block; margin: 22px 0 26px; font-size: 18px; line-height: 1.85; }.answer-option { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 50px !important; margin: 10px 0 0 !important; border: 1px solid #cdb088; border-radius: 8px; background: #fffcf4; color: #46372b; text-align: left; padding: 11px 14px; }.option-letter { color: #ad8b5d; flex-shrink: 0; }.option-name { flex: 1; min-width: 0; }.answer-option[disabled] { opacity: 1; color: #746856; background: #faf5e9; }.answer-option.answer-correct { background: #e6f0df; border-color: #789665; color: #3f653c; }.answer-option.answer-wrong { background: #f5e0d8; border-color: #b87e6b; color: #985d4f; }.answer-mark { font-weight: 700; font-size: 19px; }.question-tip { margin-top: 18px; }.answer-feedback { display: flex; flex-direction: column; gap: 8px; margin: 16px 0; padding: 14px; border: 1px solid #c5d7b8; border-radius: 10px; background: #eff5e9; color: #456740; font-size: 12px; }.feedback-title { font-size: 15px; font-weight: 700; }.feedback-wrong { background: #f9efe4; border-color: #dac0a4; color: #805d3d; }.review-source { line-height: 1.7; }.summary-paper { text-align: center; }.summary-score { display: block; font-size: 60px; font-family: Georgia,serif; color: #507957; margin: 20px 0 0; }.summary-xp { display: block; font-size: 24px; color: #204f3e; margin-bottom: 16px; }.summary-answers { display: flex; flex-direction: column; gap: 7px; padding: 18px 0; text-align: left; font-size: 12px; }
 .atlas-paper { padding: 17px; }.atlas-progress { display: block; font-size: 12px; color: #507957; margin: 8px 0 14px; }.atlas-search { display: flex; gap: 8px; align-items: center; padding: 8px 10px; border: 1px solid #d9c4a3; border-radius: 8px; background: #fffcf4; }.atlas-search input { flex: 1; min-width: 0; height: 30px; font-size: 13px; }.filter-scroll { white-space: nowrap; width: 100%; margin: 12px 0; }.filters { display: inline-flex; gap: 6px; padding: 2px; }.filter { flex-shrink: 0; padding: 7px 10px; background: #f1e8d8; border: 1px solid #d9c4a3; border-radius: 7px; color: #847461; font-size: 12px !important; }.filter.selected { color: #426c49; border-color: #89a57f; background: #e8f3e4; }.atlas-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; }.specimen { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; padding: 14px 7px; border: 1px solid #bdd0af; border-radius: 9px; background: #f0f4e9; color: #46372b; }.specimen-category { font-size: 10px; color: #847461; }.specimen-name { display: block; font-size: 19px; font-weight: 600; margin: 6px 0; }.specimen-status { font-size: 10px; color: #507957; line-height: 1.7; }.herb-art { position: relative; width: 76px; height: 76px; margin: 12px 0 2px; overflow: hidden; border-radius: 8px; background: #fff; flex-shrink: 0; }.herb-art > image { position: absolute; width: 300%; height: 300%; max-width: none; }.specimen-seal { display: flex; align-items: center; justify-content: center; width: 76px; min-height: 76px; padding: 8px; margin: 12px 0 2px; border: 1px solid #c8bc9f; border-radius: 8px; font-size: 18px; color: #847150; line-height: 1.5; }.specimen-locked { border-color: #d9c4a3; background: #eee7d8; }.specimen-locked .herb-art { opacity: .4; filter: grayscale(1); }.specimen-locked .specimen-seal { opacity: .5; }.specimen-locked .specimen-status, .specimen-locked .specimen-name { color: #9c8e79; }.empty-search { display: block; padding: 24px 0; font-size: 13px; color: #847461; }
 .cabinet-overlay { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 12px; box-sizing: border-box; }.cabinet-mask { position: absolute; top: 0; right: 0; bottom: 0; left: 0; background: rgba(50,39,27,.48); }.cabinet-dialog { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 560px; height: 80vh; max-height: 730px; border: 1px solid #bd9555; border-radius: 16px; background: #fff8e7; overflow: hidden; box-shadow: 0 18px 60px #32271b33; }.dialog-header { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px 8px 18px; border-bottom: 1px solid #ddcbaa; }.dialog-title { min-width: 0; font-size: 20px; font-weight: 700; }.close-cabinet { justify-content: center; flex-shrink: 0; width: 48px; font-size: 26px !important; color: #847461; }.dialog-scroll { flex: 1; height: 0; min-height: 0; overscroll-behavior: contain; }.dialog-content { padding: 16px 18px 24px; }.drawer-list { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; margin-top: 14px; }.drawer-herb { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; min-height: 105px !important; padding: 12px 8px; background: #eee0c6; border: 1px solid #c7a97a; border-bottom: 5px solid #b59666; border-radius: 5px; color: #79664b; font-size: 18px !important; }.herb-collected { background: #eaf2e1; border-color: #a7bb94; border-bottom-color: #8caa78; color: #426c49; }.detail-status { display: block; margin: 12px 0 8px; color: #507957; font-size: 12px; }.detail-nature { display: block; font-size: 12px; color: #847461; }.detail-question { display: block; margin: 14px 0; font-size: 20px; line-height: 1.8; }.detail-overview { display: block; font-size: 14px; line-height: 1.9; }.form-comparison { display: flex; flex-direction: column; gap: 5px; padding: 12px; margin: 10px 0; background: #f6eddc; border: 1px solid #ddcbaa; border-radius: 8px; font-size: 13px; }.rule-title { display: block; font-weight: 700; margin-bottom: 5px; }.detail-caution { display: block; margin-top: 18px; font-size: 12px; color: #987454; }.source-button { margin-top: 10px; line-height: 1.8; }.rule-step { display: flex; gap: 12px; margin: 4px 0 22px; font-size: 13px; }.rule-step > view { min-width: 0; }.rule-number { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 30px; height: 30px; border-radius: 50%; background: #e8f1e1; color: #507957; font-weight: 700; }.safety-note { margin-top: 14px; }.level-total { display: block; color: #507957; font-size: 18px; margin-bottom: 8px; }.level-stage { padding: 16px; margin: 12px 0; background: #f6eddc; border: 1px solid #ddcbaa; border-radius: 10px; }.level-current { background: #e8f1e1; border-color: #a7bb94; }
 .locale-en .hall { height: 640px; }.locale-en .category-name { font-family: inherit; font-size: 11px; letter-spacing: 0; }.locale-en .category-count { font-size: 8px; }.locale-en .hall-sign { font-size: 15px; }.locale-en .mentor-note { top: 61%; font-size: 12px; }.locale-en .route-pin { width: 112px; font-size: 12px; }.locale-en .map-title { font-size: 11px; }.locale-en .game-nav button { font-size: 12px; }.locale-en .specimen-name { font-family: inherit; font-size: 16px; }.locale-en .specimen-seal { font-family: inherit; font-size: 13px; }
 @media (min-width: 680px) { .hall, .map, .locale-en .hall { height: 620px; }.category-name { font-size: 15px; }.category-count { font-size: 11px; }.mentor-note { padding: 16px; font-size: 15px; }.hall-sign { font-size: 25px; }.locale-en .category-name { font-size: 14px; }.locale-en .mentor-note { top: 59%; font-size: 14px; }.route-pin { width: 125px; }.paper { padding: 26px; } }
 @media (max-width: 350px) { .category-name { font-size: 11px; }.mentor-note { padding: 9px; font-size: 11px; }.hall-sign { font-size: 17px; }.player-name { font-size: 12px; }.quiz-entry { padding: 6px 9px; }.player-info .small { font-size: 9px; }.question-paper { padding: 16px; }.question-prompt { font-size: 16px; }.page-title { font-size: 22px; }.route-pin { width: 96px; font-size: 12px; }.locale-en .route-pin { width: 100px; font-size: 11px; }.locale-en .category-name { font-size: 10px; }.locale-en .mentor-note { font-size: 11px; }.locale-en .hall { height: 680px; }.atlas-paper { padding: 12px; } }
 .hall { height: 560px; }.workshop .season-entry { position: absolute; top: .8%; right: 3.2%; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; width: 26%; min-height: 56px; padding: 7px 8px; border: 1px solid #b79963; border-radius: 6px 18px 3px 12px; background: #fff8e7f2; color: #725136; text-align: left; line-height: 1.5; box-shadow: 0 2px 5px #513b231a; }.season-title { display: block; font-size: 13px; font-weight: 400; }.season-caption { display: block; font-size: 10px; color: #6d8261; }.mentor-title { font-size: 14px; line-height: 1.5; margin-bottom: 6px; }.mentor-copy { color: #66543e; line-height: 1.75; }.mentor-note .gather-entry { min-height: 48px; margin-top: 10px !important; padding: 10px 4px; font-size: 16px; font-weight: 600; }.mentor-note .casebook-entry { min-height: 48px; margin-top: 8px !important; padding: 10px 4px; font-size: 12px; font-weight: 400; background: #fffcf4; border-color: #b89c69; }.locale-en .mentor-note { top: 59%; }.locale-en .season-title { font-size: 10px; }.locale-en .season-caption { font-size: 9px; }.locale-en .mentor-note .gather-entry { font-size: 13px; }.locale-en .mentor-note .casebook-entry { font-size: 11px; }.guide-entry { color: #754c2e; }.guide-dialog { height: 400px; max-height: 76vh; }
 @media (max-width: 350px) { .workshop .season-entry { width: 28%; }.season-title { font-size: 12px; }.season-caption { font-size: 9px; }.mentor-title { font-size: 13px; } }
 @media (min-width: 680px) { .hall { height: 620px; } }

 
 .mentor-note .gather-entry, .mentor-note .casebook-entry { min-height: 48px; padding: 10px 4px; font-size: 16px; font-weight: 600; line-height: 1.5; }
 .locale-en .mentor-note .gather-entry, .locale-en .mentor-note .casebook-entry { font-size: 13px; }
 @media (max-width: 350px) { .mentor-note .gather-entry, .mentor-note .casebook-entry { font-size: 14px; }.locale-en .mentor-note .gather-entry, .locale-en .mentor-note .casebook-entry { font-size: 12px; } }
 .activity-caption { display: block; color: #8a8174; font-size: 9px; line-height: 1.4; padding-top: 4px; font-weight: 400; }
 .player-actions { flex: 0 0 92px; min-width: 0; text-align: center; }
 .workshop .player-actions .quiz-entry { display: flex; align-items: center; justify-content: center; width: 100%; height: 40px; min-height: 40px; box-sizing: border-box; padding: 0 4px; font-size: 13px; line-height: 1.35; text-align: center; }
 .player-action-label { display: block; max-width: 100%; line-height: 1.35; text-align: center; }
 .locale-en .player-actions { flex-basis: 112px; }.locale-en .player-actions .quiz-entry { font-size: 11px; }
 .homecoming-note { opacity: 1; transition: opacity .3s ease; pointer-events: none; }.homecoming-note.homecoming-fading { opacity: 0; }
 @media (prefers-reduced-motion: reduce) { .xp-fill, .homecoming-note { transition: none; } }
 .workshop { padding-bottom: 110px; }
 .game-nav { position: fixed; left: 50%; bottom: 8px; transform: translateX(-50%); width: calc(100% - 24px); max-width: 536px; z-index: 50; margin: 0; padding: 5px; background: #fffaf0; border: 1px solid #dec9a9; border-radius: 14px; box-shadow: 0 3px 16px #513b2320; }
 /* #ifdef H5 */
 .cabinet-overlay { bottom: var(--window-bottom, 50px); }
 .game-nav { bottom: calc(var(--window-bottom, 50px) + 8px); }
 /* #endif */
 .herb-distribution { margin: 20px 0; padding-top: 16px; border-top: 1px solid #ded8c6; }
 .distribution-title, .distribution-regions, .distribution-context { display: block; }
 .distribution-title { margin-bottom: 10px; color: #61583f; font-size: 16px; font-weight: 600; }
 .distribution-regions { font-size: 14px; line-height: 1.9; }
 .distribution-context { margin-top: 8px; color: #797564; font-size: 12px; line-height: 1.8; }
 .distribution-source { display: block; width: 100%; padding: 10px 0 0; text-align: left; white-space: normal; overflow-wrap: anywhere; font-size: 12px !important; line-height: 1.7; }

 .exploration-guide { margin: 0; padding: 0; }.guide-meta { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: #75644d; }.guide-title { display: block; font-size: 20px; font-weight: 700; line-height: 1.4; margin: 12px 0; }
 .guide-steps, .trail-steps, .outing-progress { display: flex; flex-wrap: wrap; gap: 6px; color: #75644d; font-size: 12px; }.guide-steps > text, .trail-steps > text { padding: 4px 7px; background: #f2e8d4; border-radius: 6px; }.guide-steps .step-current, .trail-steps .step-current { background: #e3eddc; color: #42663c; font-weight: 700; }.guide-steps .step-done { color: #42663c; }.guide-copy { display: block; font-size: 13px; line-height: 1.5; margin: 4px 0; }
 .exploration-guide .journey-entry { width: 100%; min-height: 44px; margin-top: 16px !important; padding: 10px 12px; font-size: 15px; line-height: 1.4; }.guide-links { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px; margin-top: 8px; }.guide-links button { min-height: 44px; padding: 4px 0; }.guide-links .notebook-entry { flex: 1; font-size: 13px !important; }.homecoming-note { position: absolute; left: 6%; right: 6%; bottom: 2%; padding: 6px 10px; background: #edf3e6f2; border: 1px solid #adbf9c; border-radius: 8px; color: #42663c; font-size: 11px; }
 .trail-steps { margin: 12px 0; }.trail-invitation, .trail-opening { padding: 14px; margin: 12px 0; border: 1px solid #d4c29f; border-radius: 10px; background: #fff8e7; font-size: 15px; }.trail-opening > text { display: block; margin-bottom: 8px; }.encounter-clue { display: block; margin-top: 8px; font-size: 14px; line-height: 1.7; color: #615541; }.encounter-target-label { display: block; margin-bottom: 5px; color: #42663c; font-size: 12px; font-weight: 700; }.hint-copy { display: block; padding: 12px; margin-bottom: 14px; border-radius: 8px; background: #f1ecd9; font-size: 15px; line-height: 1.7; }
 .notebook-intro { display: block; margin-bottom: 16px; font-size: 15px; }.outing-card { padding: 14px; margin: 14px 0; border: 1px solid #d4c29f; border-radius: 12px; background: #fffcf4; }.outing-complete { border-color: #adbf9c; background: #f2f6ed; }.outing-title { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; font-size: 18px; font-weight: 700; }.outing-stamp { display: inline-block; padding: 3px 9px; border: 3px double #98563c; color: #98563c; border-radius: 5px; font-size: 16px; }.outing-progress { margin: 12px 0; color: #42663c; }.outing-concepts { display: flex; flex-direction: column; gap: 7px; margin: 12px 0; font-size: 14px; line-height: 1.8; }.outing-card .outing-open { width: 100%; margin-top: 8px; }

 /* Questions own their natural height. A short screen scrolls the page. */
 .workshop.quiz-active { display:block; height:auto; min-height:0; padding:8px 12px 98px; overflow:visible; }
 .workshop.quiz-active .player-strip { display:none; }
 .quiz-active .trail-steps, .quiz-active .footer { display:none; }
 .workshop.quiz-active .question-paper { position:relative; display:block; height:auto; min-height:0; margin:8px 0 0; padding:16px; overflow:visible; }
 .question-heading { display:flex; align-items:flex-start; justify-content:space-between; gap:8px; margin:0; }
 .question-meta { flex:1; min-width:0; }
 .quiz-active .question-heading .eyebrow, .quiz-active .question-progress { font-size:13px; line-height:1.6; }
 .question-tools { display:flex; flex-shrink:0; gap:10px; }
 .quiz-active .question-tools .text-button { min-height:44px; margin:0 !important; padding:5px 0; font-size:14px !important; }
 .quiz-active .question-paper > .page-title { margin:10px 0 0; font-size:17px; line-height:1.6; }
 .quiz-content { display:block; }
 .question-prompt-block { display:block; margin:12px 0 16px; }
 .quiz-active .question-prompt { display:block; height:auto; margin:0; padding:0; font-size:17px; line-height:1.8; color:#203b31; }
 .answer-grid { display:grid; height:auto; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
 .quiz-active .answer-option { min-width:0; min-height:54px !important; height:auto; margin:0 !important; padding:12px 10px; gap:8px; font-size:16px; line-height:1.6; }
 .quiz-active .option-letter { flex:0 0 12px; font-size:14px; }
 .quiz-active .option-name { min-width:0; font-size:16px; line-height:1.6; }
 .quiz-active .answer-mark { flex:0 0 14px; width:14px; font-size:17px; }
 .quiz-feedback-slot { display:block; height:auto; margin-top:14px; }
 .quiz-active .answer-feedback { display:block; height:auto; margin:0; padding:12px; font-size:16px; }
 .feedback-heading { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:4px 8px; }
 .quiz-active .feedback-title { flex:1; min-width:140px; font-size:16px; line-height:1.6; }
 .quiz-active .review-source { flex-shrink:0; min-height:44px; margin:0 !important; padding:4px 0; font-size:14px !important; }
 .feedback-copy { display:block; font-size:16px; line-height:1.8; }
 .feedback-copy text { display:block; }
 .feedback-placeholder { display:block; padding:0; border:0; background:transparent; }
 .quiz-active .question-tip { margin:0; font-size:14px; line-height:1.7; }
 .quiz-actions { display:flex; flex-direction:column; gap:8px; height:auto; margin-top:16px; }
 .quiz-active .quiz-actions button { width:100%; min-height:48px; height:auto; margin:0 !important; padding:10px 12px; font-size:16px; line-height:1.6; }
 .question-hint { position:relative; display:block; margin:0 0 14px; padding:10px 12px; border:0; border-left:3px solid #92aa86; border-radius:8px; background:#edf3e9; color:#5d6d55; }
 .hint-label { display:flex; align-items:center; gap:5px; padding-right:30px; margin-bottom:4px; color:#526c49; font-size:12px; line-height:1.6; font-weight:600; }
 .hint-content { display:block; padding-right:22px; font-size:14px; line-height:1.7; }
 .quiz-active .question-hint .close-hint { position:absolute; top:0; right:0; width:44px; min-height:44px; padding:0; margin:0 !important; font-size:18px !important; line-height:44px; color:#6b7c62; }
 .study-controls { display:flex; align-items:center; justify-content:space-between; gap:4px; height:36px; min-height:36px; margin-top:2px; }
 .study-controls .activity-caption { padding:0; white-space:nowrap; font-size:10px; }
 .workshop .study-controls .end-study { display:flex; align-items:center; justify-content:center; box-sizing:border-box; width:40px; min-width:40px; height:36px; min-height:36px; margin:0 !important; padding:0 !important; border-radius:8px; background:#fff3f2; color:#9b5550; font-size:12px !important; line-height:1; }
 .end-study-label { display:block; line-height:16px; text-align:center; }
 .workshop .player-info .player-stats { display:block; margin:2px 0 0; font-size:11px; line-height:1.5; white-space:nowrap; }
 .workshop.locale-en .player-info .player-stats { font-size:10px; white-space:normal; }

 @media(max-width:350px) { .quiz-active .question-heading { flex-wrap:wrap; }.quiz-active .question-tools { gap:16px; }.quiz-active .question-prompt { font-size:17px; }.quiz-active .option-name { font-size:16px; } }
 .locale-en.quiz-active .question-prompt { font-size:17px; }
 .locale-en.quiz-active .option-name { font-size:15px; }

 .drawer-herb-main { display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; }
 .drawer-herb .drawer-herb-art { width: 44px; height: 44px; margin: 0; border-radius: 6px; }
 .drawer-herb-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; align-items: flex-start; text-align: left; }
 .drawer-herb-name { display: block; max-width: 100%; font-size: 17px; line-height: 1.5; overflow-wrap: anywhere; }
 .drawer-herb-copy .small { font-size: 11px; line-height: 1.7; }
 @media (max-width: 350px) { .drawer-herb-main { gap: 6px; }.drawer-herb .drawer-herb-art { width: 36px; height: 36px; }.drawer-herb-name { font-size: 15px; } }

/* Compact gathering lists retain readable type and full-size touch targets. */
.gathering-active .trail-steps { margin:8px 0; font-size:13px; gap:5px; }
.gathering-active .trail-steps > text { padding:4px 7px; }
.trail-list-heading { margin:12px 0 10px; }
.trail-list-heading .page-title { margin:0 0 4px; font-size:21px; line-height:1.5; }
.trail-instructions { display:block; font-size:15px; line-height:1.7; color:#5d6c60; }
.route-choices { display:flex; flex-direction:column; gap:8px; }
.workshop .route-choice { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:76px; width:100%; padding:12px 14px; border:1px solid #ded7c4; border-radius:16px; background:#fffaf0; color:#203b31; text-align:left; }
.route-choice-copy { flex:1; min-width:0; }
.route-topic { display:block; font-size:17px; font-weight:650; line-height:1.5; }
.route-choice-caption { display:block; margin-top:3px; font-size:14px; line-height:1.5; color:#786e5e; }
.route-choice-action { display:flex; align-items:center; gap:5px; flex-shrink:0; font-size:15px; color:#204f3e; }
.workshop .map-disclosure { min-height:44px; font-size:14px !important; margin-top:8px; }
.workshop .trail-map { height:350px; margin:0 0 12px; }
.workshop .route-heading { margin:10px 0; padding:10px 14px; border-radius:18px; }
.route-heading .page-title { margin:0 0 3px; font-size:19px; line-height:1.4; }
.route-heading .route-summary { margin-top:0; font-size:13px; }
.route-heading .trail-instructions { margin-top:6px; font-size:14px; line-height:1.6; }
.workshop .route-heading .back-map { flex-shrink:0; margin-top:0; padding:4px 0; white-space:nowrap; }
.route-heading-row { display:flex; justify-content:space-between; align-items:center; gap:10px; }
.route-heading-row > view { flex:1; min-width:0; }
.workshop .route-heading .page-title { margin:0; font-size:21px; line-height:1.4; }
.route-summary { display:block; margin-top:4px; font-size:14px; line-height:1.6; color:#786e5e; }
.workshop .route-heading .back-map { min-height:44px; flex-shrink:0; margin:0; padding:5px 0 5px 8px; font-size:15px !important; }
.route-heading .trail-instructions { margin-top:8px; }
.workshop .story-disclosure { min-height:44px; font-size:14px !important; }
.workshop .trail-opening { padding:10px 0 0; margin:0; border:0; background:transparent; font-size:16px; line-height:1.8; }
.workshop .trail-opening > text { margin:0; }
.workshop .encounter-card { gap:10px; min-height:78px; margin:8px 0 !important; padding:12px; border-radius:14px; }
.workshop .stop-number { width:24px; font-family:inherit; font-size:16px; text-align:center; color:#94876c; }
.workshop .encounter-card .encounter-copy { flex:1; min-width:0; }
.workshop .encounter-name { font-size:16px; line-height:1.5; }
.encounter-topic { display:block; margin-top:2px; font-size:14px; line-height:1.5; color:#786e5e; }
.workshop .encounter-card .encounter-action { flex:0 0 auto; text-align:right; }
.workshop .encounter-card .encounter-chevron { flex:0 0 16px; width:16px; display:flex; justify-content:center; }
.encounter-status { display:block; font-size:13px; line-height:1.5; color:#786e5e; }
.encounter-known .encounter-status { color:#42663c; }
.encounter-open { display:block; margin-top:3px; font-size:14px; color:#204f3e; }
.workshop .game-nav { padding:4px; border-radius:18px; }
.workshop .game-nav button { min-height:50px; padding:5px 3px; border-radius:13px; font-size:16px; line-height:1.4; }
.workshop .nav-caption { margin-top:1px; font-size:11px; line-height:1.4; }
@media(max-width:350px) { .workshop .route-choice { padding:10px 12px; }.route-topic { font-size:16px; }.workshop .encounter-card { gap:7px; padding:11px 9px; }.workshop .encounter-name { font-size:16px; }.encounter-topic { font-size:13px; }.encounter-open { font-size:13px; } }

 .workshop .end-review { display:block; min-height:44px; margin:12px auto 0; padding:8px; font-size:14px !important; color:#856c59; }
  .route-introduction { padding: 0 14px; margin: 10px 0; background: #edf1e9; border: 1px solid #ccd8c8; border-radius: 12px; color: #536554; font-size: 14px; line-height: 1.7; }.route-introduction-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 48px; padding: 8px 0; background: transparent; border: 0; color: #536554; text-align: left; line-height: 1.6; }.route-introduction-title { flex: 1; min-width: 0; font-weight: 600; font-size: 15px; }.route-introduction-action { flex-shrink: 0; font-size: 12px; color: #204f3e; white-space: nowrap; }.route-introduction-content { padding-bottom: 12px; }.route-introduction-content > text { display: block; }.route-fiction-label { font-size: 11px; color: #7a8477; margin-bottom: 6px; }.route-introduction .route-introduction-note { margin-top: 8px; color: #788171; font-size: 12px; }.route-heading-row { flex-wrap: nowrap; }.route-heading-row > view { flex: 1; min-width: 0; }.workshop .back-map { min-height: 44px; font-size: 14px !important; }.review-purpose { display: block; font-size: 13px; color: #687768; margin: 8px 0 14px; line-height: 1.6; }.cabinet-arrival { padding: 10px 12px; margin-top: 10px; border-radius: 10px; background: #dce8df; color: #204f3e; font-size: 14px; }.workshop .drawer-herb-highlight { border: 2px solid #204f3e; background: #dce8df; box-shadow: 0 0 0 2px #dce8df; }
 .reading-return-link { margin-bottom:10px !important; color:#204f3e; }
</style>

<style scoped>

/* 3.0 shell. Preserve the authored illustrated hall and all learning scenes. */
.workshop { background:#f7f8f3; color:#203b31; padding:14px 20px 110px; max-width:900px; }
.workshop .toolbar { gap:8px; margin-bottom:0; }.workshop .toolbar .text-button{font-size:11px;color:#667b54;}.workshop .toolbar .activity-caption{font-size:9px;color:#8d967f;}
.hall-intro { margin:16px 0 22px; }.hall-intro .wellness-kicker{font-size:9px;letter-spacing:1.2px;color:#7a876f;margin-bottom:7px;}.hall-intro .wellness-heading{white-space:pre-line;font-size:28px;}.hall-intro-copy{display:block;margin-top:10px;font-size:12px;color:#738076;line-height:1.7;}
.workshop .hall-garden-card { display:flex; align-items:center; justify-content:space-between; width:100%; gap:12px; margin:18px 0; padding:17px 20px; box-sizing:border-box; border-radius:20px; background:#dce8df; color:#203b31; line-height:1.5; text-align:left; }.hall-garden-copy{flex:1;min-width:0;}.hall-garden-title{display:block;font-size:18px;font-weight:700;margin:0 0 5px;line-height:1.4;}.hall-garden-description{display:block;font-size:11px;line-height:1.6;color:#6d7c53;}.hall-garden-arrow{display:flex;align-items:center;justify-content:center;width:44px;height:44px;flex-shrink:0;background:#204f3e;color:#fff;border-radius:50%;}
.workshop .player-strip { min-height:92px; padding:8px 10px; margin-bottom:10px; border:1px solid #e1e7de; border-radius:22px; background:#fff; box-sizing:border-box; }.workshop .player-name{font-size:14px;color:#203b31;}.workshop .player-info .small{color:#829075;}.workshop .xp-track{background:#edf1e5;border-radius:4px;}.workshop .xp-fill{background:#6d8e51;}.workshop .quiz-entry{border-radius:13px;background:#204f3e;border:0;color:#fff;}.workshop .hall{border-radius:26px;overflow:hidden;}.workshop .game-nav{border-radius:22px;}.workshop .game-nav button{border-radius:16px;}.workshop .game-nav .selected{color:#204f3e;background:#dce8df;}.workshop .paper{border-radius:24px;}.workshop .primary{border-radius:14px;}.workshop .secondary{border-radius:14px;}
.workshop.quiz-active .player-strip { margin-bottom:8px; padding:8px 10px; }.workshop.quiz-active{padding-top:8px;}
@media(max-width:350px){.workshop{padding-left:16px;padding-right:16px;}.hall-intro .wellness-heading{font-size:26px;}.workshop .hall-garden-card{padding:16px;gap:10px;}.hall-garden-title{font-size:17px;}.workshop .player-strip{padding:8px 10px;}.workshop .player-name{font-size:12px;} }

.workshop .toolbar-hall { position:relative; }
.workshop .toolbar-hall .rules-entry { align-self:flex-start; }
.hall-intro { position:absolute; left:0; bottom:3px; max-width:calc(100% - 112px); margin:0; font-size:9px; line-height:1.6; }
.hall-intro .wellness-kicker { margin-bottom:0; }
.workshop .hall-garden-card { position:relative; justify-content:initial; padding:14px 20px; margin:0 0 12px; overflow:hidden; }
.hall-garden-copy { position:relative; z-index:1; }
.hall-garden-title { margin:0; }
.hall-garden-description { margin-top:4px; color:#4e653e; }
.hall-garden-arrow { position:relative; z-index:1; }
.hall-garden-art { position:absolute; width:76px; height:96px; right:60px; top:0; opacity:.14; transform:rotate(-13deg); }
@media(max-width:350px) { .workshop .hall-garden-card { padding:13px 16px; gap:10px; } }
 .reading-return-link { margin-bottom:10px !important; color:#204f3e; }
</style>

<style scoped>
.workshop .toolbar .rules-entry { min-height:40px; }
.workshop .toolbar .app-meta { margin-left:auto; }
.hall-garden-arrow { line-height:0; }
 .detail-intro { display:flex; align-items:center; gap:12px; margin:12px 0; }
 .detail-visual { flex:0 0 80px; text-align:center; }
 .herb-detail .detail-herb-art { width:80px; height:80px; margin:0; background:#fff; border-radius:12px; }
 .detail-image-caption { display:block; margin-top:4px; color:#7e8375; font-size:10px; line-height:1.4; }
 .detail-intro-copy { flex:1; min-width:0; }
 .detail-intro .detail-status { margin:0 0 6px; font-size:12px; }
 .detail-summary { display:block; color:#465c4b; font-size:15px; line-height:1.7; }
 .detail-care { margin:12px 0; padding:12px; border-radius:10px; background:#edf3e9; }
 .detail-section-title { display:block; margin-bottom:5px; color:#385341; font-size:14px; font-weight:600; }
 .detail-care .detail-caution { display:block; margin:0; color:#62705b; font-size:14px; line-height:1.7; }
 .herb-detail .seek-herb { display:flex; align-items:center; justify-content:center; width:100%; min-height:44px; margin-top:12px; padding:10px; box-sizing:border-box; font-size:15px; line-height:1.5; }
 .workshop .detail-disclosure { display:block; width:100%; min-height:44px; margin:10px 0 0; padding:8px 0; text-align:left; color:#50694a; font-size:14px !important; line-height:1.6; }
 .detail-more { margin-top:6px; }
 .detail-more .detail-question { font-size:17px; line-height:1.7; margin:10px 0; }
 @media(max-width:350px) { .detail-intro { gap:10px; }.detail-summary { font-size:14px; } }
 .reading-return-link { margin-bottom:10px !important; color:#204f3e; }
</style>

<style scoped>
.detail-purpose { padding:12px 14px; margin:12px 0; border:1px solid #c6d6ca; border-radius:12px; background:#edf3ee; color:#294d3b; font-size:15px; line-height:1.7; }.detail-purpose > text { display:block; }
.drawer-material-heading { display:block; margin-bottom:8px; color:#204f3e; font-size:17px; font-weight:600; }
.workshop .map-garden-card { margin:0 0 12px; padding:10px 14px; border-radius:16px; }
.map-garden-card .hall-garden-title { font-size:16px; }.map-garden-card .hall-garden-description { font-size:12px; }
.workshop .encounter-card.encounter-current { border:2px solid #547660; }
.encounter-current .encounter-open { font-weight:600; }
.workshop .optional-herb-practice { display:flex; justify-content:flex-start; min-height:44px; margin:12px 0 4px; color:#546f58; font-size:14px; }
 .reading-return-link { margin-bottom:10px !important; color:#204f3e; }
</style>

<style scoped>
/* Main activities stay visible in a short phone window, below native chrome. */
.workshop { padding-top:8px; }
.workshop .toolbar { min-height:44px; }
.workshop :deep(.app-meta-dense .language-button) { min-height:44px; height:44px; line-height:42px; }
.workshop .player-strip { min-height:72px; padding:6px 8px; margin-bottom:8px; border-radius:16px; }
.workshop .player-actions .quiz-entry { min-height:44px; height:auto; padding:5px 4px; }
.workshop.gathering-active .player-strip { display:none; }
.trail-title-row { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.trail-title-row .page-title { min-width:0; margin:0; }
.trail-total { flex-shrink:0; font-size:12px; color:#738076; }
.workshop .trail-list-heading { margin:8px 0 12px; }
.workshop .route-choice { min-height:64px; padding:9px 12px; border-radius:13px; }
.workshop .route-choice-caption { font-size:13px; }
.workshop .map-garden-card { margin:12px 0 0; padding:9px 12px; background:transparent; border:1px solid #dce3d8; border-radius:12px; }
.map-garden-card .hall-garden-title { font-size:14px; font-weight:500; }
.map-garden-card .hall-garden-description { display:none; }
.map-garden-card .hall-garden-art { display:block; width:68px; height:74px; right:50px; top:50%; opacity:.14; transform:translateY(-50%) rotate(-13deg); pointer-events:none; }
.map-garden-card .hall-garden-arrow { width:28px; height:28px; color:#57734e; background:transparent; }
.rules-credit { margin-bottom:14px; }
.workshop.locale-en .game-nav button { font-size:14px; }
.locale-en .trail-list-heading .trail-instructions { font-size:14px; line-height:1.6; }

</style>

<style scoped>
/* Contiguous source bands share the controls' actual scene boundaries. */
.workshop .hall { height:auto; }
.hall-header { position:relative; height:54px; }
.hall-board { position:relative; height:200px; }
.hall-art-window { position:absolute; inset:0; overflow:hidden; pointer-events:none; }
.hall .scene-art { left:0; width:100%; max-width:none; pointer-events:none; }
.hall-header-art .scene-art { top:0; height:666.666667%; }
.hall-board-art .scene-art { top:-40%; height:266.666667%; }
.workshop .hall-header .hall-sign { top:38.541667%; font-size:17px; }
.workshop .hall-header .season-entry { top:4px; min-height:44px; padding:4px; }
.workshop .hall-board .hall-cabinet { top:0; height:100%; grid-template-rows:repeat(4,minmax(44px,1fr)); }
.workshop .hall-board .category-drawer { min-height:44px; }
.hall-lower { position:relative; display:grid; grid-template-columns:minmax(0,1fr); }
.hall-lower-art, .hall-lower-content { grid-area:1 / 1; min-width:0; }
.hall-lower-art { position:relative; display:flex; flex-direction:column; pointer-events:none; }
.hall-figure-ratio { position:relative; flex:0 0 auto; height:0; padding-top:57.5%; }
.hall-figure-art .scene-art { top:-121.739130%; height:231.884058%; }
.hall-floor { position:relative; flex:1; min-height:18px; }
.hall-floor-art .scene-art { top:-2185.714286%; height:2285.714286%; }
.hall-lower-content { position:relative; z-index:1; padding:12px 5% 16px; }
.workshop .hall-lower .mentor-note { position:relative; top:auto; left:auto; width:59%; margin:0; padding:10px; }
.locale-en .hall-header { height:80px; }
.locale-en .hall-board { height:244px; }
.workshop.locale-en .hall-header .hall-sign { font-size:15px; }
.workshop.locale-en .hall-header .season-entry { width:29%; padding:4px; }
.workshop.locale-en .hall-board .hall-cabinet { grid-template-rows:repeat(4,minmax(54px,1fr)); }
@media(min-width:680px) {
 .hall-header, .locale-en .hall-header { height:80px; }
 .hall-board, .locale-en .hall-board { height:260px; }
 .workshop .hall-header .hall-sign { font-size:25px; }
 .workshop.locale-en .hall-header .hall-sign { font-size:20px; }
}
</style>

<style scoped>
/* All filters share two viewport-sized rows; the long All list scrolls. */
.workshop .atlas-paper { padding:10px; }
.atlas-active .footer { display:none; }
.atlas-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; margin:0 0 6px; }
.workshop .atlas-heading .page-title { margin:0; font-size:20px; line-height:1.3; }
.workshop .atlas-heading .atlas-progress { margin:0; font-size:11px; line-height:1.4; text-align:right; }
.workshop .atlas-search-toggle { display:none; }
.workshop .atlas-search { min-height:44px; padding:0 9px; }
.workshop .atlas-search input { height:44px; font-size:14px; }
.workshop .atlas-search .text-button { min-height:44px; }
.workshop .atlas-paper .filter-scroll { margin:6px 0; }
.workshop .atlas-paper .filters { padding:0; }
.workshop .atlas-paper .filter { min-height:44px; height:44px; padding:6px 10px; }
.atlas-grid { grid-template-columns:repeat(3,minmax(0,1fr)); grid-auto-rows:var(--atlas-row-height,112px); gap:8px; }
.workshop .specimen { min-height:0; height:100%; padding:6px 4px; }
.atlas-grid .herb-art { width:var(--atlas-art-size,56px); height:var(--atlas-art-size,56px); margin:0; }
.atlas-grid .specimen-seal { width:var(--atlas-art-size,56px); min-height:var(--atlas-art-size,56px); margin:0; }
.workshop .specimen-name { font-size:16px; line-height:1.2; margin:4px 0 2px; }
.specimen-status { font-size:11px; line-height:1.2; }
.atlas-compact .specimen { display:grid; grid-template-columns:var(--atlas-art-size,28px) minmax(0,1fr); grid-template-areas:'art name' 'art status'; column-gap:4px; row-gap:2px; padding:4px; text-align:left; }
.atlas-compact .herb-art, .atlas-compact .specimen-seal { grid-area:art; }
.workshop.atlas-compact .specimen-name { grid-area:name; align-self:end; font-size:14px; margin:0; }
.atlas-compact .specimen-status { grid-area:status; align-self:start; font-size:10px; }
.workshop.locale-en.atlas-compact .specimen-name { font-size:12px; }
@media (max-height:620px) {
 .workshop .atlas-paper { position:relative; padding:8px; }
 .workshop .atlas-heading .page-title { font-size:18px; }
 .workshop .atlas-paper .atlas-search { display:none; }
 .workshop .atlas-paper .atlas-search.atlas-search-open { display:flex; }
 .workshop .atlas-paper.atlas-searching .atlas-search { position:absolute; top:8px; left:8px; width:calc(100% - 66px); }
 .atlas-searching .atlas-heading .page-title, .atlas-searching .atlas-heading .atlas-progress { visibility:hidden; }
 .workshop .atlas-search-toggle { display:flex; flex:0 0 44px; align-items:center; justify-content:center; width:44px; min-height:44px; padding:0; font-size:12px; }
 .workshop.locale-en.atlas-active .player-actions { flex-basis:88px; }
 .workshop.locale-en.atlas-active .player-actions .activity-caption { display:none; }
 .workshop.locale-en.atlas-compact .specimen { grid-template-areas:'name name' 'art status'; row-gap:0; padding:2px 4px; }
 .workshop.locale-en.atlas-compact .specimen-name { align-self:center; }
}
/* Plaque content box: source hall.jpg x164..316,y24..76 in the96px header band. */
.workshop .hall-header .hall-sign { top:25%; left:34.166667%; width:31.666667%; height:54.166667%; display:flex; align-items:center; justify-content:center; }
.hall-sign-label { display:block; width:100%; line-height:1.2; text-align:center; }
</style>
