# GitHub 私有仓库端到端加密云同步方案（通用复用规范 v1.0）

> 适用于 Android / Windows / macOS / iOS / Electron / Web 等任意跨端本地优先（Local-First）应用，零自建服务器成本，支持多设备异步双向同步、并发冲突自动化解、删除同步（墓碑机制）与历史版本回滚。

---

## 1. 架构总览

```text
┌───────────────────┐          HTTPS (GitHub REST API)          ┌──────────────────────────────┐
│   设备 A (本地库)  │  ── AES-256-GCM 加密 + SHA 乐观锁 ──▶    │  GitHub Private Repository   │
│  Windows/Android  │  ◀── ETag 304 探测 / 拉取解密合并 ──     │  ├── pgo-sync.enc.json       │
└───────────────────┘                                           │  └── snapshots/              │
                                                                │      ├── 2026-W51.enc.json   │
┌───────────────────┐          HTTPS (GitHub REST API)          │      └── ... (滚动保留 5 份) │
│   设备 B (本地库)  │  ── AES-256-GCM 加密 + SHA 乐观锁 ──▶    └──────────────────────────────┘
│  Phone / Tablet   │  ◀── ETag 304 探测 / 拉取解密合并 ──
└───────────────────┘
```

### 核心特性
1. **零服务器、免运维**：直接使用用户自己的 GitHub **Private（私有）仓库**存储密文文件。
2. **端到端加密（E2EE）**：所有业务数据在本地使用用户口令经 **PBKDF2-SHA256 + AES-256-GCM** 加密后再上传，GitHub 仅保存密文。
3. **无并发覆盖**：依托 GitHub Contents API 的 **`sha` 乐观锁**，多设备同时写入收到 `409 Conflict` 时自动重新拉取、合并并重试。
4. **内容级无损合并**：集合类数据取并集去重、删除操作通过**墓碑（Tombstone）**跨端传播、设备独享配置自动隔离。
5. **低流量与低 API 消耗**：支持 `If-None-Match`（ETag）条件请求，云端未变化时返回 `304 Not Modified`（不消耗 GitHub API 速率配额）；本地改动防抖 60 秒合并为一次 Commit。

---

## 2. 仓库与最小权限 Token 配置指南

1. 在 GitHub 新建一个 **Private（私有）** 仓库（例如 `<owner>/app-sync-backup`，勾选 `Add a README file` 初始化默认分支）。
2. 打开 `GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token`：
   - **Repository access**：选择 `Only select repositories` → 仅勾选上面新建的私有备份仓库。
   - **Repository permissions**：仅开启 `Contents: Read and write`（其余全部保持 `No access`）。
3. 将以下 3 项填入客户端（Token 仅存本地，**绝不写入备份载荷**）：
   - `repo`：`owner/repo`
   - `token`：上面生成的 Fine-grained PAT
   - `passphrase`：端到端加密口令（多台设备必须一致）

---

## 3. 端到端加密文件格式规范

上传到仓库的文件内容为 UTF-8 JSON（GitHub Contents API 传输层再做 Base64 编码）：

```json
{
  "format": "pgo-backup-enc-v1",
  "kdf": "PBKDF2-SHA256",
  "iter": 120000,
  "salt": "<16-byte random salt, base64>",
  "iv": "<12-byte random nonce, base64>",
  "cipher": "<AES-256-GCM ciphertext + authTag, base64>"
}
```

解密后的明文 JSON 结构：

```json
{
  "format": "pgo-backup-v2",
  "exportedAt": 1766415600000,
  "device": "Windows",
  "tombstones": {
    "following": { "ph:model/example": 1766415500000 },
    "folders": { "folder-id-1": 1766415400000 }
  },
  "data": {
    "...应用自身快照数据..."
  }
}
```

### 安全原则
- 每次上传都重新生成随机 `salt`（16B）与 `iv`（12B），相同明文也会产出完全不同的密文。
- Token、代理密钥、本机密码锁明文、应用内临时路径等敏感/本机字段**不进入 `data`**。

---

## 4. 多设备冲突解决机制（三层防线）

