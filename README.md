# 专家小程序端

本目录用于专家端微信小程序正式研发，包含独立微信小程序和独立专家端后端 API。专家小程序只调用本目录后端；病例详情、附件、邀约状态等跨端数据由专家端后端通过 API 获取，不直连医生端或运营端数据库。

## Sprint 0 / Sprint 1 范围

- 原生微信小程序 + TypeScript 工程骨架。
- Fastify + TypeScript 专家端后端 API 骨架。
- 微信登录/会话占位。
- 专家入驻绑定、资料提交、审核状态页面骨架。
- 工作台、会诊列表、会诊详情、预审操作、预约确认、提交建议页面骨架。
- 工作台展示医生直接推送的待处理邀约队列。
- 接收医生端后端 `POST /api/internal/invitations` 投递的专家邀约。
- 专家预审、预约确认、提交建议时，先回写医生端后端 `POST /api/internal/cases/:id/expert-actions`，成功后再更新本端队列状态。
- 对齐 planner commit `7b483d3` 中 `planner/API_CONTRACT_V1.md` 的字段、状态和 Sprint 1 服务间接口。

## 不做范围

- 不实现小程序内实时音视频。
- 不接入 TRTC、`live-pusher`、`live-player`。
- 不展示会议链接、会议号或外部视频系统跳转。
- 不缓存完整病历或长期凭据到小程序本地存储。

## 目录

```text
xxzy-expert/
  miniprogram/       微信小程序原生 TypeScript 工程
  server/            专家端后端 API
  tests/             状态流和 API 骨架测试
  scripts/           小程序预览脚本
```

## 本地运行

```bash
npm install
npm run dev:api
npm test
npm run typecheck
npm run build:api
npm run mp:preview
```

默认专家端后端地址：

```text
http://127.0.0.1:4102
```

小程序内默认 API base URL 位于 `miniprogram/app.ts`：

```ts
apiBaseUrl: "http://127.0.0.1:4102"
```

`.env.local` 建议：

```dotenv
ADMIN_API_BASE_URL=http://127.0.0.1:4100
DOCTOR_API_BASE_URL=http://127.0.0.1:4101
EXPERT_API_BASE_URL=http://127.0.0.1:4102
EXPERT_API_HOST=127.0.0.1
EXPERT_API_PORT=4102
X_INTERNAL_SERVICE_TOKEN=replace-with-local-random-value
```

## 小程序调试条件

- 需要确认正式或测试 `appid`；当前 `project.config.json` 使用 `touristappid` 占位。
- 需要将开发者加入小程序开发成员；体验版联调还需要配置体验成员。
- 真机/体验版请求后端时，必须配置微信 request 合法域名，且通常需要 HTTPS。
- 微信开发者工具本地调试可临时勾选“不校验合法域名、web-view、TLS 版本以及 HTTPS 证书”，仅用于本地开发。
- 真机访问本地后端时，不能直接访问开发机 `127.0.0.1`；需要局域网地址、内网穿透或测试 HTTPS 域名。
- `miniprogram-ci` 预览需要配置 `WECHAT_MINIPROGRAM_APPID` 和 `WECHAT_MINIPROGRAM_PRIVATE_KEY_PATH`，真实上传私钥不得提交入库。

## 当前 API 路径

- `POST /api/auth/wechat-login`
- `GET /api/auth/me`
- `GET /api/workbench`
- `GET /api/expert-invitations/:code`
- `POST /api/expert-invitations/:code/claim`
- `POST /api/experts/:id/profile`
- `GET /api/cases`
- `GET /api/cases/:id`
- `POST /api/cases/:id/request-more-info`
- `POST /api/cases/:id/accept`
- `POST /api/cases/:id/decline`
- `POST /api/cases/:id/appointment`
- `POST /api/cases/:id/expert-opinion`
- `POST /api/internal/invitations`

专家端后端会调用医生端：

- `POST /api/internal/cases/:id/expert-actions`
- `GET /api/internal/cases/:id`
- `GET /api/internal/cases`
