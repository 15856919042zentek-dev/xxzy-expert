# 专家小程序端

本目录用于专家端微信小程序正式研发，包含独立微信小程序和独立专家端后端 API。专家小程序只调用本目录后端；病例详情、附件、邀约状态等跨端数据由专家端后端通过 API 获取，不直连医生端或运营端数据库。

## Sprint 0 / Sprint 1 范围

- 原生微信小程序 + TypeScript 工程骨架。
- Fastify + TypeScript 专家端后端 API 骨架。
- 手机号密码登录与本端 session。
- 专家档案由运营端成员中心创建和维护；历史入驻绑定接口不作为 Alpha 主流程。
- 工作台、会诊列表、会诊详情、预审操作、预约确认、提交建议页面骨架。
- 工作台展示医生直接推送的待处理邀约队列。
- 接收医生端后端 `POST /api/internal/invitations` 投递的专家邀约。
- 专家预审、预约确认、提交建议时，先回写医生端后端 `POST /api/internal/cases/:id/expert-actions`，成功后再更新本端队列状态。
- 对齐 planner commit `1b7275b` 中 `planner/API_CONTRACT_V1.md` 的字段、状态和 Sprint 1 服务间接口。
- 本地专家会话和病例 fixture 固定使用 `expert-001`，与运营专家目录和医生端邀约保持一致。
- `DOCTOR_API_BASE_URL` 或 `X_INTERNAL_SERVICE_TOKEN` 缺失时，专家动作返回 `503 DOCTOR_CALLBACK_UNAVAILABLE`，本端队列不做成功型 fallback 更新。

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

服务端启动时会显式读取仓库根目录的 `.env.local`。真实联调令牌只放本地 `.env.local` 或 CI Secret，不提交入库。

无 AppID 本地小程序模拟器校验：

```bash
npm run typecheck
npm run mp:preview
```

`npm run typecheck` 会构建/检查小程序 TypeScript；`npm run mp:preview` 在未配置 `WECHAT_MINIPROGRAM_APPID` 或私钥时会给出缺失提示并以 0 退出。微信开发者工具本地模拟器打开本项目时，工作台、会诊详情和接受邀约动作均通过 `http://127.0.0.1:4102` 调用专家端后端。

## 小程序调试条件

- 需要确认正式或测试 `appid`；当前 `project.config.json` 使用 `touristappid` 占位。
- 需要将开发者加入小程序开发成员；体验版联调还需要配置体验成员。
- 真机/体验版请求后端时，必须配置微信 request 合法域名，且通常需要 HTTPS。
- 微信开发者工具本地调试可临时勾选“不校验合法域名、web-view、TLS 版本以及 HTTPS 证书”，仅用于本地开发。
- 真机访问本地后端时，不能直接访问开发机 `127.0.0.1`；需要局域网地址、内网穿透或测试 HTTPS 域名。
- `miniprogram-ci` 预览需要配置 `WECHAT_MINIPROGRAM_APPID` 和 `WECHAT_MINIPROGRAM_PRIVATE_KEY_PATH`，真实上传私钥不得提交入库。

## Sprint 4 小程序验收步骤

使用微信开发者工具导入本仓库根目录，保持 `project.config.json` 的 `touristappid` 占位，并在本地开发设置中开启“不校验合法域名、web-view、TLS 版本以及 HTTPS 证书”。启动专家 API 后，将小程序 API 地址保持为 `http://127.0.0.1:4102`。

1. 打开“专家登录”，使用运营端创建且账号状态为 active 的专家手机号和密码登录；账号 active 只表示允许登录，不等于可接诊。
2. 首次登录或服务状态为 offline/incomplete 时进入“首次完善专家资料”，填写医院、科室、职称、专长、可接诊时间并勾选接诊同意；提交成功后由运营端同步为 `available`。
3. 进入“工作台”，确认可接诊专家才能看到医生推送的待处理邀约、待预审/已预约/待建议计数；下拉刷新或点击错误状态中的“重新加载”。
3. 打开“会诊 - 待预审 - 查看详情”，核对病例摘要、附件和流程留痕；点击附件时由小程序原生预览受控 URL。
4. 进入“预审处理”，验证要求补充资料、接受和婉拒的必填校验；连续点击时仅接受一次提交，`409` 会显示“该操作已处理”。
5. 接受后进入“会诊预约”，一次提供 1-5 个可用候选时段；待医生选择并锁定后，从详情进入“结构化会诊建议”，填写诊断建议和治疗参考后提交。运营质控退回后的整改仅由医生处理，专家端不提供整改入口。

本地持久化验收需要专家 PostgreSQL 在 `127.0.0.1:5435` 可用。未启动数据库时，可用 `EXPERT_DATABASE_URL='' npm run start:api` 启动内存仓库，仅验证小程序 API 连通、工作台和脱敏病例读取；不要将该模式用于三端状态联调。

## 当前 API 路径

- `POST /api/auth/login`：`{ mobile, password }`，运营端确认 `role: expert` 且账号 `status: active` 后签发本端 session；响应中的 `onboardingStatus/serviceStatus/availabilityConsent` 决定是否需要首次完善资料。
- `POST /api/auth/wechat-login`：已弃用，返回 `410 WECHAT_LOGIN_DEPRECATED`。
- `GET /api/auth/me`
- `GET /api/workbench`
- `GET /api/expert-invitations/:code`
- `POST /api/expert-invitations/:code/claim`：历史兼容接口，Alpha 主流程不展示认领入口。
- `POST /api/experts/:id/profile`：兼容资料同步接口，要求 `availabilityConsent: true`；专家档案主数据仍由运营端维护，成功响应以运营端返回的 `serviceStatus` 为准。
- `GET /api/cases`
- `GET /api/cases/:id`
- `POST /api/cases/:id/request-more-info`
- `POST /api/cases/:id/accept`
- `POST /api/cases/:id/decline`
- `POST /api/cases/:id/appointment-candidates`
- `POST /api/cases/:id/expert-opinion`
- `POST /api/internal/invitations`

专家端后端会调用医生端：

- `POST /api/internal/cases/:id/expert-actions`
- `GET /api/internal/cases/:id`
- `GET /api/internal/cases`

其中专家动作回写必须收到医生端 `{ case, timelineItem, duplicate }` 成功响应，且 `case.id` 与动作病例一致，才会更新本端状态。
