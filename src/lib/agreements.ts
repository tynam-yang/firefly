// 协议（隐私协议 / 平台服务协议）：版本化存储与默认正文
//
// - 正文用 Markdown 存放，前台由 lib/markdown.ts 渲染成可读的排版
// - 每次保存都追加一条 AgreementVersion，历史版本永不覆盖，便于追溯「当时同意的是哪一版」
// - 首次访问时若库里没有记录，自动写入默认正文作为 v1，不需要额外的 seed 脚本

import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { AGREEMENT_KINDS, AGREEMENT_META, type AgreementKind } from './agreement-meta';

export type { AgreementKind } from './agreement-meta';
export { AGREEMENT_KINDS, AGREEMENT_META, isAgreementKind } from './agreement-meta';

// 默认正文：写成给人看的说明书，而不是堆条款。
// 结构约定：# 不用；## 为章节（会进目录）；### 为小节；- 为要点；> 为导读卡片。
export const DEFAULT_AGREEMENTS: Record<AgreementKind, string> = {
  privacy: `本协议说明萤火虫（以下简称「本平台」）在提供内部聊天服务时，会收集哪些信息、怎么使用、保存多久，以及你可以怎么管理它们。

一句话概括：**只收必要的信息，只用在你知情的地方，不出售、不交换、不对外提供。**

> **三句话看懂**
> - 我们收集手机号、真实姓名、昵称头像、你发布的内容和登录日志，用于登录、找回密码和维持基本秩序。
> - 聊天内容只对你选择的聊天对象可见；管理员仅在处理举报、排查故障时按最小必要原则查看，且操作留痕。
> - 你可以随时查看、更正、删除自己的信息，也可以申请注销账号。

## 一、我们收集哪些信息

### 1. 你主动提供的信息

- **注册信息**：手机号、真实姓名、密码。密码经 bcrypt 加盐哈希后存储，任何人都无法还原出明文。
- **个人资料**：昵称、头像、性别。性别可以留空，默认为「未知」。
- **你发布的内容**：群消息、私聊消息、图片、回复、漂流瓶文字、愿望与回应、问题反馈与举报。

### 2. 使用过程中自动产生

- **登录记录**：登录时间、登录方式、IP 归属地与设备信息，用于异地登录判断与违规处置。
- **操作记录**：加入的群、积分变动、协议同意的版本与时间。
- **本地偏好**：浏览器本地保存的主题、入口开关等少量设置，不用于跨站追踪。

### 3. 我们不会收集

- 通讯录、短信、相册、精确地理位置、麦克风与摄像头；
- 你在其他应用或网站上的使用记录；
- 与聊天无关的浏览行为。

## 二、我们如何使用这些信息

- **提供与维持服务**：登录鉴权、消息收发、群聊与私聊、图片传输、漂流瓶与许愿墙。
- **保障安全与秩序**：识别异常登录，处置骚扰、刷屏、违规内容与滥用行为。
- **找回账号**：通过手机号与真实姓名核验身份，重置密码。
- **改进体验**：仅使用去标识化的汇总数据（例如今日活跃人数、注册转化率），不针对个人做画像或精准推荐。
- **我们不会**：用你的聊天内容做广告投放，或将其用于对外提供的模型训练。

## 三、谁会看到你的信息

- **聊天对象**：群消息对该群成员可见；私聊消息仅对话双方可见。
- **管理员**：仅在处理举报、排查故障、依法配合时查看必要内容，后台操作有记录可追溯。
- **服务提供方**：服务器与数据存储由内部运维团队管理。我们不会向第三方出售、出租或交换你的个人信息。
- **法律要求**：仅在依法需要且履行法定程序的情况下提供。

## 四、保存多久、存在哪里

- 数据存储于中华人民共和国境内的服务器。
- **账号信息**：在账号存续期间保存；注销后 30 日内删除或匿名化处理。
- **聊天记录**：保留至群解散或账号注销；被举报内容与处置记录额外留存 6 个月，用于申诉复核与追溯。
- **登录日志**：留存 6 个月，到期自动清理。
- 法律法规另有留存要求的，按法定期限执行。

## 五、我们如何保护这些信息

- 密码使用 bcrypt 加盐哈希，数据库中不保存明文。
- 后台访问遵循最小权限原则，管理操作留痕。
- 发生个人信息安全事件时，我们会按法律要求告知受影响的用户，并向主管部门报告。
- **也请你配合**：不要共用账号，不要在聊天中发送身份证号、银行卡号、验证码等敏感信息。

## 六、你的权利

- **查看与更正**：点击头像 → 编辑资料，可修改昵称、头像与性别。
- **删除**：可删除自己发布的消息；可申请注销账号。
- **撤回同意**：可在「设置」中关闭随机密聊、漂流瓶、许愿墙，或直接申请注销。
- **获取副本**：可通过「反馈与举报」申请导出你的账号资料。
- 我们会在收到请求后 15 个工作日内答复。

## 七、未成年人

本平台是职场内部沟通工具，面向 18 周岁以上的成年人。如果你未满 18 周岁，请在监护人知情并同意的前提下使用，或暂不注册。

## 八、Cookie 与本地存储

- 仅使用维持登录状态所必需的 Cookie（会话凭证、后台凭证）。
- 仅使用浏览器本地存储保存主题与入口偏好。
- 不使用第三方广告 Cookie，也不接入第三方流量统计脚本。

## 九、协议如何更新

- 协议修订后会在本页发布新版本，**旧版本永久保留、可随时查阅**。
- 涉及你权利的重大变更，会在站内提示；继续使用即表示接受更新后的协议。
- 你注册时同意的具体版本与时间会被记录，作为后续争议的依据。

## 十、联系我们

对本协议或个人信息处理有任何疑问，可以通过「反馈与举报」提交，或直接联系平台管理员。我们会在 15 个工作日内回复。`,

  terms: `欢迎使用萤火虫。本协议是你与本平台之间的约定，说明你可以怎么使用这项服务、需要遵守哪些规则，以及我们各自的责任。

请特别留意**加粗**的部分，它们通常与你的账号安全和使用权限有关。

> **要点速览**
> - 一人一号，手机号 + 真实姓名注册，账号仅限本人使用，不得转让或出借。
> - 服务仅在工作时段开放，下班后自动归林，这是设计的一部分，不是故障。
> - 禁止违法、骚扰、泄露他人隐私的内容；漂流瓶、许愿墙等匿名功能同样受约束。
> - 违规可能被提醒、删内容、禁言、限制功能或封禁；有异议可以申诉。

## 一、服务内容

- **基础沟通**：群聊、私聊、图片发送、消息回复。
- **轻互动**：随机密聊、漂流瓶、许愿墙。
- **站内玩法**：签到、积分、排行榜、机器人互动等。
- **管理与治理**：内容审核、举报处理、后台监管。

本平台是内部工具，免费向成员提供。我们尽力保持稳定，但不承诺服务永不中断，也不承诺数据永久保存；重要内容请自行留底。

## 二、账号与身份

- 注册需要**手机号与真实姓名**，用于身份核验与密码找回。请填写真实信息，否则可能无法找回账号。
- **一人一号**：账号仅限本人使用，不得转让、出借、出租或出售。
- **游客身份**是临时体验：可浏览与聊天，但不能参与随机密聊等需要实名身份的功能。注册时可以选择保留游客期间的消息与群，也可以选择注册为全新账号。
- 请自行保管密码。发现账号异常，请立即修改密码并通过「反馈与举报」告知管理员。
- 你可以申请注销账号。注销后账号不可恢复，相关数据按《隐私协议》处理。

## 三、使用规则

使用本平台时，**禁止**以下行为：

- 违反法律法规，或宣扬违法活动；
- 骚扰、辱骂、歧视、威胁、人身攻击，或以任何形式「人肉」他人；
- 发布色情、暴力、赌博、诈骗、传销、非法集资等违法或不良信息；
- 泄露他人隐私：手机号、住址、身份证号、工资、聊天截图等；
- 刷屏、恶意@、广告、拉票、外链引流；
- 冒充他人、冒充管理员或官方身份；
- 利用漏洞、爬虫、自动化脚本批量操作，或干扰服务正常运行；
- 其他损害平台、其他用户或第三方合法权益的行为。

在匿名功能中实施上述行为，同样视为违规。

## 四、内容规范与匿名功能

- 你对自己发布的内容负责。转发、截图、二次传播他人内容前，请先取得对方同意。
- **漂流瓶、许愿墙是匿名但留痕的**：前台不显示身份，系统仍记录账号与时间，仅用于违规治理。
- 内容命中屏蔽词或被多人举报，会自动隐藏并进入人工复核；复核不通过将下架。
- 机器人回复由系统自动生成，仅供参考，不代表平台立场。
- 管理员可以对违规内容进行删除、下架、隐藏处理，并保留处置记录。

## 五、积分与虚拟权益

- 积分、等级、称号、排行榜等均为站内趣味玩法，**不具有现金价值**，不可兑换、转让或提现。
- 积分的获取与消耗规则可能调整；因违规被处置时，积分可能被扣减或清零。

## 六、管理与处置

视情节轻重，我们可能采取以下措施：

- 提醒与警告；
- 删除、下架或隐藏内容；
- 禁言、限制特定功能（如随机密聊、漂流瓶、许愿墙）；
- 封禁账号、封禁关联 IP；
- 涉嫌违法犯罪的，依法向有关部门报告。

处置时会记录理由。如果你有异议，可在 7 日内通过「反馈与举报」提交申诉，我们会复核并答复。

## 七、知识产权

- 平台的界面设计、图标、文案与程序代码，归平台或相应权利人所有。
- 你发布的内容归你所有。为提供服务，你授权平台在必要范围内存储、传输与展示这些内容。
- 未经许可，不得复制、反编译、二次分发本平台，或用于商业用途。

## 八、服务变更、中断与终止

- 因维护、升级、网络故障或不可抗力，服务可能临时中断。
- 平台可能新增、调整或下线某些功能（例如某项玩法），我们会尽量提前在站内公告。
- 你可以随时停止使用并申请注销账号。

## 九、免责声明

- 用户之间的交流内容不代表平台立场，请自行判断信息真伪。
- 因你自身原因（泄露密码、误发信息、轻信他人）造成的损失，平台不承担赔偿责任，但会尽力协助处理。
- 在法律允许的范围内，平台不对间接损失承担责任。

## 十、协议更新与法律适用

- 协议修订后会在本页发布新版本，**旧版本永久保留、可随时查阅**。
- 重大变更会在站内提示；继续使用即表示接受更新后的协议。
- 本协议适用中华人民共和国法律。争议优先协商解决；协商不成的，提交平台所在地有管辖权的人民法院处理。

## 十一、联系我们

对协议内容、账号处置有疑问，或想反馈问题，请通过「反馈与举报」提交，或直接联系平台管理员。`,
};

