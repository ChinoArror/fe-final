# Tenzor Forum · 接口对照

[Apifox 全量索引](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/llms.txt) · [错误反馈表](#错误反馈表) · [联调时优先验证](#联调时优先验证)

2026-12-18 从索引逐份读取 **39 个 OpenAPI 3.0.1 操作**。编号链接到对应的 Apifox Markdown 原文。方法、路径、operationId 和错误示例按文档提取。界面处理及 CP 编号是本项目设计。

## 调用约定

- **地址**　使用 `VITE_API_BASE_URL=https://forum.tiaozhan.com`。2026-12-19 复查全部 39 份 Apifox 文档，`servers` 均为空，图片示例中出现该域名。实测根路径返回 404，但 [板块列表](https://forum.tiaozhan.com/boards) 和 [帖子列表](https://forum.tiaozhan.com/posts?page=1&page_size=1) 均返回 HTTP 200、`code=0`。前端按文档路径直接拼接，无需额外的 `/api` 前缀。
- **身份**　登录、注册不带旧凭据。已登录时向受信 API 附 `Authorization: Bearer <token>`。公开读取可不带凭据，登录后需带以获得互动状态。文档多处 `security` 与文字相反，例如 A09 声明 bearerAuth 却明确允许游客，A33 的 security 为空。下表按业务描述、错误和 PDF 解释，实测为准。
- **参数**　路径内 `{…}` 必填，Q 表示 query，其余非空输入为 JSON body，A15 除外。`?` 为可省略，`—` 表示除路径外无参数。分页为 `page` 从 1 开始、`page_size` 1–100 默认 20。每页读取 `list/page/page_size/total/has_more`，不拿示例里的 0 当默认值。
- **返回**　HTTP 成功且 `code=0` 后消费 `data`，无载荷操作允许 null。错误提取 `code/message/data.errors[]`，只绑定当前表单已有字段。部分 400 示例复用了密码错误，未知字段放到表单摘要。下表错误为文档示例，仍需通用兜底。
- **身份缩写**　“登录”包括仍有会话的封禁用户，“正常登录”含正常管理员。封禁期间仍可浏览、搜索、举报他人内容、编辑资料和退出。头像上传单独校验权限。发帖、建板、评论、点赞和收藏受限。本人删除和管理动作须再核对服务端权限。
- **验收编号**　A01–A39 标识接口，CP 编号用于对应本地开发清单。联调时可直接按接口编号记录角色、输入边界、响应码、实际界面变化和复测结论。

## 认证与会话

| 操作与文档 | 方法与路径 | 身份及输入 | 成功结果与界面处理 | 错误示例 / 验收 |
|---|---|---|---|---|
| [A01 登录](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824701e0.md)<br>`login` | `POST /auth/login` | 公开<br>student_no、password | LoginResult。登录弹窗成功后恢复原入口，封禁者也可登录 | 40001、40101、42901<br>CP02 |
| [A02 注册](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824702e0.md)<br>`register` | `POST /auth/register` | 公开<br>student_no、password | LoginResult。确认密码只在前端比对，注册后直接建立会话，角色 user，昵称由服务端生成 | 40001、40901、42901<br>CP02 |
| [A03 登出](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824703e0.md)<br>`logout` | `POST /auth/logout` | 登录<br>— | 仅检查成功码。退出时即使请求失败也销毁本地会话 | 40102<br>CP02 |
| [A04 当前用户](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824704e0.md)<br>`getCurrentUser` | `GET /users/me` | 登录<br>— | UserSelf。启动恢复、账号状态被拒后校准，区分网络异常和失效 | 40102<br>CP02 |

## 个人中心

| 操作与文档 | 方法与路径 | 身份及输入 | 成功结果与界面处理 | 错误示例 / 验收 |
|---|---|---|---|---|
| [A05 编辑资料](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824705e0.md)<br>`updateProfile` | `PATCH /users/me` | 登录含封禁<br>nickname?、bio?、avatar_url? 至少一个 | UserSelf。仅传变化字段，空串清签名或恢复默认头像，头像先走 A15 | 40001、40102、40904<br>CP09 |
| [A06 我的帖子](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824706e0.md)<br>`listMyPosts` | `GET /users/me/posts` | 登录<br>Q 分页 | 页 PostSummary，发布倒序。含锁定及删除，author 为本人真实信息，限制在私有列表 | 40102<br>CP09 |
| [A07 我的评论](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824707e0.md)<br>`listMyComments` | `GET /users/me/comments` | 登录<br>Q 分页 | 页 MyCommentItem，仅顶层，时间倒序。删除的评论消失，原帖删除时保留本条，标题见 post.title | 40102<br>CP09 |
| [A08 我的收藏](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824708e0.md)<br>`listMyFavorites` | `GET /users/me/favorites` | 登录<br>Q 分页 | 页 PostSummary + favorited_at，收藏倒序。匿名保留，原帖删除自动移出 | 40102<br>CP09 |

## 板块与发现

| 操作与文档 | 方法与路径 | 身份及输入 | 成功结果与界面处理 | 错误示例 / 验收 |
|---|---|---|---|---|
| [A09 板块列表](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824709e0.md)<br>`listBoards` | `GET /boards` | 公开<br>— | list 为 Board[]，按创建顺序。筛选、发布共用 | 42901、50000<br>CP03 |
| [A10 创建板块](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824710e0.md)<br>`createBoard` | `POST /boards` | 正常登录<br>name 2–20 字，唯一 | Board。确认不可改名，成功刷新板块并选中新项 | 40001、40102、40301、40902<br>CP03 |
| [A11 删除板块](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824711e0.md)<br>`deleteBoard` | `DELETE /boards/{board_id}` | 管理员<br>— | 仅检查成功码。仅空板块可删，当前板块失效则回全部 | 40102、40302、40401、40903<br>CP03 |
| [A12 帖子列表](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824712e0.md)<br>`listPosts` | `GET /posts` | 公开，搜索需登录<br>Q 分页、board_id?、keyword? ≤50 字 | 页 PostSummary。只在第 1 页前列返回置顶，含锁定，排除删除 | 40001、40102<br>CP03 |

## 发布、编辑与图片

| 操作与文档 | 方法与路径 | 身份及输入 | 成功结果与界面处理 | 错误示例 / 验收 |
|---|---|---|---|---|
| [A13 发帖](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824713e0.md)<br>`createPost` | `POST /posts` | 正常登录<br>PostWriteRequest | PostDetail。成功清草稿，按 id 打开详情，失效发现与我的帖子 | 40001、40102、40301、42901<br>CP04 |
| [A14 编辑帖子](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824714e0.md)<br>`updatePost` | `PUT /posts/{post_id}` | 正常作者<br>PostWriteRequest 全量 | PostDetail。锁帖可编辑，图片全替换，保留互动，更新 updated_at | 40001、40102、40301、40302、40401<br>CP04 |
| [A15 上传图片](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824715e0.md)<br>`uploadImage` | `POST /files/images` | 登录，按权限<br>multipart/form-data 的 file，单文件 | PostImage。jpg/jpeg/png/webp/gif，每张 ≤5 MB，未引用 24h 清理 | 40001、40102、40302、42901<br>CP04 |

## 详情与互动

| 操作与文档 | 方法与路径 | 身份及输入 | 成功结果与界面处理 | 错误示例 / 验收 |
|---|---|---|---|---|
| [A16 帖子详情](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824716e0.md)<br>`getPost` | `GET /posts/{post_id}` | 公开<br>— | PostDetail。每次成功加一次浏览，已删 404。禁止悬停预取 | 40401<br>CP05 |
| [A17 删除帖子](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824717e0.md)<br>`deletePost` | `DELETE /posts/{post_id}` | 作者或管理员<br>Q reason_code?、reason_detail?，见删除规则 | 仅检查成功码。软删除，作者私有列表保留状态 | 40001、40102、40302、40401<br>CP05 |
| [A18 点赞](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824718e0.md)<br>`likePost` | `PUT /posts/{post_id}/like` | 正常登录，未锁<br>— | is_liked、like_count。设为赞，按回包同步 | 40102、40301、40304、40401<br>CP05 |
| [A19 取消点赞](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824719e0.md)<br>`unlikePost` | `DELETE /posts/{post_id}/like` | 正常登录，未锁<br>— | is_liked、like_count。取消赞，锁定错误同样处理 | 40102、40301、40304、40401<br>CP05 |
| [A20 收藏](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824720e0.md)<br>`favoritePost` | `PUT /posts/{post_id}/favorite` | 正常登录，未锁<br>— | is_favorited、favorite_count。收藏，刷新收藏列表 | 40102、40301、40304、40401<br>CP05 |
| [A21 取消收藏](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824721e0.md)<br>`unfavoritePost` | `DELETE /posts/{post_id}/favorite` | 正常登录，未锁<br>— | is_favorited、favorite_count。取消收藏，移除对应行 | 40102、40301、40304、40401<br>CP05 |
| [A22 置顶 / 锁定](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824722e0.md)<br>`updatePostFlags` | `PATCH /posts/{post_id}/flags` | 管理员<br>is_pinned?、is_locked? 至少一项布尔值 | is_pinned、is_locked。同步状态及置顶顺序，锁定后核对举报 | 40001、40102、40302、40401<br>CP10 |

## 评论与回复

| 操作与文档 | 方法与路径 | 身份及输入 | 成功结果与界面处理 | 错误示例 / 验收 |
|---|---|---|---|---|
| [A23 评论列表](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824723e0.md)<br>`listComments` | `GET /posts/{post_id}/comments` | 公开<br>Q 分页 | 页 Comment，顶层时间正序，每条内联前 3 条回复。total 只计顶层 | 40401<br>CP06 |
| [A24 发表评论 / 回复](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824724e0.md)<br>`createComment` | `POST /posts/{post_id}/comments` | 正常登录，未锁<br>content 1–500 字、parent_id?、reply_to_comment_id?、is_anonymous? 默认 false | comment、comment_count。楼中楼只挂顶层，定向回复限同楼 | 40001、40102、40301、40304、40401<br>CP06 |
| [A25 查看更多回复](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824725e0.md)<br>`listCommentReplies` | `GET /comments/{comment_id}/replies` | 公开<br>Q 分页，路径用顶层 comment_id | 页 Comment。has_more_replies 为真再取，从第 1 页取回并按 id 去重，界面按时间正序合并 | 40001、40401<br>CP06 |
| [A26 点赞评论](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824726e0.md)<br>`likeComment` | `PUT /comments/{comment_id}/like` | 正常登录，未锁<br>— | is_liked、like_count。只改对应评论或回复 | 40102、40301、40304、40401<br>CP06 |
| [A27 取消点赞评论](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824727e0.md)<br>`unlikeComment` | `DELETE /comments/{comment_id}/like` | 正常登录，未锁<br>— | is_liked、like_count。撤销对应评论或回复的赞 | 40102、40301、40304、40401<br>CP06 |
| [A28 删除评论](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824728e0.md)<br>`deleteComment` | `DELETE /comments/{comment_id}` | 作者或管理员<br>Q reason_code?、reason_detail?，见删除规则 | deleted_count、comment_count。删除顶层会级联删除回复 | 40001、40102、40302、40401<br>CP06 |

## 消息

| 操作与文档 | 方法与路径 | 身份及输入 | 成功结果与界面处理 | 错误示例 / 验收 |
|---|---|---|---|---|
| [A29 通知列表](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824729e0.md)<br>`listNotifications` | `GET /notifications` | 登录<br>Q 分页、type? 取 like / reply / system | 页 Notification，时间倒序，赞和收藏按目标合并 | 40001、40102<br>CP08 |
| [A30 标记已读](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824730e0.md)<br>`markNotificationsRead` | `PATCH /notifications` | 登录<br>ids 或 type 或空对象，三选一 | updated_count。同步当前通知并用 A31 校准各分类 | 40001、40102、40302<br>CP08 |
| [A31 未读数](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824731e0.md)<br>`getUnreadCount` | `GET /notifications/unread-count` | 登录<br>— | total、like、reply、system。导航和消息页共用，退出清零 | 40102<br>CP08 |

## 用户举报

| 操作与文档 | 方法与路径 | 身份及输入 | 成功结果与界面处理 | 错误示例 / 验收 |
|---|---|---|---|---|
| [A32 提交举报](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824732e0.md)<br>`createReport` | `POST /reports` | 登录含封禁，非本人<br>target_type、target_id、reason_code、reason_detail? ≤200 字 | id、status。锁帖可举报，重复 pending 提示已提交 | 40001、40102、40302、40401、40905<br>CP07 |

## 管理中心

| 操作与文档 | 方法与路径 | 身份及输入 | 成功结果与界面处理 | 错误示例 / 验收 |
|---|---|---|---|---|
| [A33 用户列表](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824733e0.md)<br>`adminListUsers` | `GET /admin/users` | 管理员<br>Q 分页、keyword? ≤50 字、status? normal / banned | 页 AdminUser。关键词查昵称或学号 | 40102、40302<br>CP10 |
| [A34 封禁 / 解封](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824734e0.md)<br>`adminUpdateUserStatus` | `PATCH /admin/users/{user_id}/status` | 管理员<br>status 为 banned / normal、reason 封禁必填 1–200 字，解封选填 ≤200 字 | AdminUser。禁封自己及其他管理员，更新行并校准筛选 | 40001、40102、40302、40401<br>CP10 |
| [A35 帖子审查](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824735e0.md)<br>`adminListPosts` | `GET /admin/posts` | 管理员<br>Q 分页、include_deleted?、anonymous_only? 均默认 false | 页 AdminPost。待处理优先，再按发布时间倒序。匿名仍为马甲 | 40102、40302<br>CP10 |
| [A36 举报列表](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824736e0.md)<br>`adminListReports` | `GET /admin/reports` | 管理员<br>Q 分页、target_type?、target_id?、status? pending / handled / rejected | 页 AdminReport。管理员通知待办读 status=pending 的 total 与 list。查单目标时同时传类型和 ID，跨页沿用筛选 | 40102、40302<br>CP11 |
| [A37 处理举报](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824737e0.md)<br>`adminHandleReport` | `PATCH /admin/reports/{report_id}` | 管理员<br>status 为 handled / rejected、handle_note? ≤200 字、apply_to_target 显式 true | updated_count。按目标手动办结或驳回，删除/锁定后不重复请求 | 40001、40102、40302、40401<br>CP11 |
| [A38 批量操作](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824738e0.md)<br>`adminBatchPosts` | `POST /admin/posts/batch` | 管理员<br>ids 1–100 个、action 为 delete / lock / unlock、reason_code?、reason_detail? ≤200 字 | success_count、failed[] 含 id/code/message。保留失败项，删除/锁定联动举报 | 40001、40102、40302<br>CP12 |
| [A39 查看匿名身份](https://s.apifox.cn/ae32fc31-c9a6-40a7-97c5-b301c586ff00/539824739e0.md)<br>`adminRevealAnonymous` | `POST /admin/reveal-anonymous` | 管理员，匿名目标<br>target_type、target_id | user、revealed_at。二次确认后调用，按昵称、头像、学号白名单显示，每次调用有审计记录 | 40102、40302、40401、40906<br>CP12 |

## 字段与视图边界

| 对象 | 读取和写入规则 |
|---|---|
| LoginResult / UserSelf | token、token_type、expires_in、user。按返回秒数推算到期，不能固定为示例值。user 含 id、nickname、avatar_url、student_no、bio、role（user / admin）、status（normal / banned）、ban_reason、created_at。学号为 11 位数字字符串，密码 6–64 字符。昵称 2–20 字唯一，签名 ≤50 字。 |
| UserBrief / Board / PostImage | 公开用户只读 id、nickname、avatar_url。按契约匿名 id 为 0，同一马甲文本也不能据此合并用户。板块 id、name，渲染时加 #。图片 url 必有，width、height 可无，缺尺寸用比例占位。 |
| PostSummary | id、title、summary、board、is_anonymous、author、images（预览最多 3 张）、image_count、view_count、comment_count、like_count、is_liked、is_favorited、is_pinned、status、created_at。摘要约 100 字。缺少计数显示占位，缺少权限不默认放行。 |
| PostWriteRequest | board_id、title 1–30 字、content 1–2000 字必填。images 为有序 PostImage[]，数量不限，is_anonymous 默认 false。编辑显式发送五项，删除全部图用 []。 |
| PostDetail | 在摘要字段上增加 content（纯文本保留换行）、完整 images、favorite_count、updated_at、is_author、permissions。可用键为 can_edit、can_delete、can_pin、can_lock、can_report、can_reveal。status 取 normal / locked / deleted，A22 的 is_locked 只映射未删除项。 |
| Comment | id、content、author、created_at、is_anonymous、is_author、is_liked、like_count、permissions.can_delete / can_report。顶层还读 reply_count、has_more_replies、replies。reply_to 可空，仅用其 comment_id、nickname、is_anonymous，不能猜接收者身份。 |
| MyCommentItem | id、content、is_anonymous、like_count、reply_count、created_at、post.id、post.title（可选 string）、post.is_deleted。原帖删除时禁跳并提示已删，否则优先显示标题，缺失用“查看原帖”。不得逐条调 A16 补标题。 |
| Notification | id、type、action、title、actors（至多 2 人）、actor_count、excerpt、reason、is_read、created_at、target。目标 type 为 post / comment / account，post_id 和 comment_id 可空。保留服务端 title，按 action 选图标，未知类型显示通用通知。 |
| AdminUser / AdminPost | 用户行按 id、nickname、avatar_url、student_no、role、status、created_at 显示。审查项在 PostSummary 上读 report_count、pending_report_count、permissions。两种计数分开标注，列表无待处理总量字段。 |
| AdminReport | id 是举报记录 ID，target_type + target_id 是内容键，post_id 可空。读 reason_code、reason_detail、status、reporter、target_excerpt、created_at、handled_at、handle_action、handle_note。无目标 is_anonymous，不能把举报人当作目标作者，也不靠昵称猜匿名状态。 |

### 原因与动作

- `target_type` 只取 `post` 或 `comment`。原因按 `porn` 色情低俗、`spam` 垃圾广告、`abuse` 辱骂攻击、`illegal` 违法犯罪、`misinformation` 时政不实信息、`rights` 侵犯权益、`other` 其他映射。界面提交枚举值，保留用户填写的文字。
- 作者自删省略原因。管理员单删 A17/A28 用 **query** 传原因，批删 A38 用 **body**。接口对 A17、A38 的 other 要求说明，A28 明示原因码必填。A32 用户举报说明可选。
- 前端在管理操作中要求填写删除说明、封禁原因、解封说明和举报审核意见，去除首尾空白后不能为空，原始输入最多 200 字。空输入框可按右方向键或点按提示接受建议，确认后按原接口提交。置顶和锁定沿用原接口，不附加未定义字段。
- 点赞、取消、收藏、取消均为设置目标状态的幂等操作。失败不可通过再发一次反向请求“回滚”。A37 的 `apply_to_target` 默认 false，本项目处理整个目标必须覆盖为 true。
- 消息映射为 like → like_post / like_comment / favorite_post，reply → reply_post / reply_comment，system → delete_post / delete_comment / lock_post / pin_post / ban_user / unban_user。未定义举报通知类型，管理员待办单独由 A36 提供。

## 错误反馈表

| 业务码 | 交互和恢复 |
|---|---|
| 40001 | 字段旁说明修正方法，聚焦首错，保留输入。 |
| 40101 / 40102 | 前者统一“学号或密码错误”。后者在当前会话失效时统一清理并打开一次登录，游客搜索只提示登录。 |
| 40301 / 40302 / 40304 | 分别为封禁、无权、帖子锁定。同步当前用户或资源权限，停止对应操作，保留阅读、草稿及可用举报。 |
| 40401 | 资源不可见，撤掉失效行或展示原帖不可用，保留返回路径。 |
| 40901 / 40902 / 40903 | 学号已注册可转登录，板块重名可重选，板块非空不可删除。 |
| 40904 / 40905 / 40906 | 昵称冲突保留编辑，重复举报显示待处理，非匿名目标关闭查看并清空结果。 |
| 42901 / 50000 / 网络异常 | 限流时按可用 Retry-After 等待，服务异常提供局部重试。写入超时先核查结果，禁止自动重复发布、批处理或查身。 |

## 联调时优先验证

2026-12-19 用隔离 Chrome 从 `http://localhost:5173` 以游客身份读取 A09、A12。板块、帖子分页和按板块筛选均成功。A01 仅验证 OPTIONS 跨域预检，未提交凭据。以下其余路径仍需分别验证。

1. **环境与授权**　CP01 先验证根地址、前缀、CORS 和无凭据 A09。再分别以游客、有效会话和已失效的自有会话核对 A09/A12/A16/A23/A25。记录公开读取遇到无效凭据时按游客返回还是 40102。只有明确拒绝、当前身份已清理、同一目标仍可公开访问时才无凭据重试一次，搜索、写入和超时不适用。
2. **匿名作者**　A06 使用本人真实信息。A14、A16 成功示例中 is_anonymous 为 true 却带非零 author.id，与 UserBrief 的马甲说明冲突。核对 A13/A14 返回、A12/A16 在作者、第二账号、游客和管理员视角的结果。只记录身份字段是否合规。公开匿名数据违反契约时丢弃作者信息，使用匿名占位，报告服务端泄露风险。另验 A14 能否更改板块和匿名标记。
3. **封禁与锁定**　A05 允许封禁编辑资料，分别核对 A15 上传、A17/A28 本人删除和 A21 撤销收藏。未确认前封禁态不开放自删或撤销收藏，上传受拒仍可改文字和恢复默认头像。锁帖后另验 A19/A21/A27 的 40304 和作者编辑权限。
4. **管理员兼作者**　核实 A17/A28 自删时 reason_code 的校验顺序。仅用有权限的自有管理员数据或已有明确规则核实。没有合适数据时保留待测，模拟 40001 并要求补原因后再次确认，不使用共享账号发帖造数。
5. **字数边界**　分别用纯中文、混合单个 emoji、组合字符和多码点表情测试标题 30、正文 2000、评论 500、昵称 20 的边界及超一位。核对服务端按码点、码元还是其他单位计数，据实统一计数器、表单校验和错误提示。

审核流程另验同一目标的多条 A36 待办、A37 的 updated_count、A38 部分成功及 A39 非匿名评论返回 40906。全程只记录脱敏结论，禁止保留查看身份的响应。
