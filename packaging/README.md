# Windows 便携样本构建

样本目标为 Windows 10/11 x64，包含 Electron 外壳、Vue 生产构建和冻结后的 `device_edge` onedir 后端。MySQL 服务和 C++ 共享内存应用层由现场环境提供，不包含在压缩包中。

## 构建

在项目根目录执行：

```powershell
python -m pip install -r device_edge/requirements.txt
python -m pip install -r packaging/requirements-build.txt
npm install
npm run package:portable
```

产物：

```text
artifacts/Industrial-Chamber-Platform-win-x64-portable.zip
```

## 运行前准备

1. 解压 ZIP 后双击 `Industrial Chamber Platform.exe`。
2. 首次启动会在 Electron 用户数据目录生成 `device-edge.config.json`；按现场设备修改共享内存名称、数据库地址和端口。
3. 通过系统环境变量提供 `MYSQL_PWD`，或按现有部署规范注入配置指定的密码环境变量。
4. 先启动 C++ 应用层，使 `BE_W` 和 `BE_R` 共享内存可用；`FE_W` 由 `device_edge` 创建。

也可以在解压后的程序根目录运行 `Install-MySqlConnection.ps1`。脚本会交互收集 MySQL 参数和密码，通过随包后端执行 `SELECT 1` 验证账号可连接指定数据库，成功后写入程序配置和当前 Windows 用户的密码环境变量，并启动桌面程序。该脚本只验证数据库连通性，不会创建业务表；用户名和密码环境变量存于当前 Windows 用户配置中，请限制该账户访问权限。

Electron 只监听 `127.0.0.1`，窗口关闭时会停止本地 `device_edge` 子进程。日志写入 Electron 用户数据目录下的 `logs` 文件夹。

## 启动动画开关

桌面端启动时会在主窗口内播放一次品牌扫入动画（约 2.5 秒），结束后进入登录页。开关优先级：环境变量 > 用户目录配置文件 > 系统默认。

- 配置文件：`%APPDATA%\industrial-chamber-platform-desktop\desktop-preferences.json`，首次启动自动生成：

  ```json
  { "introMotion": "auto" }
  ```

- 环境变量：`ICP_INTRO_MOTION`（优先级更高，便于临时覆盖）

| 取值 | 行为 |
| --- | --- |
| `auto` | 跟随 Windows「动画效果」设置；系统关闭动画时直接显示完成态（默认） |
| `force` | 忽略系统设置，始终播放动画 |
| `off` | 跳过动画，仅短暂显示品牌静态图后进入登录页 |

修改后重启程序生效。

## 部署版本与 profile

两个交付物对应两个部署版本，profile 由交付物固定，不交给现场临场切换：

| 交付物 | 版本 | `DEPLOYMENT_PROFILE` | 监听地址 | Cookie 模式 |
| --- | --- | --- | --- | --- |
| Electron 便携包 | 本机版 | `local` | `127.0.0.1` | `secure` |
| 独立边缘服务包 | 多设备版 | `multi-device` | 具体网卡地址 | 无 HTTPS 时 `strict-http`（需书面风险接受）；有 HTTPS 反代时 `secure` + `TRUSTED_PROXY_IPS` |

服务启动时会执行部署自检，监听地址与 Cookie 模式不自洽时**拒绝启动**；任何形态都不接受 `0.0.0.0` 裸监听。
