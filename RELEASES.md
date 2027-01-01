# 正式语料与图片来源

下表记录各版收录及更新内容。版本标签中的 manifest.json 列出了该版全部正式文件及其 SHA-256。图片以词条 mainImage 指向的文件为准。

| 版本 | 单词本 | 变化 | 素材与授权 |
|---|---|---|---|
| [corpus-v1.1](https://github.com/fenicnn/moyu-corpus/tree/corpus-v1.1) | [常见动物](books/common-animals.json) | 新增 40 词、40 张主图 | 维护者已确认语义、配图及分发权限 |
| [corpus-v1.2](https://github.com/fenicnn/moyu-corpus/tree/corpus-v1.2) | [常见动作](books/common-actions.json) | 新增 58 词、58 张主图，复用 duck、bat | 维护者已确认语义、音标及配图分发权限 |
| [corpus-v1.3](https://github.com/fenicnn/moyu-corpus/tree/corpus-v1.3) | 常见动物、常见动作 | 98 个词条升级至格式 v2，补充义项辨析、用法、短语和例句 | 维护者已复核，沿用原有 98 张授权主图 |
| [corpus-v1.4](https://github.com/fenicnn/moyu-corpus/tree/corpus-v1.4) | [常见水果](books/common-fruits.json) | 新增 60 个词条及 60 张主图 | 维护者已验收成图并确认允许公开分发 |

上述三本书的新增图片均由 OpenAI 图像生成工具根据原创文字描述生成，未引入外部图片素材。最终文件经本地转换为静态 WebP。图鉴仅使用正式图片与词条文字排版。

## 清单摘要

| 标签 | manifest.json 的 SHA-256 |
|---|---|
| corpus-v1.1 | `7bd40199960b06d274d7de2c98aefa43b3e006f962188e7ec5ddf26e351b7847` |
| corpus-v1.2 | `a92557bce3bd9247a8eaae41a8194cb0cd696da4b1c179cfe0e28249dc75808b` |
| corpus-v1.3 | `b1beef57bcbb828b22a48ffc44359c4e761206e36a72d9382877db1a44fb0d15` |
| corpus-v1.4 | `786b590671ba44e57aa769ef8a7ca1399de5f1c3f059e0b983492fc472680d8c` |