/** 某个协议当前生效的版本（没有则写入默认正文作为 v1） */
export async function ensureAgreementVersions(): Promise<void> {
  for (const kind of AGREEMENT_KINDS) {
    const count = await prisma.agreementVersion.count({ where: { kind } });
    if (count > 0) continue;
    try {
      await prisma.agreementVersion.create({
        data: {
          kind,
          version: 1,
          title: AGREEMENT_META[kind].title,
          content: DEFAULT_AGREEMENTS[kind],
          note: '初始版本',
        },
      });
    } catch (err) {
      // 并发首次访问时可能撞到唯一键，说明别人已经写入，忽略即可
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
        throw err;
      }
    }
  }
}

export type CurrentAgreement = {
  kind: AgreementKind;
  title: string;
  version: number;
  content: string;
  updatedAt: Date;
};

export async function getCurrentAgreement(kind: AgreementKind): Promise<CurrentAgreement> {
  await ensureAgreementVersions();
  const row = await prisma.agreementVersion.findFirst({
    where: { kind },
    orderBy: { version: 'desc' },
  });
  if (!row) {
    // ensureAgreementVersions 之后理论上不会走到这里，兜底返回内存里的默认正文
    return {
      kind,
      title: AGREEMENT_META[kind].title,
      version: 1,
      content: DEFAULT_AGREEMENTS[kind],
      updatedAt: new Date(),
    };
  }
  return {
    kind,
    title: row.title,
    version: row.version,
    content: row.content,
    updatedAt: row.createdAt,
  };
}

