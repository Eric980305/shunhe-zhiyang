<template>
	<view class="page-shell store-page wellness-page">
		<view class="store-topline"><view><text class="wellness-kicker">{{ locale === 'en-US' ? 'NATURE IN THE EVERYDAY' : '草木相伴，好好生活' }}</text><text class="wellness-heading">{{ locale === 'en-US' ? 'Botanical living' : '草本生活' }}</text></view><AppMeta compact /></view>
		<view class="page-heading store-feature">
			<view class="store-feature-copy"><text class="feature-eyebrow">{{ locale === 'en-US' ? 'SMALL EVERYDAY RITUALS' : '把自然，带在身边' }}</text><text class="page-title">{{ copy.title }}</text><text class="page-subtitle">{{ copy.subtitle }}</text></view><StoreProductArt category="skincare" :size="96" />
		</view>

        <CategoryFilter :items="categories" :selected="activeCategory" :open="categoriesOpen" prefix="category-" :anchor="categoryScrollReady ? 'category-' + activeCategory : ''" :top-space="22" :bottom-space="0" :title="locale === 'en-US' ? 'Product categories' : '商品分类'" :more-label="locale === 'en-US' ? 'More product categories' : '更多商品分类'" :close-label="locale === 'en-US' ? 'Close categories' : '关闭分类菜单'" @toggle="categoriesOpen = !categoriesOpen" @close="categoriesOpen = false" @select="selectCategory" />

		<text v-if="activeCategory === 'all' || activeCategory === 'bracelets' || activeCategory === 'fragrance'" class="catalog-note">{{ copy.aromaticNote }}</text>

		<view class="product-list">
			<view v-for="product in filteredProducts" :key="product.id" class="product-row">
				<view class="product-visual" :class="'product-tone-' + product.category"><StoreProductArt v-if="product.category !== 'books'" :category="product.category" :size="102" /><AppIcon v-else type="library" :size="46" /><text class="product-category-label">{{ product.category === 'books' ? (locale === 'en-US' ? 'READ & EXPLORE' : '阅读与研习') : (locale === 'en-US' ? 'Product illustration' : '商品示意') }}</text></view>
				<view class="product-content">
					<text class="product-name">{{ productName(product) }}</text>
					<text v-if="product.tagZh" class="product-tag">{{ productTag(product) }}</text>
					<text class="product-description">{{ productDescription(product) }}</text>
					<text class="product-price"><text class="price-label">{{ copy.examplePrice }}</text> ¥ {{ product.price }}</text>
				</view>
				<button class="detail-button" @click="showDetails(product)">{{ copy.details }}</button>
			</view>
		</view>
	</view>
</template>

