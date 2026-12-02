<template>
 <view class="casebook-page wellness-page">
  <template v-if="formulaMode"><view class="casebook-toolbar"><button class="casebook-back" :disabled="readingNavigationPending" @click="back">{{ tr('‹ 返回读案', '‹ Back to cases') }}</button><AppMeta compact /></view><ClinicFormulaShelf :locale="locale" :initial-lesson="formulaLessonId" :restore-view="returnFormulaView" @reading-view="receiveFormulaView" @reading-ready="formulaReadingReady" @herb="openFormulaMaterial" @casebook="back" /></template>
  <template v-else>
  <view class="casebook-toolbar"><button class="casebook-back" :disabled="readingNavigationPending" @click="back">{{ reading ? tr('‹ 返回列表', '‹ Back to list') : isListing ? tr('‹ 返回分类', '‹ Back to topics') : tr('‹ 回小馆', '‹ Back to hall') }}</button><AppMeta compact /></view>
  <text class="casebook-eyebrow">{{ tr('知养小馆 · 师傅的案台', 'Herbal hall · Your mentor’s desk') }}</text>
  <text class="casebook-title heritage-title">{{ reading ? words(reading.title) : selectedGuide ? words(selectedGuide.name) : selectedTopic ? words(selectedTopic.name) : tr('医案簿', 'Casebook') }}</text>
  <text class="casebook-intro">{{ reading ? words(reading.patient) + ' · ' + reading.source.date + tr(' 初诊', ' · first visit') : constitutions.length + tr(' 种体质入口 · ', ' constitution guides · ') + total + tr(' 则具体医案。症状、辨证、方药配比与复诊，一案一读。', ' patient cases. Read symptoms, reasoning, prescriptions, proportions and follow-up.') }}</text>

  <template v-if="!reading">
   <view v-if="!isListing" class="reading-tabs"><button class="browse-patterns" :class="{ selected: browseMode === 'constitutions' }" :aria-pressed="browseMode === 'constitutions'" @click="browseMode = 'constitutions'">{{ tr('按体质读案', 'By constitution') }}</button><button class="browse-diseases" :class="{ selected: browseMode === 'diseases' }" :aria-pressed="browseMode === 'diseases'" @click="browseMode = 'diseases'">{{ tr('按病类翻阅', 'By condition') }}</button></view>
   <view class="casebook-search"><input :value="query" :maxlength="64" confirm-type="search" :placeholder="tr('搜症状、证候、药材或方名', 'Search symptoms, patterns, herbs or formulas')" :aria-label="tr('搜索医案', 'Search casebook')" @input="setQuery" @confirm="submitSearch" /><button v-if="query" class="casebook-clear" @click="clearQuery">{{ tr('清空', 'Clear') }}</button><button v-if="!isListing" class="casebook-submit" :disabled="!query.trim()" @click="submitSearch">{{ tr('搜索', 'Search') }}</button></view>
   <template v-if="!isListing">
    <view class="casebook-section-heading"><text class="casebook-section-title">{{ browseMode === 'constitutions' ? tr('认识体质，再读医案', 'Meet the constitutions') : tr('按病类翻阅', 'Browse conditions') }}</text><button class="casebook-all" @click="selectTopic('all')">{{ tr('全部医案 ', 'All cases ') + total + ' ›' }}</button></view>
    <text class="casebook-intro casebook-distinction">{{ tr('从八种体质认识常见特点，再翻阅相关医案。体质与证候不同，人物仅作示意。', 'Explore eight constitutions, then read related cases. Constitution differs from an encounter pattern; characters are illustrative.') }}</text>
    <view v-if="browseMode === 'constitutions'" class="casebook-categories"><button v-for="constitution in constitutions" :key="constitution.id" class="casebook-constitution" :data-constitution="constitution.id" @click="selectConstitution(constitution.id)"><image class="constitution-portrait" :src="constitution.image" mode="aspectFit" :alt="words(constitution.portraitAlt)" :aria-label="words(constitution.portraitAlt)" /><view><text class="casebook-category-name heritage-title">{{ words(constitution.name) }}</text><text class="casebook-category-note">{{ words(constitution.note) }}</text></view><text class="casebook-category-count">{{ constitutionCount(constitution.id) ? constitutionCount(constitution.id) + tr(' 则相关医案 · 翻阅 ›', ' related cases · Read ›') : tr('认识体质 ›', 'Explore constitution ›') }}</text></button></view>
    <view v-else class="casebook-categories"><button v-for="topic in topics" :key="topic.id" class="casebook-category" :data-topic="topic.id" @click="selectTopic(topic.id)"><view><text class="casebook-category-name heritage-title">{{ words(topic.name) }}</text><text class="casebook-category-note">{{ words(topic.note) }}</text></view><text class="casebook-category-count">{{ topic.count + tr(' 则医案 ›', ' cases ›') }}</text></button></view>
   </template>
   <template v-else>
    <view v-if="selectedConstitution" class="casebook-constitution-detail"><image class="constitution-detail-portrait" :src="selectedConstitution.image" mode="aspectFit" :alt="words(selectedConstitution.portraitAlt)" :aria-label="words(selectedConstitution.portraitAlt)" /><view><text class="casebook-section-title">{{ words(selectedConstitution.note) }}</text><text class="casebook-category-note">{{ tr('人物展示体质特点；相关医案仍按原案辨证阅读。', 'The character illustrates a tendency. Related cases retain their recorded encounter patterns.') }}</text></view></view>
    <view class="casebook-section-heading"><text class="casebook-section-title">{{ selectedConstitution ? tr('相关辨证医案', 'Cases with related findings') : selectedPattern ? tr('这一证候的具体病人', 'Patients with this pattern') : tr('医案列表', 'Patient cases') }}</text><text class="casebook-count">{{ readings.length + tr(' 则医案', ' cases') }}</text></view>
    <button v-for="item in readings" :key="item.id" class="casebook-reading" :data-reading="item.id" @click="openReading(item.id)"><text class="casebook-reading-title heritage-title">{{ words(item.title) }}</text><text class="casebook-reading-summary">{{ words(item.patient) + ' · ' + words(item.teaser) }}</text><text class="casebook-formula">{{ words(item.formula) }}</text><view class="casebook-reading-meta"><text>{{ item.source.date }}</text><text class="casebook-open">{{ tr('读病情与处方 ›', 'Read patient & prescription ›') }}</text></view></button>
    <view v-if="!readings.length" class="casebook-empty" role="status"><text>{{ selectedConstitution && !query.trim() ? tr('本簿暂未收录可对应的医案，可先阅读下方体质背景。', 'No related case is included yet. Explore the constitution background below.') : tr('没有找到匹配医案，试试其他关键词。', 'No matching cases. Try another keyword.') }}</text><button v-if="query" class="casebook-reset" @click="clearQuery">{{ tr('清空搜索', 'Clear search') }}</button><button v-if="selectedGuide || categoryId && categoryId !== 'all'" class="casebook-reset" @click="selectTopic('all')">{{ tr('在全部医案中搜索', 'Search all cases') }}</button></view>
    <view v-if="selectedGuide" class="pattern-guide"><button class="casebook-guide-toggle" :aria-expanded="guideExpanded" @click="guideExpanded = !guideExpanded">{{ selectedConstitution ? guideExpanded ? tr('收起体质背景 ↑', 'Hide constitution background ↑') : tr('体质背景与辨证区别 ›', 'Constitution background & distinctions ›') : guideExpanded ? tr('收起证候背景 ↑', 'Hide pattern background ↑') : tr('证候背景与辨证区别 ›', 'Pattern background & distinctions ›') }}</button><template v-if="guideExpanded"><view v-for="section in guideSections" :key="section.key" class="casebook-paragraph"><text class="casebook-label">{{ section.label }}</text><text class="casebook-copy" user-select>{{ section.text }}</text></view><button class="casebook-source-action casebook-copy-guide" @click="copyGuideSources">{{ tr('复制背景资料来源', 'Copy background sources') }}</button><text v-if="feedback" class="casebook-feedback" role="status">{{ feedback }}</text></template></view>
   </template>
  </template>

  <template v-else>
   <view v-if="formulaContext" class="case-formula-card" :data-case-formula="reading.id"><text class="case-formula-label">{{ tr('本案用的是什么方？', 'Which formula does this case use?') }}</text><text class="case-formula-name">{{ words(formulaContext.name) }}</text><text class="case-formula-connection">{{ tr('下面的药材、炮制和煎煮，都围绕这张方来看。', 'Read the following materials, prepared forms and boiling sequence as one prescription.') }}</text><button class="case-formula-toggle" :aria-expanded="formulaContextExpanded" @click="formulaContextExpanded = !formulaContextExpanded">{{ formulaContextExpanded ? tr('收起配方说明 ∧', 'Hide prescription guide ∧') : tr('从药材到这张方，怎么连起来？ ⌄', 'How do these materials form the prescription? ⌄') }}</button><view v-if="formulaContextExpanded" class="case-formula-explanation"><text>{{ words(formulaContext.explanation) }}</text><view v-for="(step,index) in formulaContext.steps" :key="step.id" class="case-formula-step"><text class="case-formula-number">{{ index + 1 }}</text><view><text class="case-formula-step-title">{{ words(step.title) }}</text><text>{{ words(step.body) }}</text></view></view><text class="case-formula-label">{{ tr('本案怎样配合', 'How this case combines the materials') }}</text><text>{{ words(formulaContext.compatibility) }}</text><button class="casebook-source-action" @click="openFormulaLibrary">{{ tr('延伸：方药基础资料 ›', 'Further reading: formula basics ›') }}</button></view></view>
   <text class="casebook-badge">{{ words(reading.diagnosis) }}</text>
   <view class="casebook-detail"><text class="casebook-section-title">{{ tr('01 病情与辨证', '01 Patient and reasoning') }}</text><view v-for="section in sections" :key="section.key" class="casebook-paragraph"><text class="casebook-label">{{ section.label }}</text><text class="casebook-copy" user-select>{{ section.text }}</text></view><view class="casebook-paragraph casebook-compatibility"><text class="casebook-label">{{ tr('这些药怎样配合', 'How the ingredients work together') }}</text><text class="casebook-copy" user-select>{{ words(reading.compatibility) }}</text></view></view>
   <view class="casebook-prescription paper-card">
    <text class="casebook-section-title">{{ tr('02 这张方的药材、炮制与准备', '02 Materials and preparation for this formula') }}</text>
    <view class="processing-primer"><text class="casebook-label">{{ tr('先认识：什么是炮制？', 'What does processing mean?') }}</text><text class="preparation-note">{{ words(processingIntro) }}</text><button class="lesson-link processing-method-toggle" :aria-expanded="processingGlossaryExpanded" @click="processingGlossaryExpanded = !processingGlossaryExpanded">{{ processingGlossaryExpanded ? tr('收起炮制方法 ↑', 'Hide processing methods ↑') : tr('认识洗、切、炒、炙等14种方法 ›', 'Explore 14 processing methods ›') }}</button><view v-if="processingGlossaryExpanded" class="processing-glossary"><view class="processing-methods"><button v-for="method in processingMethods" :key="method.id" :class="{ selected: selectedProcessingMethodId === method.id }" :aria-pressed="selectedProcessingMethodId === method.id" @click="selectedProcessingMethodId = method.id">{{ words(method.name) }}</button></view><view class="processing-method-explanation"><text class="casebook-label">{{ words(selectedProcessingMethod.name) }}</text><text>{{ words(selectedProcessingMethod.body) }}</text><text class="method-timing-note">{{ tr('时长与终点：', 'Time and endpoint: ') + words(selectedProcessingMethod.timing) }}</text></view><button class="lesson-link" @click="copyProcessingOverview">{{ tr('炮制说明出处 ›', 'Processing overview source ›') }}</button></view></view>
    <text class="preparation-note processing-boundary">{{ words(processingBoundary) }}</text>
    <text class="prescription-formula-link">{{ tr('这些药按本案处方配齐，组成「', 'Together, the materials below form one set of ') + words(reading.formula) + tr('」的1剂。', '.') }}</text>
    <view class="dose-guide">
     <view class="dose-one"><CasebookPicture :cell="3" :size="52" :label="tr('一整份配好的药，示意图', 'Illustration of one complete prescription set')" /><view><text class="dose-title">{{ tr('这样一整份，才叫1剂', 'One complete set') }}</text><text class="dose-summary">{{ doseSummary.ingredientCount + tr('味药 · 表内克数合计', ' ingredients · gram subtotal ') + doseSummary.grams + 'g' }}</text></view></view>
     <text v-if="hasOtherUnits" class="dose-note">{{ tr('另有：', 'Also: ') + doseSummary.otherUnits.map(item => words(item.name) + amountText(item)).join('、') + tr('。片、枚不换算成克。', '. Slices and fruits are not converted to grams.') }}</text>
     <button class="lesson-link dose-toggle" :aria-expanded="doseHelpExpanded" @click="doseHelpExpanded = !doseHelpExpanded">{{ doseHelpExpanded ? tr('收起剂数举例 ↑', 'Hide set example ↑') : tr('1剂、3剂怎么数？点这里看 ›', 'How do you count three sets? ›') }}</button>
     <view v-if="doseHelpExpanded" class="dose-example">
     <text class="dose-definition">{{ tr('全表按各自用量配齐，算作1剂；需另包的药也在这一剂内。点药名查看逐味准备说明。', 'The whole table counts as one set, including separately wrapped materials. Tap a name for its preparation details.') }}</text>
      <view class="dose-packets"><view v-for="number in 3" :key="number" class="dose-packet"><CasebookPicture :cell="3" :size="40" :label="tr('配药份数示意', 'Prescription-set illustration')" /><text>{{ tr('第', 'Set ') + number + tr('剂', '') }}</text></view></view>
      <text class="dose-definition">{{ words(doseGuide.example) }}</text><text class="dose-note">{{ words(doseGuide.frequency) }}</text><button class="lesson-link" @click="copyDoseSource">{{ tr('剂数说明来源 ›', 'About sets and administration ›') }}</button>
     </view>
    </view>
    <text class="preparation-table-hint">{{ tr('点药名，分开看“炮制工序”和“煎前处理”', 'Tap a name for processing and before-boiling handling') }}</text>
    <view class="prescription-table" role="table" :aria-label="tr('每剂药材及用量', 'Ingredients and amounts in one set')">
     <view class="prescription-row prescription-head" :class="{ 'with-ratio': ratioExpanded }" role="row"><text role="columnheader">{{ tr('药材 / 加工名', 'Ingredient / prepared form') }}</text><text class="prescription-amount" role="columnheader">{{ tr('每剂用量', 'Per set') }}</text><text v-if="ratioExpanded" class="prescription-parts" role="columnheader">{{ tr('配比份数', 'Parts') }}</text></view>
     <view v-for="(item, index) in reading.prescription" :key="item.name.en" class="prescription-row" :class="{ 'with-ratio': ratioExpanded, 'needs-confirmation': decoction.materials[index].confirm }" :data-drug="item.name.en" role="row">
      <view role="cell"><button class="preparation-toggle" :aria-expanded="expandedPreparationIndex === index" :aria-label="words(item.name) + tr('的准备说明', ' preparation details')" @click="togglePreparation(index)"><text class="prescription-name" user-select>{{ words(item.name) }} {{ expandedPreparationIndex === index ? '⌄' : '›' }}</text><text class="preparation-summary processing-row-summary">{{ words(processingMaterials[index].summary) }}</text><text v-if="decoction.materials[index].method !== 'unmarked' || decoction.materials[index].confirm" class="preparation-summary">{{ tr('煎前：', 'Before boiling: ') + words(decoction.materials[index].summary) }}</text></button></view>
      <view class="prescription-amount" role="cell"><text>{{ amountText(item) }}</text><text v-if="decoction.materials[index].method === 'late' || decoction.materials[index].method === 'bag'" class="handling-tag">{{ decoction.materials[index].method === 'late' ? tr('原案·后下', 'Source: late') : tr('原案·包煎', 'Source: bag') }}</text><text v-else-if="decoction.materials[index].confirm" class="handling-tag confirm-tag">{{ tr('需核对', 'Confirm') }}</text></view><text v-if="ratioExpanded" class="prescription-parts" role="cell">{{ proportions.parts[index] === null ? '—' : proportions.parts[index] }}</text><view v-if="expandedPreparationIndex === index" class="material-details" role="cell" :aria-colspan="ratioExpanded ? 3 : 2"><MaterialProcessing :profile="processingMaterials[index]" @show-source="copyMaterialSources" /><view class="before-boiling"><text class="casebook-label">{{ tr('煎前 · 这剂怎样准备', 'Before boiling · this set') }}</text><text class="preparation-detail" user-select>{{ words(decoction.materials[index].preparation) }}</text></view></view>
     </view>
    </view>
    <button class="lesson-link ratio-toggle" :aria-expanded="ratioExpanded" @click="ratioExpanded = !ratioExpanded">{{ ratioExpanded ? tr('收起相对配比 ↑', 'Hide relative proportions ↑') : tr('查看各味药的相对配比 ›', 'Show relative proportions ›') }}</button>
    <text v-if="ratioExpanded" class="casebook-intro casebook-ratio-note">{{ tr('这里的“份”只比较重量：每1份＝', 'These parts compare ingredient weights: one part = ') + proportions.gramsPerPart + tr('g，不代表剂数或服用次数。', 'g. They do not count complete sets or administrations.') }}</text>
    <text v-if="hasOtherUnits" class="casebook-intro casebook-ratio-note">{{ tr('片、枚保留原单位，不折算克数，也不计入克重配比。', 'Slices and fruits retain their units and are excluded from gram proportions.') }}</text>
    <view v-if="reading.separate" class="casebook-separate"><text class="casebook-label">{{ tr('另服 · 不入汤剂配比', 'Separate administration · outside decoction ratio') }}</text><view v-for="item in reading.separate" :key="item.name.en"><text class="casebook-copy">{{ words(item.name) + ' · ' + words(item.instruction) }}</text><button v-if="processingFor(item.name.zh)" class="lesson-link" :aria-expanded="extraProcessingName === item.name.zh" @click="extraProcessingName = extraProcessingName === item.name.zh ? '' : item.name.zh">{{ words(item.name) + tr('的炮制工序 ›', ' processing ›') }}</button><MaterialProcessing v-if="extraProcessingName === item.name.zh" :profile="processingFor(item.name.zh)" @show-source="copyMaterialSources" /></view></view>
    <view v-if="decoction.confirm.length" class="preparation-confirm"><text class="casebook-label">{{ tr('煎前请药师核对', 'Confirm before heating') }}</text><text>{{ decoction.confirm.map(item => words(item.drug.name)).join('、') + tr('：原案的规格或特殊煎法未写全，先核对药袋。', ': the source leaves some form or special handling unspecified; check the dispensing labels.') }}</text></view>
   </view>
   <view class="paper-card casebook-preparation">
    <text class="casebook-section-title">{{ tr('03 这一剂怎样煎', '03 Decoction sequence for this set') }}</text>
    <text class="timing-reference">{{ words(decoction.timingNote) }}</text>
    <view class="decoction-flow"><view v-for="(step, index) in decoction.steps" :key="step.id" class="decoction-step" :data-decoction-step="step.id"><text class="decoction-number">{{ index + 1 }}</text><view class="decoction-step-content"><view class="decoction-step-heading"><text>{{ words(step.title) }}</text><text class="decoction-time">{{ words(step.time) }}</text></view><text class="decoction-body" user-select>{{ words(flowDetailsExpanded ? step.body : step.summary) }}</text></view></view></view>
    <button class="lesson-link flow-details-toggle" :aria-expanded="flowDetailsExpanded" @click="flowDetailsExpanded = !flowDetailsExpanded">{{ flowDetailsExpanded ? tr('收起详细操作说明 ↑', 'Hide handling details ↑') : tr('展开详细操作说明 ›', 'Show detailed handling ›') }}</button>
    <button class="casebook-source-action decoction-reference" @click="copyDecoctionSources">{{ tr('查看本案及煎煮资料来源 ›', 'Case and decoction references ›') }}</button>
   </view>
   <view class="paper-card casebook-administration">
    <text class="casebook-section-title">{{ tr('04 原案怎样服用', '04 Administration in the source') }}</text>
    <text class="casebook-copy administration-record" user-select>{{ words(reading.administration) }}</text>
    <text class="course-summary">{{ decoction.course.days ? tr('本次处方：', 'This prescription: ') + decoction.course.doses + tr('剂，每日', ' sets, ') + decoction.course.daily + tr('剂，按此服法可服', ' per day, providing ') + decoction.course.days + tr('天。是否续方或疗程结束，见复诊安排。', ' days. Follow-up determines whether treatment continues.') : tr('原案未明确本次剂数、每日次数或服用天数，不补写疗程。', 'The source does not specify the set count, daily frequency or duration for this visit; no treatment course is invented.') }}</text>
    <view v-if="decoction.separate.length" class="separate-administration"><text class="casebook-label">{{ tr('单独服用的药', 'Separately administered material') }}</text><text v-for="item in decoction.separate" :key="item.name.en" class="casebook-copy">{{ words(item.name) + '：' + words(item.instruction) }}</text><text class="preparation-note">{{ tr('另服药不并入普通药的浸泡、头煎和二煎。', 'Separately administered material stays outside soaking and both decoction boils.') }}</text></view>
   </view>
   <view class="paper-card casebook-course"><text class="casebook-section-title">{{ tr('05 复诊与处方变化', '05 Follow-up and prescription changes') }}</text><view v-for="visit in reading.followups" :key="visit.label.en" class="casebook-visit"><text class="casebook-label">{{ words(visit.label) }}</text><text class="casebook-copy" user-select>{{ words(visit.text) }}</text></view><template v-if="processingFollowups.length"><button class="lesson-link followup-processing-toggle" :aria-expanded="followupProcessingExpanded" @click="followupProcessingExpanded = !followupProcessingExpanded">{{ followupProcessingExpanded ? tr('收起复诊饮片炮制 ↑', 'Hide follow-up processing ↑') : tr('复诊新增、改用饮片的炮制 ›', 'Processing of new follow-up forms ›') }}</button><view v-if="followupProcessingExpanded" class="followup-processing"><text class="preparation-note">{{ tr('仅解释对应复诊阶段的药材，不加入初诊药单。', 'These forms belong to the labelled follow-up, not the initial set.') }}</text><view v-for="group in processingFollowups" :key="group.visit" class="followup-processing-group"><text class="casebook-label">{{ words(group.label) }}</text><view class="followup-processing-names"><button v-for="profile in group.materials" :key="profile.name" :aria-expanded="expandedFollowupKey === group.visit + ':' + profile.name" @click="expandedFollowupKey = expandedFollowupKey === group.visit + ':' + profile.name ? '' : group.visit + ':' + profile.name">{{ processingName(profile) }} ›</button></view><template v-for="profile in group.materials" :key="profile.name"><MaterialProcessing v-if="expandedFollowupKey === group.visit + ':' + profile.name" :profile="profile" @show-source="copyMaterialSources" /></template></view></view></template></view>
   <view v-if="relatedHerbs.length" class="casebook-related"><text class="casebook-label">{{ tr('本案相关本草 · 延伸阅读', 'Related herbs · further reading') }}</text><view class="casebook-herbs"><button v-for="herb in relatedHerbs" :key="herb.id" class="casebook-herb" :data-case-herb="herb.id" :aria-expanded="selectedHerbId === herb.id" @click="toggleHerb(herb.id)">{{ words(herb.name) + (selectedHerbId === herb.id ? ' −' : ' +') }}</button></view><view v-if="selectedHerb" class="casebook-herb-detail"><text class="casebook-label">{{ words(selectedHerb.name) }}</text><text class="casebook-intro">{{ words(selectedHerb.nature) }}</text><view v-for="form in selectedHerb.forms" :key="form.method" class="casebook-herb-form"><text class="casebook-label">{{ words(form.name) }}</text><text class="casebook-copy">{{ words(form.use) }}</text></view><view class="herb-distribution" :data-distribution="selectedHerb.id"><text class="distribution-title">{{ tr('我国分布与产区', 'Distribution in China') }}</text><text class="distribution-regions" user-select>{{ words(selectedHerb.distribution.regions) }}</text><text class="distribution-context" user-select>{{ words(selectedHerb.distribution.context) }}</text><button class="casebook-source-action distribution-source" @click="copyDistributionSource">{{ tr('分布资料：', 'Distribution source: ') + words(selectedHerb.distribution.source) + ' ↗' }}</button></view><button class="casebook-source-action" @click="copyHerbSource">{{ tr('复制本草来源链接', 'Copy herb source link') }}</button></view></view>
   <view class="casebook-source"><button class="casebook-source-toggle" :aria-expanded="sourceExpanded" @click="sourceExpanded = !sourceExpanded">{{ sourceExpanded ? tr('收起原文出处 ↑', 'Hide original reference ↑') : tr('查看原文与资料出处 ›', 'Original article & reference ›') }}</button><text class="casebook-source-credit">{{ words(reading.source.publisher) }}</text><text v-if="sourceExpanded" class="casebook-source-text" user-select>{{ sourceText }}</text><button class="casebook-source-action casebook-copy-source" @click="copyReference">{{ tr('复制原文链接与出处', 'Copy original link & reference') }}</button><text v-if="feedback" class="casebook-feedback" role="status">{{ feedback }}</text></view>
   <button class="casebook-bottom" @click="back">{{ tr('‹ 返回列表', '‹ Back to list') }}</button>
  </template>
  <button v-if="!reading && !isListing" class="casebook-basics-link" @click="openFormulaLibrary">{{ tr('想先认识方药？查看基础资料 ›', 'New to formulas? Browse the basics ›') }}</button>
  <text class="casebook-notice">{{ tr('公开医案学习，药量为原案记录；实际用药按本人处方和药师标识准备。', 'Public cases for study. Amounts belong to the recorded encounter; actual use follows your own prescription and dispensing instructions.') }}</text>
  </template>
 </view>
