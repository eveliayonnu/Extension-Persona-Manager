# 设笺 · Persona v0.1.0
弥弥 & Vesper · SillyTavern 安全测试版

## 安装（标准酒馆第三方扩展）
解压本 ZIP，把完整 **Persona-Manager** 文件夹放入酒馆当前账号的 extensions 目录（常见为 `SillyTavern/data/default-user/extensions/Persona-Manager/`；多账号或自定义 data 目录请改为实际位置）。也可按自己的版本使用全局第三方扩展目录 `SillyTavern/public/scripts/extensions/third-party/Persona-Manager/`。不要同时安装两处。文件夹内应直接有 manifest.json、index.js、core.mjs、style.css；不要多套一层。然后重启酒馆并刷新网页，打开用户设定管理、角色列表工具栏或扩展菜单中的「设笺」。若是第三方 APK / 云酒馆且没有文件访问权限，需要通过该版本支持的扩展安装方式；此 ZIP 不是酒馆助手 JSON，也没有上传 GitHub。

如果运行在 Termux、目录是 ~/SillyTavern、下载位置为 /sdcard/Download，示例（按真实路径修改；先确保没有同名扩展目录）：
```sh
cd ~/SillyTavern
mkdir -p data/default-user/extensions
unzip -n /sdcard/Download/Extension-Persona-Manager-v0.1.0.zip -d data/default-user/extensions
```

## 建议测试流程（请勿用唯一绝版卡做破坏性测试）
1. 先通过酒馆本身进行原生全量备份，并确认下载 ZIP 可读。该文件可能含敏感配置和密钥，仅私下保存。
2. 打开设笺，切换 UU/CHAR，选择一两个普通测试项。
3. 选择「完整归档测试 ZIP」并导出。插件针对生成的数据包进行 ZIP CRC、SHA-256 校验和角色卡内容检查。
4. 下载后重新选取 ZIP，在「验证备份与恢复测试」下验证实际下载文件。
5. 选择「测试恢复」，明确确认后只新建一个副本。CHAR 用原生导入接口，UU 用新头像与保存人设设置。插件检查角色名、主要字段、PNG 哈希差异或服务端 UU 设置回读。**暂未自动恢复聊天、世界书、标签、群组、UU 连接与默认状态。**
6. 可用普通花笺加密 PNG 导出 UU 或 CHAR。普通离线协议 FLEUR001，使用 PBKDF2-SHA256 210000 次与 AES-GCM，并按花笺 RGB 低位记录。密码仅用于本次操作。设笺生成的 UU PNG 可在花笺中读取 JSON 人设，设笺也能读取花笺普通 PNG（授权 FLEUR002 不支持）。导入通用花笺仅展示文本；设笺 UU 格式支持新建测试副本。CHAR 加密图仅是卡数据备份，不替代原始 PNG。
7. 不能证明完整恢复前，绝对不要删重要卡。本版本 **没有任何删除接口**。

## 归档内容与边界
- CHAR：原文件 URL 返回的 PNG（不重新编码）、原始嵌入角色数据、完整角色接口返回值、单聊 JSONL（含原有消息字段与 swipes）、可读关联世界书 JSON、标签/收藏/UU连接和群组元数据及可读取的群聊 JSONL。
- UU：原头像文件、人设名、完整 descriptor 和默认标记、关联世界书 JSON。
- 归档为无压缩 ZIP，每一条文件有 SHA256 和长度。若关联数据读取失败，完整归档测试中止；可以另选“原始 PNG 角色卡”单独备份。若酒馆返回空聊天清单错误，插件不会擅自假定没有聊天。300MB 限制，请分批。
- 归档不是账号整个数据目录的完整镜像，不保证覆盖扩展私有文件、媒体附件、所有世界书/聊天关联及旧版接口差异。保留原生全量备份。酒馆原生导入可能重写 PNG 和私有字段，所以其结果不代表字节级恢复。无损恢复必须待实机验证后才能考虑启用删除。
- 花笺输出会把头像铺成不透明底色并按必要容量放大，绝不改写原头像或原卡。花笺 PNG 不应被压缩、转格式或截屏。
- 版本检查支持用户手动填写作者 HTTPS manifest.json；测试版尚无发布仓库，不会偷偷联网检查，也不会自动安装。
- 需要安全浏览器环境（localhost 或 HTTPS）支持 WebCrypto。不同酒馆版本或定制客户端可能不兼容；所有写入只有恢复时明确确认才触发。

## 测试
`node test.mjs` 测试 ZIP、PNG 元数据、SHA256、篡改拒绝与加解密。传入 Fleur_V1.1.2_Public.html 路径还可做花笺双向协议交叉测试。已使用公开 release 源码核对接口，未在你的酒馆实例里实装测试。