<script>
	import { nextTick } from 'vue'
	import AppMeta from '../../components/AppMeta.vue'
	import AppIcon from '../../components/AppIcon.vue'
	import CategoryFilter from '../../components/CategoryFilter.vue'
	import StoreProductArt from '../../components/StoreProductArt.vue'
	import { localeState, syncPlatformLanguage } from '../../common/i18n.js'

	export default {
		components: { AppMeta, AppIcon, StoreProductArt, CategoryFilter },
		data() {
			return {
				activeCategory: 'all',
                categoriesOpen: false,
				categoryScrollReady: true,
				products: [
					{ id: 1, category: 'tea', markZh: '茶', markEn: 'T', nameZh: '养生茶饮体验装', nameEn: 'Herbal Tea Sampler', descriptionZh: '甄选草本，清润日常', descriptionEn: 'Selected herbs for a refreshing daily ritual', price: '39.00' },
					{
						id: 2, category: 'bracelets', kind: 'bracelet', markZh: '珠', markEn: 'B',
						nameZh: '陈皮藿香香珠手串', nameEn: 'Citrus & Herb Bracelet',
						tagZh: '痰湿质参考', tagEn: 'Phlegm-dampness reference',
						descriptionZh: '柑橘草本调 · 日常轻香佩戴', descriptionEn: 'Citrus-herbal scent · Everyday wear',
						detailZh: '陈皮、藿香香调灵感。体质标签仅作选款参考，不表示佩戴可改善体质。',
						detailEn: 'Citrus peel and patchouli-inspired scent. The label guides selection; it is not a claim to change constitution.', price: '89.00'
					},
					{
						id: 3, category: 'bracelets', kind: 'bracelet', markZh: '珠', markEn: 'B',
						nameZh: '玫瑰佛手香珠手串', nameEn: 'Rose & Citron Bracelet',
						tagZh: '气郁质参考', tagEn: 'Qi-stagnation reference',
						descriptionZh: '花香柑橘调 · 通勤放松时刻', descriptionEn: 'Floral-citrus scent · A daily pause',
						detailZh: '玫瑰、佛手香调灵感。体质标签仅作选款参考，不表示佩戴可改善体质。',
						detailEn: 'Rose and citron-inspired scent. The label guides selection; it is not a claim to change constitution.', price: '99.00'
					},
					{
						id: 5, category: 'bracelets', kind: 'bracelet', markZh: '珠', markEn: 'B',
						nameZh: '艾草桂香香珠手串', nameEn: 'Mugwort & Spice Bracelet',
						tagZh: '阳虚质参考', tagEn: 'Yang-deficiency reference',
						descriptionZh: '温暖草木调 · 秋冬日常佩戴', descriptionEn: 'Warm herbal scent · Autumn/winter wear',
						detailZh: '艾草、桂香香调灵感。体质标签仅作选款参考，不表示佩戴可改善体质。',
						detailEn: 'Mugwort and cinnamon-inspired scent. The label guides selection; it is not a claim to change constitution.', price: '89.00'
					},
					{
						id: 6, category: 'bracelets', kind: 'bracelet', markZh: '珠', markEn: 'B',
						nameZh: '檀香陈皮香珠手串', nameEn: 'Sandalwood & Citrus Bracelet',
						tagZh: '平和质参考', tagEn: 'Balanced constitution reference',
						descriptionZh: '柔和木香调 · 日常搭配', descriptionEn: 'Soft woody scent · Everyday styling',
						detailZh: '檀香、陈皮香调灵感。体质标签仅作选款参考，不表示佩戴可改善体质。',
						detailEn: 'Sandalwood and citrus peel-inspired scent. The label guides selection; it is not a claim to change constitution.', price: '109.00'
					},
					{
						id: 7, category: 'fragrance', kind: 'diffuser', markZh: '薰', markEn: 'A',
						nameZh: '晚安草本无火香薰', nameEn: 'Bedtime Herbal Diffuser',
						tagZh: '睡前放松', tagEn: 'Bedtime relaxation',
						descriptionZh: '薰衣草木香调 · 睡前慢下来', descriptionEn: 'Lavender-wood scent · Wind down',
						detailZh: '薰衣草、木香香调灵感，用于营造睡前放松氛围；不承诺助眠效果或治疗失眠。',
						detailEn: 'Lavender and woody scent concept for a bedtime ritual. No guaranteed sleep benefit or insomnia treatment.', price: '79.00'
					},
					{
						id: 8, category: 'fragrance', kind: 'diffuser', markZh: '薰', markEn: 'A',
						nameZh: '书房清香无火香薰', nameEn: 'Study Herbal Diffuser',
						tagZh: '学习工作', tagEn: 'Study & work',
						descriptionZh: '薄荷柑橘调 · 陪伴专注时刻', descriptionEn: 'Mint-citrus scent · Your focus setting',
						detailZh: '薄荷、柑橘香调灵感，用于布置学习与工作空间；不承诺提高认知能力。',
						detailEn: 'Mint and citrus scent concept for study or work surroundings. No guaranteed cognitive improvement.', price: '79.00'
					},
					{ id: 4, category: 'books', markZh: '书', markEn: 'B', nameZh: '中医入门读本', nameEn: 'Chinese Medicine Primer', descriptionZh: '了解中医，开启健康生活', descriptionEn: 'An accessible introduction to Chinese medicine', price: '45.00' },
					{ id: 9, category: 'skincare', markZh: '护', markEn: 'S', nameZh: '草本保湿护肤套装', nameEn: 'Botanical Skincare Set', descriptionZh: '草本灵感 · 日常清洁与保湿', descriptionEn: 'Botanical-inspired cleansing and daily hydration', price: '129.00' }
				]
			}
		},
		computed: {
			locale() {
				return localeState.current
			},
			copy() {
				return this.locale === 'en-US' ? {
					title: 'Selected Wellness Goods',
					subtitle: 'Demo catalog · Example prices · Purchasing unavailable',
					details: 'Details',
					examplePrice: 'Example',
					aromaticNote: 'TCM constitution labels are selection references, not treatment recommendations.',
					close: 'Close',
					braceletSafety: 'Scent concepts only. Do not ingest. Avoid if scent/skin sensitive; stop if irritation occurs.',
					diffuserSafety: 'Scent concepts only. Room fragrance; do not ingest or apply to skin. Ventilate; stop if irritated.'
				} : {
					title: '精选健康用品',
					subtitle: '演示目录 · 示例价格 · 暂未开放购买',
					details: '查看详情',
					examplePrice: '示例',
					aromaticNote: '体质标签仅作传统养生选款参考，香饰不替代诊疗。',
					close: '关闭',
					braceletSafety: '香调为设计方案。仅作香饰，不可服用；敏感者慎用，不适停用。',
					diffuserSafety: '香调为设计方案。仅作空间扩香，不可服用或涂肤；保持通风，不适停用。'
				}
			},
			categories() {
				return this.locale === 'en-US' ? [
					{ id: 'all', label: 'All' },
					{ id: 'tea', label: 'Herbal Tea' },
					{ id: 'bracelets', label: 'Herbal Bracelets' },
					{ id: 'skincare', label: 'Herbal Skincare' },
					{ id: 'fragrance', label: 'Sachets & Diffusers' },
					{ id: 'books', label: 'Books' }
				] : [
					{ id: 'all', label: '全部' },
					{ id: 'tea', label: '养生茶饮' },
					{ id: 'bracelets', label: '草本手串' },
					{ id: 'skincare', label: '草本护肤' },
					{ id: 'fragrance', label: '香囊香薰' },
					{ id: 'books', label: '书籍' }
				]
			},
			filteredProducts() {
				if (this.activeCategory === 'all') {
					return this.products
				}

				return this.products.filter(product => product.category === this.activeCategory)
			}
		},
		watch: {
			locale() {
				// Reapply the same target after translated labels change its position.
				this.categoryScrollReady = false
				nextTick(() => { this.categoryScrollReady = true })
			}
		},
		onHide() { this.categoriesOpen = false },
        onBackPress() { if (!this.categoriesOpen) return false; this.categoriesOpen = false; return true },
		onShow() {
            this.categoriesOpen = false
			syncPlatformLanguage()
		},
		methods: {
            selectCategory(id) {
              if (!this.categories.some(category => category.id === id)) return
              this.activeCategory = id
              this.categoriesOpen = false
              this.categoryScrollReady = false
              nextTick(() => { this.categoryScrollReady = true })
            },
			productMark(product) {
				return this.locale === 'en-US' ? product.markEn : product.markZh
			},
			productName(product) {
				return this.locale === 'en-US' ? product.nameEn : product.nameZh
			},
			productDescription(product) {
				return this.locale === 'en-US' ? product.descriptionEn : product.descriptionZh
			},
			productTag(product) {
				return this.locale === 'en-US' ? product.tagEn : product.tagZh
			},
			showDetails(product) {
				const name = this.productName(product)
				if (product.category === 'bracelets' || product.category === 'fragrance') {
					const detail = this.locale === 'en-US' ? product.detailEn : product.detailZh
					const safety = product.kind === 'bracelet' ? this.copy.braceletSafety : this.copy.diffuserSafety
					uni.showModal({
						title: name,
						content: `${this.productTag(product)}\n${detail}\n\n${safety}\n${this.copy.examplePrice} ¥ ${product.price}`,
						showCancel: false,
						confirmText: this.copy.close
					})
					return
				}
				uni.showToast({ title: this.locale === 'en-US' ? `${name} details are not available yet` : `${name}详情暂未开放`, icon: 'none' })
			}
		}
	}
