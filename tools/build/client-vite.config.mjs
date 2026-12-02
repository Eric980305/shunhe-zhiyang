import { createRequire } from 'node:module'
import { resolve } from 'node:path'
const require = createRequire(resolve(process.env.LEARNING_COMPILER_DIR, 'package.json'))
const uni = require('@dcloudio/vite-plugin-uni')
export default { plugins: [(uni.default || uni)()] }
