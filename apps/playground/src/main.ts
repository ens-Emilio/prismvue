import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createWebHistory } from 'vue-router';
import App from './App.vue';
import './styles/main.css';
import { useServiceWorker } from './composables/useServiceWorker';

const pinia = createPinia();

const routes = [
  { path: '/', component: () => import('./views/Playground.vue') },
  { path: '/play/:id', component: () => import('./views/Playground.vue') },
  { path: '/play/new', component: () => import('./views/Playground.vue') },
  { path: '/embed/:id', component: () => import('./views/Embed.vue') },
  { path: '/embed-preview/:id', component: () => import('./views/EmbedPreview.vue') },
  { path: '/preview/:id', component: () => import('./views/Preview.vue') },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

const app = createApp(App);
app.use(pinia);
app.use(router);

// Register service worker
useServiceWorker().register();

app.mount('#app');