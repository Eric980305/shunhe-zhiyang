<template>
	<view class="store-product-art" :style="{ width: size + 'px', height: size + 'px' }">
		<button v-if="loadFailed" class="product-image-retry" @click="retryImage"><text>{{ tr('图片暂不可用', 'Image unavailable') }}</text><text>{{ tr('点击重试', 'Tap to retry') }}</text></button>
		<image v-else class="store-product-image" :src="source" :style="imageStyle" mode="scaleToFill" aria-hidden="true" @error="imageError" />
		<button v-if="hdUnavailable && !loadFailed" class="product-image-reload" @click="retryImage">{{ tr('重试图片', 'Retry image') }}</button>
	</view>
</template>

<script>
import { tr } from '../common/i18n.js'
import { STORE_PRODUCT_INITIAL, STORE_PRODUCT_FALLBACK, loadStoreProductImage } from '../common/store-product-image.js'
export default {
	data() { return { source: STORE_PRODUCT_INITIAL, loadFailed: false, hdUnavailable: false, imageRequest: 0 } },
	props: {
		category: { type: String, default: 'tea' },
		size: { type: Number, default: 112 }
	},
	computed: {
		imageStyle() {
			const positions = { tea: [0, 0], bracelets: [1, 0], fragrance: [0, 1], skincare: [1, 1] }
			const [column, row] = positions[this.category] || positions.tea
			// Native Mini Program images must not depend on percentage dimensions
			// or unsupported component element selectors to crop the atlas.
			return { position: 'absolute', maxWidth: 'none', width: this.size * 2 + 'px', height: this.size * 2 + 'px', left: -column * this.size + 'px', top: -row * this.size + 'px' }
		}
	},
	mounted() { this.refreshImage() },
	beforeUnmount() { this.imageRequest++ },
	methods: {
		tr,
		refreshImage(forceDownload = false) {
			const request = ++this.imageRequest
			this.loadFailed = false
			return loadStoreProductImage(forceDownload).then(source => {
				if (request !== this.imageRequest) return
				this.source = source
				this.hdUnavailable = source === STORE_PRODUCT_FALLBACK
			})
		},
		imageError(event) {
			if (this.source !== STORE_PRODUCT_FALLBACK) {
				this.source = STORE_PRODUCT_FALLBACK
				this.hdUnavailable = true
			} else this.loadFailed = true
			console.warn('Store product image failed', this.category, event?.detail?.errMsg || 'Image decode failed')
		},
		retryImage() { return this.refreshImage(true) }
	}
}
</script>

<style scoped>
.store-product-art { display:block; position:relative; flex-shrink:0; overflow:hidden; border-radius:18px; background:#edf2e7; }
.product-image-retry { display:flex; flex-direction:column; align-items:center; justify-content:center; width:100%; height:100%; margin:0; padding:8px; box-sizing:border-box; border:0; border-radius:18px; background:#edf2e7; color:#5d7057; font-size:10px; line-height:1.7; white-space:normal; }
.product-image-reload { position:absolute; right:4px; bottom:4px; z-index:1; margin:0; padding:5px 7px; border:0; border-radius:10px; background:rgba(255,255,255,.94); color:#214f3f; font-size:10px; line-height:1.3; }
</style>