</script>

<style scoped>
	page { background: #ffffff; color: #203b31; }
	button::after { border: 0; }
	.page-shell { max-width: 760px; margin: 0 auto; padding: 38rpx 28rpx 48rpx; box-sizing: border-box; }
	.page-heading { padding: 30rpx 24rpx; background: #edf2e7; border-radius: 26rpx; }
	.page-title { display: block; font-size: 46rpx; font-weight: 700; color: #203b31; }
	.page-subtitle { display: block; margin-top: 12rpx; font-size: 25rpx; color: #738076; }
	.catalog-note { display: block; margin-top: 14rpx; font-size: 22rpx; line-height: 1.6; color: #738076; }
	.product-list { margin-top: 12rpx; }
	.product-row { display: flex; align-items: center; gap: 20rpx; padding: 24rpx 8rpx; border-bottom: 1rpx solid #e4e9df; }
	.product-visual { width: 130rpx; height: 130rpx; border-radius: 20rpx; display: flex; align-items: center; justify-content: center; flex-shrink: 0; background: #edf4f2; color: #527260; font-size: 38rpx; font-weight: 600; }
	.product-content { min-width: 0; flex: 1; display: flex; flex-direction: column; }
	.product-name { font-size: 29rpx; font-weight: 600; color: #203b31; }
	.product-tag { align-self: flex-start; margin-top: 8rpx; padding: 4rpx 12rpx; border-radius: 10rpx; background: #edf2e7; color: #204f3e; font-size: 21rpx; line-height: 1.5; }
	.product-description { margin-top: 8rpx; font-size: 23rpx; color: #738076; }
	.product-price { margin-top: 18rpx; font-size: 30rpx; font-weight: 700; color: #204f3e; }
	.price-label { font-size: 21rpx; font-weight: 400; }
	.detail-button { width: 116rpx; height: 64rpx; margin: 0; padding: 0; flex-shrink: 0; background: transparent; color: #204f3e; font-size: 23rpx; line-height: 64rpx; }
	/* #ifdef H5 */
	.uni-modal__bd { word-break: normal; overflow-wrap: break-word; }
	/* #endif */
	@media screen and (max-width: 380px) { .product-visual { width: 108rpx; height: 108rpx; } .detail-button { width: 100rpx; font-size: 21rpx; } }
</style>

<style scoped>

/* 3.0: botanical lifestyle catalogue. Prices remain clearly illustrative. */
.store-page { max-width:900px; min-height:calc(100vh - var(--window-top,0px) - var(--window-bottom,0px)); margin:0 auto; padding:22px 20px 30px; background:#f7f8f3; }
.store-topline { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:22px; }.store-topline .wellness-kicker{color:#738076;letter-spacing:1px;font-size:9px;margin-bottom:6px;}
.store-feature { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:22px; border-radius:26px; background:#edf2e7; overflow:hidden; }
.store-feature-copy { flex:1; min-width:0; }.store-feature .feature-eyebrow{display:block;color:#6b7a5e;font-size:9px;letter-spacing:1.2px;line-height:1.5;}.store-feature .page-title{font-family:inherit;font-size:23px;line-height:1.35;letter-spacing:-.4px;margin-top:12px;color:#203b31;}.store-feature .page-subtitle{font-size:11px;color:#78816e;line-height:1.8;margin-top:10px;}
.catalog-note{font-size:11px;line-height:1.7;color:#7c8675;margin-top:12px;}
.product-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:20px;}.product-row{display:flex;flex-direction:column;align-items:stretch;gap:0;min-width:0;padding:0 0 12px;border:1px solid #e1e7de;border-radius:22px;background:#fff;overflow:hidden;}
.product-visual{display:flex;flex-direction:column;gap:7px;align-items:center;justify-content:center;width:100%;height:142px;border-radius:0;background:#e9edda;color:#4f6942;box-sizing:border-box;}.product-tone-bracelets{background:#f2e9d8;color:#8a6a41;}.product-tone-fragrance{background:#e4ece4;color:#4b7160;}.product-tone-skincare{background:#e8efe5;color:#55704d;}.product-tone-books{background:#ece9e2;color:#6f6c60;}.product-category-label{font-size:10px;letter-spacing:1px;font-weight:500;}
.product-content{padding:14px 13px 0;flex:1;}.product-name{font-size:14px;line-height:1.5;font-weight:650;color:#203b31;}.product-tag{font-size:10px;padding:4px 7px;border-radius:8px;color:#6c795c;background:#f0f3e8;margin-top:8px;}.product-description{font-size:11px;line-height:1.6;color:#7a8275;margin-top:9px;}.product-price{font-size:19px;color:#204f3e;margin-top:14px;}.price-label{font-size:10px;font-weight:400;color:#8c9388;}.detail-button{width:auto;min-height:36px;height:auto;line-height:1.4;margin:12px 12px 0;padding:9px 8px;border-radius:13px;background:#edf2e7;color:#204f3e;font-size:12px;}
@media(max-width:350px){.store-page{padding:18px 16px 26px;}.store-feature{padding:18px;}.store-feature .page-title{font-size:21px;}.store-feature .store-product-art{transform:scale(.833333);transform-origin:right center;margin-left:-16px;}.product-list{gap:12px;}.product-visual{height:124px;}.product-content{padding:12px 11px 0;}.wellness-heading{font-size:26px;} }
@media(min-width:760px){.product-list{grid-template-columns:repeat(3,minmax(0,1fr));}.product-visual{height:180px;}.store-feature{padding:30px;}.store-feature .page-title{font-size:30px;} }
</style>
