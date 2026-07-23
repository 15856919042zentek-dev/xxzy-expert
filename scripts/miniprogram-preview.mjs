import process from "node:process";
import ci from "miniprogram-ci";

const appid = process.env.WECHAT_MINIPROGRAM_APPID;
const privateKeyPath = process.env.WECHAT_MINIPROGRAM_PRIVATE_KEY_PATH;

if (!appid || !privateKeyPath) {
  console.log("缺少 WECHAT_MINIPROGRAM_APPID 或 WECHAT_MINIPROGRAM_PRIVATE_KEY_PATH。");
  console.log("本地预览前需要在 .env.local 或当前 shell 中配置 appid 与上传私钥路径。");
  process.exit(0);
}

const project = new ci.Project({
  appid,
  type: "miniProgram",
  projectPath: process.cwd(),
  privateKeyPath,
  ignores: ["node_modules/**/*", "server/**/*", "tests/**/*"]
});

await ci.preview({
  project,
  desc: "专家端 Sprint 0 预览",
  setting: {
    es6: true,
    minify: false
  },
  qrcodeFormat: "terminal",
  qrcodeOutputDest: ""
});