</template>

<script>
 import AppMeta from '../../components/AppMeta.vue'
 import ClinicFormulaShelf from '../../components/ClinicFormulaShelf.vue'
 import { formulaById } from '../../common/clinic-formulas.js'
 import { caseFormulaContext } from '../../common/clinic-case-formulas.js'
 import { clinicStudyTarget } from '../../common/clinic-journey.js'
 import CasebookPicture from '../../components/CasebookPicture.vue'
 import MaterialProcessing from '../../components/MaterialProcessing.vue'
 import { materialProcessing, followupProcessing, processingReferenceText, PROCESSING_INTRO, PROCESSING_BOUNDARY, PROCESSING_REFERENCE, PROCESSING_METHODS } from '../../common/clinic-material-processing.js'
 import { casebookDecoction, DECOCTION_REFERENCES } from '../../common/clinic-decoction.js'
 import { localeState, tr, syncPlatformLanguage } from '../../common/i18n.js'
 import { clinicReadingContext, normalizeReadingReturn } from '../../common/clinic-reading-context.js'
 import { clinicText, CLINIC_HERBS } from '../../common/clinic-herbs.js'
 import { CASEBOOK_DOSE_GUIDE, casebookDoseSummary, CASEBOOK_TOPICS, CASEBOOK_PATTERNS, CASEBOOK_CONSTITUTIONS, CASEBOOK_READINGS, findCasebookReadings, casebookReference, casebookProportions, casebookRoute } from '../../common/clinic-casebook.js'

 export default {
  components: { AppMeta, CasebookPicture, MaterialProcessing, ClinicFormulaShelf },
  data() { return { readingNavigationPending: false, readingPageReady: false, readingPageVisible: true, formulaViewReady: false, formulaReadingView: null, returnParent: null, returnWasRestored: false, returnScrollTop: -1, returnRestoreGeneration: 0, returnFormulaView: null, pageScrollTop: 0, formulaMode: false, formulaLessonId: '', formulaContextExpanded: false, ratioExpanded: false, doseHelpExpanded: false, expandedPreparationIndex: -1, flowDetailsExpanded: false, processingGlossaryExpanded: false, selectedProcessingMethodId: 'clean', extraProcessingName: '', followupProcessingExpanded: false, expandedFollowupKey: '', query: '', browseMode: 'constitutions', constitutionId: '', patternId: '', categoryId: '', selectedReadingId: '', routeListing: false, guideExpanded: false, selectedHerbId: '', sourceExpanded: false, feedback: '' } },
  computed: {

   formulaContext() { return caseFormulaContext(this.reading) },
   locale() { return localeState.current }, total() { return CASEBOOK_READINGS.length },
   doseGuide() { return CASEBOOK_DOSE_GUIDE },
   doseSummary() { return this.reading ? casebookDoseSummary(this.reading) : null },
   decoction() { return this.reading ? casebookDecoction(this.reading) : null },
   processingIntro() { return PROCESSING_INTRO }, processingBoundary() { return PROCESSING_BOUNDARY }, processingMethods() { return PROCESSING_METHODS },
   selectedProcessingMethod() { return PROCESSING_METHODS.find(method => method.id === this.selectedProcessingMethodId) || PROCESSING_METHODS[0] },
   processingMaterials() { return this.reading ? this.reading.prescription.map(item => materialProcessing(item.name.zh)) : [] },
   processingFollowups() { return this.reading ? followupProcessing(this.reading) : [] },
   topics() { return CASEBOOK_TOPICS.map(topic => ({ ...topic, count: CASEBOOK_READINGS.filter(reading => reading.topic === topic.id).length })) },
   patterns() { return CASEBOOK_PATTERNS }, selectedPattern() { return CASEBOOK_PATTERNS.find(pattern => pattern.id === this.patternId) || null },
   constitutions() { return CASEBOOK_CONSTITUTIONS }, selectedConstitution() { return CASEBOOK_CONSTITUTIONS.find(item => item.id === this.constitutionId) || null },
   selectedGuide() { return this.selectedConstitution || this.selectedPattern },
   selectedTopic() { return this.topicFor(this.categoryId) }, isListing() { return this.routeListing },
   readings() { return findCasebookReadings(this.query, this.categoryId || 'all', this.patternId || 'all', this.constitutionId || 'all') },
   reading() { return CASEBOOK_READINGS.find(reading => reading.id === this.selectedReadingId) || null },
   sections() { return this.reading ? [['summary', tr('这位病人的情况', 'This patient’s presentation')], ['examination', tr('四诊所见', 'Examination findings')], ['reasoning', tr('为什么这样辨证', 'Why this pattern was identified')], ['principle', tr('中医治法', 'Treatment principle')], ['formula', tr('采用方剂', 'Formula used')]].map(([key, label]) => ({ key, label, text: this.words(this.reading[key]) })) : [] },
   guideSections() { return this.selectedGuide ? [['background', this.selectedConstitution ? tr('体质背景', 'Constitution background') : tr('证候背景', 'Pattern background')], ['clues', tr('辨证线索与区别', 'Clues and distinctions')]].map(([key, label]) => ({ key, label, text: this.words(this.selectedGuide[key]) })) : [] },
   proportions() { return this.reading ? casebookProportions(this.reading) : null },
   hasOtherUnits() { return this.reading ? this.reading.prescription.some(item => item.unit !== 'g') : false },
   relatedHerbs() { return this.reading ? this.reading.herbIds.map(id => CLINIC_HERBS.find(herb => herb.id === id)).filter(Boolean) : [] },
   selectedHerb() { return this.relatedHerbs.find(herb => herb.id === this.selectedHerbId) || null },
   sourceText() { return this.reading ? casebookReference(this.reading, this.locale) : '' }
  },
  onLoad(options) {
   this.applyRoute(options)
   const snapshot = normalizeReadingReturn(clinicReadingContext.restore)
   clinicReadingContext.restore = null
   if (snapshot && snapshot.route === this.readingRoute()) {
    this.returnParent = snapshot.parent; this.returnWasRestored = true
    for (const key of Object.keys(snapshot.view)) this[key] = snapshot.view[key]
    this.returnScrollTop = snapshot.scrollTop; this.returnFormulaView = snapshot.formulaView
   } else if (this.formulaMode) this.returnParent = normalizeReadingReturn(clinicReadingContext.parent)
   clinicReadingContext.parent = null
  },
  onReady() { this.readingPageReady = true; this.restoreReadingPosition() },
  onHide() { this.readingPageVisible = false; this.returnRestoreGeneration++ },
  onPageScroll(event) { if (Number.isFinite(event?.scrollTop) && event.scrollTop >= 0) this.pageScrollTop = event.scrollTop },
  onShow() {
   syncPlatformLanguage(); this.readingNavigationPending = false; this.readingPageVisible = true
   if (this.returnScrollTop >= 0) { this.restoreReadingPosition(); return }
   // Wait until the H5 router has applied its own document scroll reset.
   // #ifdef H5
   const scrollTop = this._listScrollTop || 0
   if (this.isListing && !this.reading && scrollTop) this.$nextTick(() => requestAnimationFrame(() => uni.pageScrollTo({ scrollTop, duration: 0 })))
   // #endif
  },
  methods: {
   tr,
   words(value) { return clinicText(value, this.locale) },
   processingFor: materialProcessing,
   processingName(profile) { const original = [...this.reading.prescription, ...(this.reading.separate || [])].find(item => item.name.zh === profile.name); if (original) return this.words(original.name); return this.locale === 'en-US' ? ({ '醋北柴胡':'Vinegar Chai Hu','炒白术':'Roasted Bai Zhu','醋郁金':'Vinegar Yu Jin','盐知母':'Salt Zhi Mu','砂仁':'Sha Ren','川芎':'Chuan Xiong','醋香附':'Vinegar Xiang Fu','山茱萸':'Shan Zhu Yu','龙眼肉':'Long Yan Rou','苍术':'Cang Zhu','炒扁豆':'Roasted Bian Dou','茯苓':'Fu Ling','薏苡仁':'Yi Yi Ren','山药':'Shan Yao','炒淮山':'Roasted Huai Shan','吴茱萸':'Wu Zhu Yu','丹参':'Dan Shen' }[profile.name] || '') : profile.name },
   copyMaterialSources(profile) { this.copyText(processingReferenceText(profile, this.locale), tr('本味炮制出处已复制。', 'Material processing sources copied.')) },
   copyProcessingOverview() { this.copyText(this.words(PROCESSING_REFERENCE.title) + '\n' + PROCESSING_REFERENCE.url, tr('炮制说明出处已复制。', 'Processing overview source copied.')) },
   togglePreparation(index) { if (this.decoction && this.decoction.materials[index]) this.expandedPreparationIndex = this.expandedPreparationIndex === index ? -1 : index },
   copyDecoctionSources() { const ids = new Set(['sequence', 'standard', ...this.decoction.materials.flatMap(item => item.referenceIds)]); this.copyText([casebookReference(this.reading, this.locale), ...DECOCTION_REFERENCES.filter(item => ids.has(item.id)).map(item => this.words(item.title) + '\n' + item.url)].join('\n\n'), tr('煎煮资料来源已复制。', 'Decoction references copied.')) },
   copyDoseSource() { this.copyText(this.words(this.doseGuide.reference.title) + '\n' + this.doseGuide.reference.url, tr('剂数说明来源已复制。', 'Administration reference copied.')) },
   topicFor(id) { return CASEBOOK_TOPICS.find(topic => topic.id === id) || null },
   patternCount(id) { return CASEBOOK_READINGS.filter(reading => reading.patternIds.includes(id)).length },
   constitutionCount(id) { return findCasebookReadings('', 'all', 'all', id).length },
   amountText(item) { return item.amount + (item.unit === 'g' ? 'g' : item.unit === 'slice' ? tr('片', ' slices') : tr('枚', ' fruits')) },
   applyRoute(options = {}) {
    this.formulaMode = options.view === 'formulas'; this.formulaLessonId = formulaById(options.formula) ? options.formula : ''; this.formulaContextExpanded = false
    this.ratioExpanded = false; this.doseHelpExpanded = false; this.expandedPreparationIndex = -1; this.flowDetailsExpanded = false
    this.processingGlossaryExpanded = false; this.selectedProcessingMethodId = 'clean'; this.extraProcessingName = ''; this.followupProcessingExpanded = false; this.expandedFollowupKey = ''
    this.constitutionId = CASEBOOK_CONSTITUTIONS.some(item => item.id === options.constitution) ? options.constitution : ''
    this.patternId = CASEBOOK_PATTERNS.some(item => item.id === options.pattern) ? options.pattern : ''
    this.categoryId = options.topic === 'all' || this.topicFor(options.topic) ? options.topic : ''
    let query = typeof options.query === 'string' ? options.query : ''
    // Native onLoad retains URL escapes; H5 has already decoded the value.
    // #ifndef H5
    try { query = decodeURIComponent(query) } catch { /* Preserve malformed literal input. */ }
    // #endif
    this.query = query.slice(0, 64)
    this.selectedReadingId = CASEBOOK_READINGS.some(item => item.id === options.reading) ? options.reading : ''
    this.routeListing = Boolean(this.constitutionId || this.patternId || this.categoryId || this.query.trim())
   },
   setQuery(event) { this.query = String(event.detail.value || '').slice(0, 64) },
   clearQuery() { this.query = '' },
   submitSearch() { if (!this.isListing && this.query.trim()) uni.navigateTo({ url: casebookRoute({ topic: 'all', query: this.query }) }) },
   selectTopic(id) { if (id !== 'all' && !this.topicFor(id)) return; const url = casebookRoute({ topic: id, query: this.query }); if (this.isListing) uni.redirectTo({ url }); else uni.navigateTo({ url }) },
   selectPattern(id) { if (CASEBOOK_PATTERNS.some(item => item.id === id)) uni.navigateTo({ url: casebookRoute({ pattern: id, query: this.query }) }) },
   selectConstitution(id) { if (CASEBOOK_CONSTITUTIONS.some(item => item.id === id)) uni.navigateTo({ url: casebookRoute({ constitution: id, query: this.query }) }) },
   openReading(id) {
    if (!this.readings.some(item => item.id === id)) return
    // Capture at navigation; repeated H5 pages do not reliably emit onPageScroll.
    // #ifdef H5
    if (typeof window !== 'undefined') this._listScrollTop = window.scrollY
    // #endif
    uni.navigateTo({ url: casebookRoute({ constitution: this.constitutionId, pattern: this.patternId, topic: this.categoryId, query: this.query, reading: id }) })
   },
   readingRoute() {
    const id = this.formulaReadingView?.selectedId || this.formulaLessonId
    return this.formulaMode ? '/pages/casebook/casebook?view=formulas' + (formulaById(id) ? '&formula=' + id : '') : casebookRoute({ constitution: this.constitutionId, pattern: this.patternId, topic: this.categoryId, query: this.query, reading: this.selectedReadingId })
   },
   captureReadingReturn() {
    const shelf = this.formulaReadingView, formula = formulaById(shelf?.selectedId || this.formulaLessonId)
    const scrollTop = typeof window !== 'undefined' && Number.isFinite(window.scrollY) ? window.scrollY : this.pageScrollTop
    return normalizeReadingReturn({ route: this.readingRoute(), kind: this.formulaMode ? 'formula' : 'casebook', title: this.reading?.title || formula?.name, scrollTop, view: this, formulaView: shelf, parent: this.returnParent })
   },
   receiveFormulaView(view = {}) { this.formulaReadingView = { selectedId: formulaById(view.selectedId) ? view.selectedId : '', ingredientsOpen: view.ingredientsOpen === true, moreOpen: view.moreOpen === true, showAll: view.showAll === true } },
   formulaReadingReady(view) { this.receiveFormulaView(view); this.formulaViewReady = true; this.restoreReadingPosition() },
   restoreReadingPosition() {
    if (!this.readingPageVisible || !this.readingPageReady || this.formulaMode && !this.formulaViewReady || this.returnScrollTop < 0) return
    const generation = ++this.returnRestoreGeneration, scrollTop = this.returnScrollTop
    this.$nextTick(() => {
     if (generation !== this.returnRestoreGeneration || this.returnScrollTop < 0) return
     this.$nextTick(() => {
      const apply = () => { if (generation !== this.returnRestoreGeneration || this.returnScrollTop < 0) return; this.returnScrollTop = -1; uni.pageScrollTo({ scrollTop, duration: 0 }) }
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(apply)); else apply()
     })
    })
   },
   openFormulaLibrary() {
    if (this.readingNavigationPending) return
    this.readingNavigationPending = true
    const parent = this.captureReadingReturn(); clinicReadingContext.parent = parent
    uni.navigateTo({ url: '/pages/casebook/casebook?view=formulas', fail: () => { this.readingNavigationPending = false; if (clinicReadingContext.parent === parent) clinicReadingContext.parent = null; uni.showToast({ title: tr('暂时未能打开，请再试一次。', 'Could not open. Please try again.'), icon: 'none' }) } })
   },
   openFormulaMaterial(id) {
    if (!CLINIC_HERBS.some(item => item.id === id) || this.readingNavigationPending) return
    this.readingNavigationPending = true
    const origin = { herbId: id, snapshot: this.captureReadingReturn() }; clinicReadingContext.origin = origin
    clinicStudyTarget.cabinet = id
    uni.switchTab({ url: '/pages/clinic/clinic', fail: () => { this.readingNavigationPending = false; if (clinicReadingContext.origin === origin) clinicReadingContext.origin = null; if (clinicStudyTarget.cabinet === id) clinicStudyTarget.cabinet = ''; uni.showToast({ title: tr('暂时未能打开，请再试一次。', 'Could not open. Please try again.'), icon: 'none' }) } })
   },
   parentReadingRoute() { return this.formulaMode ? casebookRoute() : this.reading ? casebookRoute({ constitution: this.constitutionId, pattern: this.patternId, topic: this.categoryId || (this.patternId || this.constitutionId ? '' : this.reading.topic), query: this.query }) : this.isListing ? casebookRoute() : '' },
   back() {
    if (this.returnWasRestored) {
     if (this.readingNavigationPending) return
     this.readingNavigationPending = true
     const parent = normalizeReadingReturn(this.returnParent), route = parent?.route || this.parentReadingRoute()
     if (!route) { uni.switchTab({ url: '/pages/clinic/clinic', fail: () => { this.readingNavigationPending = false } }); return }
     const snapshot = parent || normalizeReadingReturn({ route }); clinicReadingContext.restore = snapshot
     uni.redirectTo({ url: route, fail: () => { this.readingNavigationPending = false; if (clinicReadingContext.restore === snapshot) clinicReadingContext.restore = null; uni.showToast({ title: tr('暂时未能返回，请再试一次。', 'Could not return. Please try again.'), icon: 'none' }) } })
     return
    }
    if (this.formulaMode) { const fallback = () => uni.redirectTo({ url: casebookRoute() }); if (typeof getCurrentPages === 'function' && getCurrentPages().length < 2) fallback(); else uni.navigateBack({ delta: 1, fail: fallback }); return }

    const parent = this.parentReadingRoute()
    const fallback = () => parent ? uni.redirectTo({ url: parent }) : uni.switchTab({ url: '/pages/clinic/clinic' })
    if (typeof getCurrentPages === 'function' && getCurrentPages().length < 2) { fallback(); return }
    uni.navigateBack({ delta: 1, fail: fallback })
   },
   toggleHerb(id) { if (this.relatedHerbs.some(herb => herb.id === id)) this.selectedHerbId = this.selectedHerbId === id ? '' : id },
   copyText(text, success) { uni.setClipboardData({ data: text, showToast: false, success: () => { this.feedback = success; uni.showToast({ title: success, icon: 'none' }) }, fail: () => { this.feedback = tr('未能复制，请重试。', 'Could not copy. Try again.'); uni.showToast({ title: this.feedback, icon: 'none' }) } }) },
   copyReference() { if (this.reading) this.copyText(this.sourceText, tr('资料出处已复制。', 'Reference copied.')) },
   copyGuideSources() { if (this.selectedGuide) this.copyText(this.selectedGuide.references.map(item => this.words(item.title) + '\n' + item.url).join('\n\n'), tr('背景资料来源已复制。', 'Background sources copied.')) },
   copyDistributionSource() { if (this.selectedHerb) this.copyText(this.selectedHerb.distribution.url, tr('分布资料链接已复制。', 'Distribution source copied.')) },
   copyHerbSource() { if (this.selectedHerb) this.copyText(this.selectedHerb.url + (this.selectedHerb.extraUrl ? '\n' + this.selectedHerb.extraUrl : ''), tr('本草来源链接已复制。', 'Herb source link copied.')) }
  }
 }
