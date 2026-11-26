export type ConversationItem = {
  id: string;
  type: string; // group, private
  name: string;
  description?: string | null;
  isPublic: boolean;
  requireApprove: boolean;
  memberCount: number;
  lastActivity?: string;
};

export type SenderUser = {
  id: number;
  name: string;
  role: string;
  isGuest: boolean;
  isBot?: boolean;
  botKind?: string | null; // ambient = 群聊陪聊机器人（拟人展示），其余为小助手
  avatar?: string | null;
  exp?: number; // 成长值，用于在大群展示头衔
};

export type MessageWithSender = {
  id: string;
  conversationId: string;
  senderId: number;
  content: string;
  imageUrl?: string | null;
  replyToId?: string | null;
  createdAt: string;
  sender: SenderUser;
  replyTo?: {
    id: string;
    content: string;
    imageUrl?: string | null;
    sender: SenderUser;
  } | null;
};
