import { createRouter, createWebHashHistory } from 'vue-router'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'dashboard',
      component: () => import('./views/DashboardView.vue'),
      meta: { title: '概览', subtitle: '今天要不要发信、有没有人回，一眼看清' },
    },
    {
      path: '/customs',
      name: 'customs',
      component: () => import('./views/CustomsView.vue'),
      meta: { title: '海关数据', subtitle: '易查云账号自动登录，按 HS 编码抓海外采购商' },
    },
    {
      path: '/companies',
      name: 'companies',
      component: () => import('./views/CompaniesView.vue'),
      meta: { title: '商机库', subtitle: '海关数据里的采购主体，按状态推进' },
    },
    {
      path: '/queue',
      name: 'queue',
      component: () => import('./views/QueueView.vue'),
      meta: { title: '待审队列', subtitle: '平衡档：priority 1 自动通过，其余逐封确认' },
    },
    {
      path: '/data',
      name: 'data',
      component: () => import('./views/LeadsSyncView.vue'),
      meta: { title: '数据同步', subtitle: '可选：从 CSV 批量导入商机 / 联系人' },
    },
    {
      path: '/schedules',
      name: 'schedules',
      component: () => import('./views/SchedulesView.vue'),
      meta: { title: '定时任务', subtitle: '发送与日报按时间自动跑；错过就跳过，不补发' },
    },
    {
      path: '/inbox',
      name: 'inbox',
      component: () => import('./views/InboxView.vue'),
      meta: { title: '收件箱', subtitle: '回复、退信、退订、自动回复，自动归类', fixed: true },
    },
    {
      path: '/templates',
      name: 'templates',
      component: () => import('./views/TemplatesView.vue'),
      meta: { title: '模板', subtitle: '三套话术，变量缺失不允许启用' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('./views/SettingsView.vue'),
      meta: { title: '设置', subtitle: '发件人、邮箱连接、发送节奏与数据迁移' },
    },
    {
      path: '/guide',
      name: 'guide',
      component: () => import('./views/GuideView.vue'),
      meta: { title: '使用指南', subtitle: '第一次用？按这份清单从配置走到发出第一封开发信' },
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