</script>

<style scoped>
 .casebook-page { max-width: 760px; margin: 0 auto; padding: 12px 16px 32px; box-sizing: border-box; overflow-wrap: anywhere; color: #46372b; font-size: 14px; line-height: 1.75; }
 .casebook-page button, .casebook-page input { font-family: inherit; font-size: inherit; }.casebook-page button { min-height: 44px; margin: 0; cursor: pointer; border: 0; line-height: 1.75; }.casebook-page button::after { border: 0; }.casebook-page button:focus-visible, .casebook-page input:focus-visible { outline: 3px solid #204f3e; outline-offset: 2px; }
 .casebook-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 44px; }.casebook-back { background: none; text-align: left; color: #204f3e; padding: 6px 0; font-size: 13px !important; }.casebook-eyebrow { display: block; font-size: 12px; color: #847461; margin-top: 4px; }.casebook-title { display: block; font-size: 28px; font-weight: 700; line-height: 1.45; margin: 6px 0; }.casebook-intro { display: block; font-size: 13px; line-height: 1.8; color: #847461; }
 .reading-tabs { display: flex; gap: 8px; margin: 18px 0 0; }.reading-tabs button { padding: 8px 14px; border: 1px solid #dec9a9 !important; border-radius: 10px; background: #fffcf5; color: #754c2e; }.reading-tabs .selected { background: #edf4e9; border-color: #507957 !important; color: #507957; }.casebook-distinction { margin: 0 0 14px; }
 .casebook-search { display: flex; align-items: center; gap: 6px; padding: 2px 8px 2px 12px; background: #fffcf5; border: 1px solid #dec9a9; border-radius: 12px; margin: 18px 0; }.casebook-search input { min-width: 0; flex: 1; width: 100%; height: 44px; background: none; color: #46372b; }.casebook-clear, .casebook-submit { background: none; color: #204f3e; padding: 5px; font-size: 12px !important; flex-shrink: 0; }.casebook-submit[disabled] { color: #a69e92; }
 .casebook-section-heading { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 18px 0 10px; }.casebook-section-title { display: block; font-size: 16px; font-weight: 600; color: #754c2e; }.casebook-count { color: #847461; font-size: 12px; flex-shrink: 0; }.casebook-all { display: flex; align-items: center; justify-content: flex-end; background: none; color: #204f3e; font-size: 12px !important; padding: 0; text-align: right; }
 .casebook-categories { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 12px; }.casebook-category, .casebook-pattern { display: flex; flex-direction: column; align-items: flex-start; justify-content: space-between; gap: 8px; min-width: 0; min-height: 140px !important; padding: 16px; text-align: left; background: #fff8e7; border: 1px solid #dec9a9 !important; border-radius: 13px; color: #46372b; }.casebook-category-name { display: block; font-size: 18px; font-weight: 600; line-height: 1.5; }.casebook-category-note { display: block; color: #847461; font-size: 12px; line-height: 1.7; }.casebook-category-count { font-size: 12px; color: #507957; }
 .casebook-reading { display: block; width: 100%; min-width: 0; box-sizing: border-box; text-align: left; margin: 10px 0 !important; padding: 18px; background: #fff8e7; border: 1px solid #dec9a9 !important; border-radius: 13px; color: #46372b; }.casebook-reading-title { display: block; font-size: 19px; font-weight: 600; line-height: 1.6; }.casebook-reading-summary { display: block; font-size: 13px; color: #847461; margin: 8px 0; line-height: 1.85; }.casebook-formula { display: block; font-size: 12px; color: #507957; margin: 8px 0; }.casebook-reading-meta { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: #847461; }.casebook-open { color: #204f3e; }.casebook-empty { padding: 24px 18px; border: 1px solid #dec9a9; border-radius: 13px; background: #fff8e7; color: #847461; }.casebook-reset { display: block; background: none; color: #204f3e; padding: 8px 0; text-align: left; }
 .pattern-guide { margin-top: 18px; padding: 14px 18px; border: 1px solid #e1d6c5; border-radius: 12px; background: #fffcf5; }.casebook-guide-toggle { display: block; width: 100%; text-align: left; background: none; color: #204f3e; font-size: 13px !important; padding: 0; }.pattern-guide .casebook-paragraph { margin-top: 16px; }
 .casebook-constitution { display: flex; flex-direction: column; align-items: stretch; gap: 8px; min-width: 0; min-height: 258px !important; padding: 16px; text-align: left; background: #fff8e7; border: 1px solid #dec9a9 !important; border-radius: 13px; color: #46372b; }.constitution-portrait { display: block; width: 100%; height: 144px; mix-blend-mode: multiply; }.casebook-constitution .casebook-category-count { margin-top: auto; line-height: 1.7; }
 .casebook-constitution-detail { display: flex; gap: 12px; align-items: center; padding: 14px; margin-top: 14px; background: #fff8e7; border: 1px solid #dec9a9; border-radius: 13px; }.constitution-detail-portrait { display: block; width: 112px; height: 128px; flex-shrink: 0; mix-blend-mode: multiply; }.casebook-constitution-detail > view { min-width: 0; }.casebook-constitution-detail .casebook-category-note { margin-top: 8px; }
 .casebook-badge { display: inline-block; margin: 10px 0 4px; padding: 2px 9px; border: 1px solid #c8d6bf; background: #edf4e9; border-radius: 6px; font-size: 12px; color: #507957; }.casebook-detail, .paper-card { background: #fff8e7; border: 1px solid #dec9a9; border-radius: 14px; margin-top: 16px; padding: 20px; }.casebook-paragraph + .casebook-paragraph, .casebook-preparation .casebook-paragraph { margin-top: 18px; }.casebook-label { display: block; font-size: 14px; font-weight: 600; color: #754c2e; margin-bottom: 8px; }.casebook-copy { display: block; font-size: 15px; line-height: 1.95; }.casebook-copy, .casebook-source-text, .prescription-name { -webkit-user-select: text; user-select: text; }
 .casebook-ratio-note { margin: 12px 0; font-size: 12px; }.prescription-row { display: grid; grid-template-columns: minmax(0,1fr) 84px; gap: 8px; align-items: center; padding: 10px 0; border-bottom: 1px solid #e6d8bd; }.prescription-row.with-ratio { grid-template-columns: minmax(0,1fr) 64px 44px; }.prescription-head { font-size: 12px; color: #847461; }.prescription-name { display: block; font-size: 15px; }.prescription-instruction { display: block; color: #847461; font-size: 12px; line-height: 1.6; }.prescription-amount, .prescription-parts { text-align: right; font-variant-numeric: tabular-nums; }.prescription-parts { color: #507957; }.casebook-separate, .casebook-compatibility { margin-top: 20px; }.casebook-visit { margin-top: 18px; padding-left: 14px; border-left: 2px solid #c8d6bf; }
 .casebook-related { margin-top: 22px; }.casebook-herbs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }.casebook-herb { background: #edf4e9; color: #507957; border: 1px solid #c8d6bf !important; border-radius: 8px; padding: 8px 12px; text-align: left; }.casebook-herb-detail { margin-top: 12px; padding: 18px; background: #fff8e7; border: 1px solid #dec9a9; border-radius: 12px; }.casebook-herb-form { margin-top: 14px; }.casebook-herb-form .casebook-copy { font-size: 13px; }
 .casebook-source { background: #fffcf5; border: 1px solid #e1d6c5; border-radius: 12px; margin-top: 14px; padding: 18px; font-size: 12px; color: #847461; }.casebook-source-toggle, .casebook-source-action { display: block; width: 100%; text-align: left; background: none; color: #204f3e; padding: 0; font-size: 12px !important; }.casebook-source-credit { display: block; margin: 4px 0; }.casebook-source-text { display: block; white-space: pre-wrap; line-height: 1.9; margin: 12px 0; }.casebook-feedback { display: block; margin-top: 8px; color: #507957; }.casebook-bottom { margin-top: 14px !important; background: none; color: #204f3e; padding: 6px 0; }.casebook-notice { display: block; margin-top: 20px; border-top: 1px solid #e7ded0; padding-top: 14px; color: #847461; font-size: 12px; line-height: 1.8; }
 @media (max-width: 350px) { .casebook-page { padding: 10px 12px 28px; }.casebook-categories { gap: 9px; }.casebook-category, .casebook-pattern { padding: 12px; }.casebook-category-name { font-size: 16px; }.casebook-detail, .paper-card { padding: 16px; }.casebook-title { font-size: 25px; }.prescription-row.with-ratio { grid-template-columns: minmax(0,1fr) 54px 35px; gap: 6px; } }
 @media (min-width: 680px) { .casebook-page { padding-top: 20px; }.casebook-detail, .paper-card { padding: 28px; }.casebook-copy { font-size: 16px; } }
 @media (max-width: 350px) { .casebook-constitution { padding: 12px; }.constitution-detail-portrait { width: 88px; height: 112px; }.casebook-constitution-detail { padding: 12px; gap: 10px; } }
 .herb-distribution { margin: 18px 0; padding-top: 16px; border-top: 1px solid #ded8c6; }
 .distribution-title, .distribution-regions, .distribution-context { display: block; }
 .distribution-title { margin-bottom: 10px; color: #61583f; font-size: 16px; font-weight: 600; }
 .distribution-regions { font-size: 14px; line-height: 1.9; }
 .distribution-context { margin-top: 8px; color: #797564; font-size: 12px; line-height: 1.8; }
 .distribution-source { display: block; width: 100%; text-align: left; white-space: normal; overflow-wrap: anywhere; font-size: 12px; line-height: 1.7; }

 .dose-guide { margin: 14px 0 8px; padding: 12px; border: 1px solid #d4dfc9; border-radius: 12px; background: #f0f5eb; }
 .dose-one { display: flex; align-items: center; gap: 10px; }.dose-one > view { min-width: 0; }.dose-title { display: block; font-size: 16px; font-weight: 600; line-height: 1.5; color: #50694f; }.dose-summary { display: block; margin-top: 5px; font-size: 12px; line-height: 1.6; color: #6f725e; }
 .dose-definition { display: block; margin-top: 10px; font-size: 14px; line-height: 1.8; }.dose-note { display: block; margin-top: 8px; font-size: 12px; line-height: 1.8; color: #6f725e; }.dose-packets { display: flex; justify-content: space-around; margin-top: 10px; }.dose-packet { display: flex; align-items: center; flex-direction: column; gap: 4px; font-size: 12px; color: #795436; }
 .lesson-link { display: block; margin: 8px 0 0 !important; padding: 6px 0; background: none; color: #204f3e; text-align: left; font-size: 12px; line-height: 1.7; white-space: normal; }.ratio-toggle { min-height: 44px; }.dose-toggle { width: 100%; }

 /* Compact case reading with visibly separated clinical, preparation and follow-up sections. */
 .casebook-page { line-height: 1.65; }.casebook-title { font-size: 25px; line-height: 1.35; }.casebook-intro { font-size: 12px; line-height: 1.6; }
 .casebook-detail, .paper-card { margin-top: 12px; padding: 14px; border-radius: 11px; }.casebook-section-title { padding-bottom: 9px; margin-bottom: 4px; border-bottom: 1px solid #d8c5a5; font-size: 16px; line-height: 1.5; }
 .casebook-copy { font-size: 14px; line-height: 1.65; }.casebook-label { font-size: 13px; line-height: 1.5; margin-bottom: 5px; }.casebook-paragraph + .casebook-paragraph { margin-top: 10px; padding-top: 9px; border-top: 1px solid #e7dcc7; }.casebook-detail > .casebook-paragraph { margin-top: 10px; }.casebook-visit { margin-top: 12px; padding-left: 10px; }
 .dose-guide { margin: 10px 0 6px; padding: 10px; }.dose-title { font-size: 14px; }.dose-definition { margin-top: 6px; font-size: 13px; line-height: 1.6; }.dose-note, .dose-summary { line-height: 1.6; }.prescription-row { padding: 7px 0; }.prescription-name { font-size: 14px; line-height: 1.5; }
 .preparation-toggle { width: 100%; margin: 0 !important; padding: 0; text-align: left; background: none; color: inherit; line-height: 1.5; }.preparation-summary { display: block; margin-top: 2px; color: #7b735f; font-size: 11px; line-height: 1.5; }.preparation-detail { display: block; margin-top: 6px; padding: 8px; border-left: 2px solid #a6bb95; background: #f1f4e8; color: #5d634e; font-size: 12px; line-height: 1.65; }
 .handling-tag { display: block; margin-top: 3px; color: #507957; font-size: 10px; line-height: 1.5; }.confirm-tag { color: #96703a; }.preparation-note, .timing-reference, .course-summary { display: block; margin-top: 8px; font-size: 12px; line-height: 1.65; color: #766d5b; }.timing-reference { padding: 8px; border-radius: 6px; background: #eef2e7; color: #5c7150; }
 .preparation-confirm { margin-top: 8px; padding: 8px; border-left: 3px solid #c5a26a; background: #f9efd9; font-size: 12px; line-height: 1.65; }.preparation-confirm .casebook-label { color: #8c6632; margin-bottom: 3px; }
 .decoction-step { display: flex; gap: 9px; padding: 11px 0; }.decoction-step + .decoction-step { border-top: 1px solid #e2d5bc; }.decoction-number { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 23px; height: 23px; border-radius: 50%; background: #e6edde; color: #53764a; font-size: 12px; font-weight: 600; }.decoction-step-content { flex: 1; min-width: 0; }.decoction-step-heading { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 8px; color: #754c2e; font-size: 13px; line-height: 1.6; font-weight: 600; }.decoction-time { color: #507957; font-size: 11px; font-weight: 400; }.decoction-body { display: block; margin-top: 4px; font-size: 13px; line-height: 1.65; }.decoction-reference { margin-top: 6px !important; line-height: 1.7; }.administration-record { margin-top: 10px; }.course-summary { padding-top: 8px; border-top: 1px dashed #d8c5a5; }.separate-administration { margin-top: 10px; padding-top: 9px; border-top: 1px solid #e2d5bc; }
 @media (max-width: 350px) { .casebook-detail, .paper-card { padding: 12px; }.casebook-section-title { font-size: 15px; }.decoction-step { gap: 7px; }.prescription-row.with-ratio { grid-template-columns: minmax(0,1fr) 52px 34px; } }

 .prescription-row > .prescription-amount, .prescription-row > .prescription-parts { align-self: start; padding-top: 1px; }
 .preparation-table-hint { display: block; margin: 7px 0 2px; font-size: 11px; color: #847461; line-height: 1.5; }
 .processing-primer { margin-top: 9px; padding: 9px; background: #f2f4e8; border-radius: 7px; }.processing-primer .preparation-note { margin: 0; }.processing-primer .lesson-link { margin-top: 3px; }
 .processing-boundary { font-size: 11px; }.processing-methods { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 5px; margin: 6px 0; }.processing-methods button { min-width: 0; min-height: 36px; padding: 5px 3px; background: #fffcf4; border: 1px solid #d7c8ab !important; border-radius: 6px; font-size: 11px !important; line-height: 1.4; color: #756045; }.processing-methods .selected { background: #e3eddc; border-color: #829772 !important; color: #48663e; }.processing-method-explanation { padding: 8px; background: #fffcf4; border-radius: 6px; font-size: 12px; line-height: 1.6; }
 .processing-row-summary { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; color: #68815b; font-size: 11px; line-height: 1.5; }.before-boiling { padding: 8px 0 0; }.before-boiling .preparation-detail { margin: 0; padding: 0; border: 0; background: none; }.before-boiling .casebook-label { margin: 0 0 3px; font-size: 12px; color: #847461; }
 .method-timing-note { display: block; margin-top: 6px; padding-top: 6px; border-top: 1px solid #e1d5bd; color: #81745f; font-size: 11px; line-height: 1.6; }
 .material-details { grid-column: 1 / -1; min-width: 0; }
 .followup-processing-group { padding-top: 9px; margin-top: 9px; border-top: 1px solid #e0d3bb; }.followup-processing-names { display: flex; flex-wrap: wrap; gap: 5px; }.followup-processing-names button { min-height: 36px; padding: 6px 9px; border: 1px solid #d2c5a9 !important; border-radius: 6px; background: #fffdf5; color: #6e654d; font-size: 12px !important; line-height: 1.4; }
</style>

<style scoped>
.case-formula-card { margin:14px 0 18px; padding:14px 16px; border:1px solid #c6d6ca; border-radius:16px; background:#edf3ee; color:#294d3b; line-height:1.7; }
.case-formula-label { display:block; font-size:13px; font-weight:600; color:#5d735f; }.case-formula-name { display:block; margin:3px 0 6px; font-size:20px; font-weight:700; line-height:1.5; }
.case-formula-connection { display:block; font-size:14px; }.case-formula-card .case-formula-toggle { display:flex; justify-content:flex-start; align-items:center; min-height:44px; margin:8px 0 0; padding:7px 0; background:transparent; border:0; color:#204f3e; font-size:14px; line-height:1.6; text-align:left; }.case-formula-toggle::after { border:0; }
.case-formula-explanation { font-size:14px; padding-top:8px; }.case-formula-explanation > text { display:block; margin-bottom:10px; }.case-formula-step { display:flex; gap:10px; margin:12px 0; }.case-formula-number { display:flex; align-items:center; justify-content:center; width:26px; height:26px; flex-shrink:0; border-radius:50%; background:#dce8df; font-size:14px; }.case-formula-step > view { flex:1; min-width:0; }.case-formula-step > view > text { display:block; }.case-formula-step-title { font-weight:600; margin-bottom:3px; }
.prescription-formula-link { display:block; padding:10px 12px; margin:10px 0; border-radius:10px; background:#edf3ee; color:#375540; font-size:14px; line-height:1.7; }
.casebook-basics-link { display:flex; align-items:center; justify-content:flex-start; min-height:44px; margin:16px 0; padding:6px 0; border:0; background:transparent; color:#59705e; font-size:14px; line-height:1.6; text-align:left; }.casebook-basics-link::after { border:0; }
</style>
