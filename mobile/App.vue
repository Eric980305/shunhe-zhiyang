<script>
	// #ifdef APP-PLUS
	import { resumeUpdateChecks, pauseUpdateChecks } from './common/app-updates.js'
	// #endif

	export default {
		onLaunch: function() {
			console.log('App Launch')
		},
		onShow: function() {
			console.log('App Show')
			// #ifdef APP-PLUS
			void resumeUpdateChecks()
			// #endif
		},
		onHide: function() {
			console.log('App Hide')
			// #ifdef APP-PLUS
			pauseUpdateChecks()
			// #endif
		}
	}
</script>

<style>
	@import "./common/heritage.css";
	@import "./common/wellness-theme.css";
	/* #ifdef H5 */
	/* Keep the framework's decorative navigation shadow available offline. */
	body::after { animation: none !important; }
	.uni-page-head-shadow-grey::after, .uni-page-head-shadow-blue::after {
		background-image: none !important;
		box-shadow: 0 2px 6px rgba(70, 55, 43, .12);
	}
	/* #endif */
</style>
