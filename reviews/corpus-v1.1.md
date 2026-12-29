# corpus-v1.1 首版交接

维护者已确认《常见动物》的语义、配图与分发权限复核通过，授权发布词库 main 和版本标签。此记录仅涉及离线词库。在线激活由管理员另行确认。

- 内容基线为 598aef7，首次交付 common-animals 一本，40 个词条、47 个核心义、1 个扩展义、94 个双语例句，未下架任何条目。
- 40 张 WebP 主图，其中 mouse、bat、duck、chicken 使用双分区。依据见[主图记录](common-animals.md)及[分区记录](polysemy/README.md)。此前的待审说明为阶段记录。
- 清单含 81 个文件。manifest.json 的 SHA-256 为 `7bd40199960b06d274d7de2c98aefa43b3e006f962188e7ec5ddf26e351b7847`。
- validate、stats、verify 和 24 项词库测试通过。相同清单已在临时 PostgreSQL 与开发 COS 桶演练，旧图清理在本地修复后复测通过。
