# 墨语英语语料库

在这里维护公开英语词条、主题单词本和可选的 WebP 主图。用户从不同书导入同一词时，只会得到一张官方词卡。个人数据和学习记录只在墨语系统中维护。

## 第一次维护

1. 阅读 [AGENTS.md](AGENTS.md)。从上次审核版本开始，检查工作区已有改动，确认本次主题。
2. 对照[词汇](standards/vocabulary.md)、[例句](standards/examples.md)、[单词本](standards/wordbook.md)与[图片](standards/illustration.md)标准。机器约束见 [schema.json](schema.json)。
3. 在 entries/ 维护词条，在 books/ 维护有序引用，在 assets/ 存放最终图片。维护工具在 scripts/。
4. 依照[质量清单](standards/quality.md)和[示例校验](CHECKS.md)复核。提交审核后，按[发布协议](RELEASE.md)生成清单、打标签并交接。
5. 用 pnpm pack:corpus 从本地正式标签生成全量或增量 ZIP。管理员上传并确认，服务器无需连接 GitHub。

正式目录中的 .gitkeep 只是占位符，首次添加正式内容时移除对应占位符。工具仅在本地生成清单和核验版本，不执行推送。不得用示例生成正式清单。

## 本地快速验证

推荐 Node.js 24 和 pnpm 11，使用 macOS 或 Linux 终端。首次安装需要依赖源，之后可以离线检查。使用与平台匹配的 sharp 可选依赖。

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm validate --root example
pnpm stats --root example
pnpm verify --root example
```

默认目录为仓库根目录，示例必须显式指定。正式目录可以为空以便初始化，但无法为其生成发布清单。详见 [维护命令和故障排查](CHECKS.md)。

## 从样例开始

| 打开 | 观察 |
|---|---|
| [charge](example/entries/charge.json) | 两个核心义和一个扩展义，保留无图排版 |
| [run out of](example/entries/run-out-of.json) | 连续短语的过去式挖空 |
| [circle](example/entries/circle.json) | 一个词条对应一张主图，图片摘要即文件名 |
| [手机没电了](example/books/phone.json) 与 [日常动作](example/books/actions.json) | 两本书引用相同的 charge |
| [基础形状](example/books/shapes.json) | 最小有图书目 |

样例用于展示结构，未做正式课程审定。可把以下任务交给新维护者试做。

> 按 AGENTS.md 在临时工作区为基础形状增加 square。先检查有无现成词条，保留 circle 和其他书不变。没有经审核的图片时省略主图，说明原因。列出校验结果和待审项目，不推送。
