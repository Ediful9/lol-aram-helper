import { createApp } from 'vue'
import App from './App.vue'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import rawJson from './assets/heroAll.json'
// 生成id为主键的字典
const heroDict = {}
rawJson.hero.forEach(item => {
  const id = Number(item.heroId)
  heroDict[id] = item
})
  
const vueApp = createApp(App)
 
vueApp.use(ElementPlus)

// Vue3 全局挂载写法！！
vueApp.config.globalProperties.$heroAll = heroDict



vueApp.mount('#app')
