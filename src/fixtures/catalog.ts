import type { Catalog } from '../app/catalog'
import { publicAuthor, type PublicPost } from '../domain/forum'
import ridge from './ridge.svg'
import lake from './lake.svg'
import sunset from './sunset.svg'

const boards = ['求助', '二手交易', '闲聊吐槽', '失物招领', '课程交流', '社团活动']
  .map((name, index) => ({ id: index + 1, name }))

const base = {
  author: '小林', anonymous: false, time: '今天 12:00', pinned: false,
  status: 'normal', images: [], views: 124, comments: 8, likes: 16,
} satisfies Partial<PublicPost>

const posts: PublicPost[] = [
  {
    ...base, id: 101, board: boards[0]!, pinned: true, status: 'locked',
    title: '周末有人一起去秦岭徒步吗？',
    content: '计划从东门出发，下午五点前返校。\n想走一条轻松点的路线，沿途可以停下来拍照。有人想一起吗？',
    images: [
      { url: ridge, alt: '阳光穿过层叠山峦，松林间的小径通向山谷' },
      { url: lake, alt: '群山环绕的蓝色湖面' },
      { url: sunset, alt: '落日下的山脊与松树' },
    ],
  },
  {
    ...base, id: 102, board: boards[0]!, time: '今天 10:00',
    author: publicAuthor(true, { id: 0, nickname: '匿名用户 #1947' }), anonymous: true,
    title: '晚课结束后哪里还能自习？',
    content: '想找个晚上十点以后还开放的自习室，最好有插座。图书馆附近有推荐吗？',
    views: 62, comments: 4, likes: 7,
  },
  {
    ...base, id: 103, board: boards[4]!, author: '南风', time: '昨天 20:16',
    title: '分享一下我的期末复习安排',
    content: '这周把课本上的例题重新做了一遍，发现把错因写在题目旁边比单独抄一遍更容易回顾。\n\n' +
      '每次做完一章，我会把还不确定的题标出来，隔一天再试一次。'.repeat(8),
    views: 308, comments: 23, likes: 51,
  },
  {
    ...base, id: 104, board: boards[3]!, author: '青禾', time: '昨天 18:30',
    title: '在北门捡到一把折叠伞', content: '已经送到门卫处，失主可以去认领。',
    images: [{ url: '', alt: '折叠伞照片' }], views: 33, comments: 1, likes: 2,
  },
  {
    ...base, id: 105, board: boards[2]!, status: 'deleted',
    title: '已删除', content: '', time: '周二 08:40', views: 0, comments: 0, likes: 0,
  },
]

// Ownership for the sample "user" is explicit, never inferred from a public alias.
export const samples: Catalog = {
  boards, posts, ownPostIds: [101, 102, 105],
  names: { user: '小林', banned: '小夏', admin: '青禾' },
}