### 4.1 传输层：乐观锁（`sha` + `409` 自动重试）
使用 GitHub Contents API：
- **拉取**：`GET /repos/{owner}/{repo}/contents/{path}`（可选带 `If-None-Match: <etag>`）
  - `304 Not Modified` → 云端无变更，跳过解密与合并。
  - `404 Not Found` → 云端尚无主文件，视为首次初始化上传。
  - `200 OK` → 记录 `sha`、`etag` 并解码 `content`（Base64）。
- **推送**：`PUT /repos/{owner}/{repo}/contents/{path}`
  - Body 包含 `message`、`content`（Base64）以及上一次拉取到的 `sha`（首次创建不传 `sha`）。
  - 若收到 `409 Conflict` 或 `422 Unprocessable Entity`（表示期间另一台设备已更新云端），**禁止强行覆盖**：自动重走「拉取最新 → 解密合并 → 带新 `sha` 推送」，最多重试 **3 次**。

### 4.2 内容层：按数据类型分级合并

| 数据类别 | 典型示例 | 合并策略 |
| :--- | :--- | :--- |
| **集合/列表类** | 收藏夹视频、关注作者、屏蔽词、观看历史、播放队列 | 按唯一键取**并集去重**；同条记录的观看进度/时间保留较新值 |
| **删除传播（墓碑）** | 取消关注、删除收藏夹、移除收藏项 | 删除时写入 `tombstones[type][key] = deletedAt`（保留 30 天）；合并时若 `deletedAt > 对方 updatedAt/addedAt` 则尊重删除 |
| **通用偏好** | 内容筛选、推荐权重、排序习惯 | 以较新的 `exportedAt` 为准（LWW） |
| **设备独享偏好** | 下载目录、每行列数、窗口托盘、本地代理、云同步 Token/口令 | **不参与云端覆盖**，每台设备独立保存 |

### 4.3 兜底操作（用户显式选择）
- **双向智能同步（默认）**：拉取 → 合并 → 仅当合并结果与云端不同时推送。
- **以云端覆盖本地**：换新设备或重装时一键恢复。
- **以本地覆盖云端**：本地整理完毕后强制推送（带**空库保护**：若本地数据为空且云端非空，默认拒绝覆盖，防止误清空云端）。

---

## 5. 备份与快照策略

1. **主文件**：`pgo-sync.enc.json`（日常同步读写）。
2. **自动滚动快照**：位于 `snapshots/YYYY-Www.enc.json`（按周命名，或在大批量删除/改动 > 20% 时触发），自动清理超出最近 **5 份** 的旧快照。
3. **触发时机与节流**：
   - **启动 / 切回前台**：延迟 5 秒执行轻量 `ETag / sha` 探测（冷却 ≥ 60 秒）；仅云端有变化时拉取合并。
   - **本地数据变更**：防抖 **60 秒** 合并提交一次（最小推送间隔 3 分钟），避免高频操作产生大量 Commit。
   - **隐私模式**：开启时暂停一切自动上传与拉取。

---

## 6. 跨平台原生/HTTP 桥接标准接口（方便其他项目直接复用）

任意客户端只需实现一个薄原生代理 `cloudSync(args)`（规避浏览器 CORS、统一 TLS 与代理处理），暴露 4 个操作：

| `op` | 入参 | 返回值 |
| :--- | :--- | :--- |
| `test` | `{ repo, token, branch?, path? }` | `{ ok, privateRepo, defaultBranch, exists, sha, size, error? }` |
| `pull` | `{ repo, token, branch?, path, etag? }` | `{ ok, notModified?, notFound?, sha, etag, content, size, error? }` |
| `push` | `{ repo, token, branch?, path, content, sha?, message }` | `{ ok, conflict?, sha, etag, commitSha, error? }` |
| `listSnapshots` | `{ repo, token, branch?, dir }` | `{ ok, files: [{ name, path, sha, size }], error? }` |
| `deleteFile` | `{ repo, token, branch?, path, sha, message }` | `{ ok, error? }` |

> **复用建议**：将本规范第 3～6 节的加密载荷格式、墓碑合并逻辑和 5 个桥接原语复制到其他项目，只需替换 `snapshot()` 与 `mergeData()` 两个业务函数即可 10 分钟接入完整云同步能力。