export async function listCurrentAgreements(): Promise<CurrentAgreement[]> {
  const rows = [];
  for (const kind of AGREEMENT_KINDS) {
    rows.push(await getCurrentAgreement(kind));
  }
  return rows;
}

/**
 * 记录一次同意：按当前生效版本落库。
 * 同一人同一版本重复同意会被唯一键忽略，不产生噪音数据。
 */
export async function acceptAgreements(userId: number, ip?: string | null): Promise<void> {
  const current = await listCurrentAgreements();
  for (const doc of current) {
    try {
      await prisma.agreementAcceptance.create({
        data: { userId, kind: doc.kind, version: doc.version, ip: ip ?? null },
      });
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
        throw err;
      }
    }
  }
}

/** 发布新版本：版本号自增，旧版本原样保留 */
export async function publishAgreement(options: {
  kind: AgreementKind;
  content: string;
  note?: string | null;
  editorId?: number | null;
}): Promise<{ version: number }> {
  await ensureAgreementVersions();
  const latest = await prisma.agreementVersion.findFirst({
    where: { kind: options.kind },
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  const created = await prisma.agreementVersion.create({
    data: {
      kind: options.kind,
      version: (latest?.version ?? 0) + 1,
      title: AGREEMENT_META[options.kind].title,
      content: options.content,
      note: options.note?.trim() ? options.note.trim().slice(0, 120) : null,
      editorId: options.editorId ?? null,
    },
    select: { version: true },
  });
  return created;
}
