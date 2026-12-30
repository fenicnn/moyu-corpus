# 离线交付协议 v1

唯一来源为 [fenicnn/moyu-corpus](https://github.com/fenicnn/moyu-corpus)。文本和最终图片一起进入 Git。无需另发 GitHub Release 附件。推送至公开仓库后源码和图片即可见，墨语广场仍需管理员预检并确认。

## 提交前检查

运行 `pnpm check:repo` 核对图鉴和过程文件。正式版本的素材来源与授权结论记录在 [RELEASES.md](RELEASES.md)。图鉴、首页目录、版本说明和本地 work/ 均不进入语料包。

## AI 执行清单

1. 先运行 git status --short --branch 和 git tag --list 'corpus-v1.*' --sort=-version:refname。确认这里是 moyu-corpus。用户指定已有标签时直接核验标签内容，保留工作区其他修改。制作新版本时先按下方命令顺序生成和核验清单。
2. 分清两处 --base。生成清单和 verify 使用上一版已审核源标签，保证累计撤下记录正确。增量打包使用目标环境生效的标签，须核对版本、完整提交号和清单 SHA-256。二者可能不同。不能证明基线一致时选全量包，用户明确只要求增量时先报告缺少的基线信息。
3. 从管理员交接记录获取在线版本信息，或由主仓库侧在授权环境读取。不要用本地最大版本号代替在线版本。缺少目标标签时先报告，未经授权不创建、不移动、不推送。不要直接压缩工作区或 GitHub 源码包。
4. 执行下方标签打包命令，核对命令退出码和摘要。打包的 target.manifestSha256 对应清单原始字节，sha256 对应整个 ZIP。后台确认用的 diffHash 由墨语预检生成，三者不能混用。
5. 交付记录写明环境、全量或增量、target、base、zip、bytes、sha256、changedFiles 和审核差异。changedFiles 是包内语料文件数，撤下项目另查差异。仅生成包时明确“未上传、未发布”。
6. 收到上传或同步任务时，下一阶段按主仓库 moyu 的 docs/vocabulary/SYNC.md 执行。进入管理后台 /admin?tab=corpus 上传 ZIP，核对原始摘要和差异。ready 表示等待确认，published 才表示该任务已发布。线上基线变化后重新预检。恢复时使用更高版本。

核对已有标签时，将 TARGET 设置为本次明确指定的标签。以下命令只读，适用于本地已有标签。

```sh
git rev-parse --verify "refs/tags/${TARGET}^{commit}"
git show "refs/tags/${TARGET}:manifest.json" | shasum -a 256
```

在 dist/ 内运行 shasum -a 256 -c 对应的 .sha256 文件核对 ZIP。摘要与维护者交接记录不一致时停止交付。线上手册与本协议冲突时核对实际工具和版本，禁止跳过校验。

## 交付单元

首次发版前清除三个正式数据目录中的 .gitkeep 占位文件，空目录可省略。example/ 与 scripts/ 不参与清单。每个版本使用 Git 标签 corpus-v1.N，N 为递增正整数。标签指向经过审核的提交，禁止移动或复用。该提交必须包含 entries/*.json、books/*.json、引用的 assets/{sha256}.webp 和根目录 manifest.json。图片提交实际字节，不使用外部链接或 LFS 指针。相同图片复用同一路径，换图更新引用。未再引用的旧图可从新版本移除，历史标签保留。

清单只列三个语料目录内的文件，不包含自身、说明文档、样本和工具。提交 ID 由标签解析，在外部审核记录和线上任务中与清单摘要绑定，避免自引用。

清单必须符合 [manifest.schema.json](manifest.schema.json)。[示例清单](example/manifest.json) 记录以 example/ 为根的真实文件及摘要，仅用于测试。其版本号是示例值。

- files 按 ASCII 路径排序，每个文件一行。bytes 为原始字节数，sha256 为原始字节摘要。目录项不计入。counts 按实际文件数计算，图按摘要去重。标签、版本名、文件和清单必须相互一致。所有字段必填，拒绝额外字段。
- withdrawn 按类型列出历史已发布但本版不再提供的 ID，累计保留。恢复同一对象需单列差异并人工确认。误漏文件不能自动解释为下架。义项删除与核心义降级也需要显式审核。无历史的首次上线由维护者核对基线。
- 默认工程防护预算建议为每图 2 MiB、单图解码 1600 万像素、整包压缩 512 MiB、解压 1 GiB。先检查服务可用空间，流式计数，超限停止并给出实际值。可按实测调节或升级分卷协议，不改变词书规模。不得加载整个压缩包进内存。

## 维护者操作顺序

1. 基于上一次已审核的源版本建立变更，按照 AGENTS.md 校验。记录新增、修改、撤下、恢复的词条和书，列明影响其他书的核心词义变更、图片替换及内容授权。
2. 生成 manifest.json，与文本和图片一并提交。在干净环境按该提交重新校验全部文件。维护者核对变更后记录版本、完整提交 ID、清单原始字节的 SHA-256 与审核人。
3. 经授权推送并创建对应标签。向管理员交付版本、提交 ID、清单摘要和预期变更。纠错使用新版本。
4. 维护者从本地标签生成语料包。管理员在墨语后台上传 ZIP，核对提交和独立交付的 ZIP 摘要，与当前线上版本比较。确认无意外下架、跨书变化或缺图后才激活。记录任务号及结果。
5. 恢复旧内容时从 Git 取回目标文件，重新生成清单并以更高版本发布。线上不保留旧语料或旧图，个人副本不受影响。

## 命令顺序

初次发布执行 pnpm validate、pnpm manifest --version corpus-v1.1、pnpm verify。经审核提交后执行 pnpm verify --ref HEAD，交接输出的 commit 与 sha256。示例目录的清单不属于正式版本。

后续以实际上一版的标签为 --base。发布人员须核对基线确为上一版，防止遗漏累计下架记录。以下以第二版为例。

```sh
pnpm diff --base corpus-v1.1
pnpm manifest --version corpus-v1.2 --base corpus-v1.1
pnpm verify --base corpus-v1.1
# 经审核将清单和语料提交到本地后
pnpm verify --base corpus-v1.1 --ref HEAD
```

发生下架、恢复、词头或核心义变更时，manifest 会报告差异并停止。人工审核确认后才可在 manifest 命令末尾追加 --approve-changes。该标志只确认本地清单写入，不代表远程发布授权。不要重用已发布标签，不要用工作区清单替代提交核验。

## 标签打包与交接

在本地仓库根目录运行。只读取 refs/tags/ 下已存在的标签，支持轻量和附注标签。工具不创建标签、不推送、不读取未提交的语料。

```sh
pnpm pack:corpus --version corpus-v1.1
pnpm pack:corpus --version corpus-v1.2 --base corpus-v1.1
```

省略 --base 生成全量包。增量基线必须与在线版本、提交号和清单摘要完全一致。增量包包含目标完整清单及新增或字节变化的文件。撤下项写在清单内。首次安装或基线不一致可上传目标全量包。版本始终递增，恢复旧内容需用新版本。

输出 dist/moyu-corpus-v1.1.zip 或 dist/moyu-corpus-v1.2-from-corpus-v1.1.zip 和同名 .sha256 文件。交付 ZIP，另行传递摘要、标签、提交号和差异。管理员确认前比对摘要。服务器离线核验内容，无法独立证明 GitHub 标签来源。禁止重新压缩或将 dist/ 提交到 Git。

包格式 1 使用确定性 ZIP32。首项 package.json 仅记录 format、target、base，版本信息包含 version、commitId、manifestSha256。第二项 manifest.json 保留原始字节。其后按清单顺序写入 JSON（Deflate）和 WebP（Store）。不含目录项、扩展字段、注释、链接或可执行文件。上限为 512 MiB 包体、1 GiB 展开内容、128 MiB 文本、32 MiB 清单、每个词条或书目 1 MiB、每张图片 2 MiB、65534 个文件。超过限制时停止，不能为规避限制拆分单词本。
